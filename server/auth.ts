import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Store, User } from './store.ts';
import { cleanLook, randomLook } from '../shared/look.ts';

const N = 1 << 15, R = 8, P = 1, LEN = 32;
export const START_CHIPS = 10_000;
export const REMEMBER_MS = 90 * 24 * 3600_000;
export const SHORT_MS = 24 * 3600_000;

// Hashing takes 32 MB each time, so only a few run at once on a small server.
let running = 0;
const waiting: (() => void)[] = [];
async function kdf(password: string, salt: Buffer): Promise<Buffer> {
  if (running >= 3) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await new Promise<Buffer>((res, rej) =>
      scrypt(password.normalize('NFKC'), salt, LEN, { N, r: R, p: P, maxmem: 128 * N * R * 2 }, (e, k) => (e ? rej(e) : res(k))));
  } finally { running--; waiting.shift()?.(); }
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${N}$${salt.toString('base64')}$${(await kdf(password, salt)).toString('base64')}`;
}
export async function checkPassword(password: string, stored: string) {
  const [, , salt, key] = stored.split('$');
  const want = Buffer.from(key!, 'base64');
  return timingSafeEqual(await kdf(password, Buffer.from(salt!, 'base64')), want);
}

export const nameKey = (n: string) => n.normalize('NFKC').toLowerCase();
const sha = (t: string) => createHash('sha256').update(t).digest('hex');

/** Counts tries in a window. */
export class Limiter {
  private m = new Map<string, { n: number; until: number }>();
  constructor(private max: number, private ms: number) {}
  full(k: string, now = Date.now()) { const e = this.m.get(k); return !!e && e.until > now && e.n >= this.max; }
  hit(k: string, now = Date.now()) {
    const e = this.m.get(k);
    if (e && e.until > now) e.n++; else this.m.set(k, { n: 1, until: now + this.ms });
    if (this.m.size > 5000) for (const [q, v] of this.m) if (v.until <= now) this.m.delete(q);
  }
  clear(k: string) { this.m.delete(k); }
}

export class AuthError extends Error { constructor(public code: string, public status = 400) { super(code); } }

export class Auth {
  private fails = new Limiter(8, 5 * 60_000);
  private ipFails = new Limiter(40, 5 * 60_000);
  private signups = new Limiter(20, 60 * 60_000);
  private dummy = hashPassword(randomBytes(8).toString('hex'));
  constructor(private store: Store) {}

  private name(v: unknown) {
    const n = typeof v === 'string' ? v.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
    if (!/^[\p{L}\p{N}_.\- ]{2,16}$/u.test(n)) throw new AuthError('bad_name');
    return n;
  }
  private pass(v: unknown) {
    if (typeof v !== 'string' || v.length < 6 || v.length > 200) throw new AuthError('bad_pass');
    return v;
  }
  async register(b: any, ip: string) {
    const name = this.name(b.name), pass = this.pass(b.password);
    if (this.signups.full(ip)) throw new AuthError('slow_down', 429);
    if (await this.store.userByKey(nameKey(name))) throw new AuthError('name_taken', 409);
    this.signups.hit(ip);
    const look = b.look ? cleanLook(b.look) : randomLook();
    const u = await this.store.createUser(name, nameKey(name), await hashPassword(pass), START_CHIPS, look);
    if (!u) throw new AuthError('name_taken', 409);
    return this.open(u, !!b.remember);
  }
  async login(b: any, ip: string) {
    const name = this.name(b.name), pass = typeof b.password === 'string' ? b.password.slice(0, 200) : '';
    const k = nameKey(name) + '|' + ip;
    if (this.fails.full(k) || this.ipFails.full(ip)) throw new AuthError('slow_down', 429);
    const u = await this.store.userByKey(nameKey(name));
    // The same work is done for a name that doesn't exist, so the time taken doesn't tell.
    const ok = await checkPassword(pass, u ? u.pass : await this.dummy);
    if (!u || !ok) { this.fails.hit(k); this.ipFails.hit(ip); throw new AuthError('wrong', 401); }
    this.fails.clear(k);
    return this.open(u, !!b.remember);
  }
  /** Only a hash of the session key is kept, so reading the database doesn't let anyone in. */
  private async open(user: User, remember: boolean) {
    const token = randomBytes(32).toString('base64url');
    await this.store.addSession(sha(token), user.id, Date.now() + (remember ? REMEMBER_MS : SHORT_MS));
    return { user, token, remember };
  }
  async who(token: string | undefined) { return token ? this.store.userBySession(sha(token), Date.now()) : null; }
  async logout(token: string | undefined) { if (token) await this.store.dropSession(sha(token)); }
  async logoutAll(userId: number) { await this.store.dropUserSessions(userId); }
}
