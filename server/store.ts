import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import pg from 'pg';

export interface User { id: number; name: string; pass: string; chips: number; look: unknown }
export interface Store {
  init(): Promise<void>;
  createUser(name: string, key: string, pass: string, chips: number, look: unknown): Promise<User | null>;
  userByKey(key: string): Promise<User | null>;
  /** Adds (or takes, when negative) chips. Always a difference, so two servers during a deploy can't undo each other. */
  addChips(id: number, delta: number): Promise<void>;
  setLook(id: number, look: unknown): Promise<void>;
  addSession(hash: string, userId: number, expires: number): Promise<void>;
  userBySession(hash: string, now: number): Promise<User | null>;
  dropSession(hash: string): Promise<void>;
  dropUserSessions(userId: number): Promise<void>;
  close(): Promise<void>;
}

/** Postgres, for the live game. */
export class PgStore implements Store {
  private pool: pg.Pool;
  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 20_000 });
    this.pool.on('error', (e) => console.error('[db]', e.message));
  }
  async init() {
    await this.pool.query(`
      create table if not exists users (
        id serial primary key, name text not null, name_key text not null unique, pass text not null,
        chips bigint not null, look jsonb, created_at timestamptz not null default now());
      create table if not exists sessions (
        hash text primary key, user_id int not null references users(id) on delete cascade, expires_at bigint not null);
      create index if not exists sessions_user on sessions(user_id);`);
    await this.pool.query('delete from sessions where expires_at < $1', [Date.now()]);
  }
  private row(r: any): User | null { return r ? { id: r.id, name: r.name, pass: r.pass, chips: Number(r.chips), look: r.look } : null; }
  async createUser(name: string, key: string, pass: string, chips: number, look: unknown) {
    const r = await this.pool.query(
      'insert into users(name,name_key,pass,chips,look) values($1,$2,$3,$4,$5) on conflict (name_key) do nothing returning *',
      [name, key, pass, chips, JSON.stringify(look)]);
    return this.row(r.rows[0]);
  }
  async userByKey(key: string) { return this.row((await this.pool.query('select * from users where name_key=$1', [key])).rows[0]); }
  async addChips(id: number, delta: number) { await this.pool.query('update users set chips = greatest(0, chips + $2) where id=$1', [id, delta]); }
  async setLook(id: number, look: unknown) { await this.pool.query('update users set look=$2 where id=$1', [id, JSON.stringify(look)]); }
  async addSession(hash: string, userId: number, expires: number) {
    await this.pool.query('insert into sessions(hash,user_id,expires_at) values($1,$2,$3)', [hash, userId, expires]);
  }
  async userBySession(hash: string, now: number) {
    const r = await this.pool.query('select u.* from sessions s join users u on u.id=s.user_id where s.hash=$1 and s.expires_at>$2', [hash, now]);
    return this.row(r.rows[0]);
  }
  async dropSession(hash: string) { await this.pool.query('delete from sessions where hash=$1', [hash]); }
  async dropUserSessions(userId: number) { await this.pool.query('delete from sessions where user_id=$1', [userId]); }
  async close() { await this.pool.end(); }
}

interface FileData { next: number; users: (User & { key: string })[]; sessions: Record<string, { u: number; e: number }> }
/** One JSON file (or only memory, without a path), for running the game on your own computer and for tests. */
export class FileStore implements Store {
  private d: FileData = { next: 1, users: [], sessions: {} };
  private writing: Promise<void> | null = null;
  private again = false;
  constructor(private path?: string) {}
  async init() {
    if (!this.path) return;
    try { this.d = JSON.parse(await readFile(this.path, 'utf8')) as FileData; } catch { /* first run */ }
  }
  private save() {
    if (!this.path) return;
    if (this.writing) { this.again = true; return; }
    this.writing = (async () => {
      await mkdir(dirname(this.path!), { recursive: true });
      await writeFile(this.path + '.tmp', JSON.stringify(this.d));
      await rename(this.path + '.tmp', this.path!);
    })().catch((e) => console.error('[store]', e)).finally(() => { this.writing = null; if (this.again) { this.again = false; this.save(); } });
  }
  async createUser(name: string, key: string, pass: string, chips: number, look: unknown) {
    if (this.d.users.some((u) => u.key === key)) return null;
    const u = { id: this.d.next++, name, key, pass, chips, look };
    this.d.users.push(u); this.save();
    return { ...u };
  }
  async userByKey(key: string) { const u = this.d.users.find((x) => x.key === key); return u ? { ...u } : null; }
  async addChips(id: number, delta: number) { const u = this.d.users.find((x) => x.id === id); if (u) { u.chips = Math.max(0, u.chips + delta); this.save(); } }
  async setLook(id: number, look: unknown) { const u = this.d.users.find((x) => x.id === id); if (u) { u.look = look; this.save(); } }
  async addSession(hash: string, u: number, e: number) { this.d.sessions[hash] = { u, e }; this.save(); }
  async userBySession(hash: string, now: number) {
    const s = this.d.sessions[hash];
    const u = s && s.e > now ? this.d.users.find((x) => x.id === s.u) : undefined;
    return u ? { ...u } : null;
  }
  async dropSession(hash: string) { delete this.d.sessions[hash]; this.save(); }
  async dropUserSessions(userId: number) { for (const h in this.d.sessions) if (this.d.sessions[h]!.u === userId) delete this.d.sessions[h]; this.save(); }
  async close() { while (this.writing) await this.writing; }
}
