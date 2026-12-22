import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.ts';
import { FileStore } from '../server/store.ts';

let app: ReturnType<typeof createApp>, base = '', store: FileStore;
beforeEach(async () => { store = new FileStore(); await store.init(); app = createApp({ store, tickMs: 15 }); await new Promise<void>((r) => app.server.listen(0, r)); base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`; });
afterEach(() => app.stop());
const post = (p: string, b: unknown, h: Record<string, string> = {}) => fetch(`http://${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
class Bot {
  msgs: any[] = []; tables = new Map<number, any>(); people = new Map<number, any>(); list: any[] = []; chips = 0; id = 0; closed = 0; no: string[] = [];
  ws!: WebSocket; cookie = '';
  async signup(name: string) { const r = await post('/api/register', { name, password: 'secret1' }, { 'x-forwarded-for': '10.0.0.' + name }); expect(r.status).toBe(200); this.cookie = r.headers.get('set-cookie')!.split(';')[0]!; return this.open(); }
  async open() {
    this.ws = new WebSocket(`ws://${base}/ws`, { headers: { cookie: this.cookie } });
    this.ws.on('close', (c) => (this.closed = c));
    this.ws.on('message', (d) => { const m = JSON.parse(String(d)); this.msgs.push(m);
      if (m.t === 'hello') { this.id = m.me.id; this.chips = m.me.chips; } if (m.t === 'me') this.chips = m.chips; if (m.t === 'tables') this.list = m.list; if (m.t === 'no') this.no.push(m.why);
      if (m.t === 'table') this.tables.set(m.id, m); if (m.t === 'people') { for (const p of m.add) this.people.set(p.id, p); for (const g of m.gone) this.people.delete(g); } });
    await this.until(() => this.id > 0); return this;
  }
  send(o: unknown) { this.ws.send(JSON.stringify(o)); }
  async until(f: () => boolean, ms = 6000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout ' + f); await new Promise((r) => setTimeout(r, 10)); } }
  me() { return this.people.get(this.id); }
}

describe('accounts', () => {
  it('signs up, refuses a taken name in any case, checks the password', async () => {
    expect((await post('/api/register', { name: 'Lior', password: 'secret1' })).status).toBe(200);
    expect((await (await post('/api/register', { name: 'LIOR', password: 'secret1' })).json()).error).toBe('name_taken');
    expect((await post('/api/register', { name: '<b>', password: 'secret1' })).status).toBe(400);
    expect((await post('/api/register', { name: 'ליאור', password: '123' })).status).toBe(400);
    expect((await post('/api/login', { name: 'lior', password: 'nope' })).status).toBe(401);
    expect((await post('/api/login', { name: 'nobody', password: 'nope' })).status).toBe(401);
    expect((await store.userByKey('lior'))!.pass).toMatch(/^scrypt\$/);
  });
  it('remembers only when asked, and signing out ends the session', async () => {
    await post('/api/register', { name: 'aa', password: 'secret1' });
    const s = await post('/api/login', { name: 'aa', password: 'secret1' }), l = await post('/api/login', { name: 'aa', password: 'secret1', remember: true }, { 'x-forwarded-proto': 'https' });
    expect(s.headers.get('set-cookie')).not.toContain('Max-Age'); expect(l.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax; Secure; Max-Age=7776000/);
    const cookie = l.headers.get('set-cookie')!.split(';')[0]!;
    const me = async () => (await (await fetch(`http://${base}/api/me`, { headers: { cookie } })).json()).user;
    expect((await me()).name).toBe('aa'); await post('/api/logout', {}, { cookie }); expect(await me()).toBe(null);
  });
  it('slows down guessing, and refuses other sites', async () => {
    await post('/api/register', { name: 'bb', password: 'secret1' });
    let last = 0; for (let i = 0; i < 9; i++) last = (await post('/api/login', { name: 'bb', password: 'x' + i })).status;
    expect(last).toBe(429);
    expect((await post('/api/login', { name: 'bb', password: 'secret1' }, { origin: 'https://evil.example' })).status).toBe(403);
    const ws = new WebSocket(`ws://${base}/ws`); await new Promise<void>((r) => ws.on('error', () => r()));
  });
});
describe('the casino', () => {
  it('opens another table when all the chairs are taken, and lets people play alone', async () => {
    const bots: Bot[] = []; for (let i = 0; i < 24; i++) bots.push(await new Bot().signup('bot' + i));
    const count = (g: string) => bots[0]!.list.filter((t) => t[1] === g).length;
    await bots[0]!.until(() => count('blackjack') === 4);
    for (const b of bots) b.send({ t: 'goto', game: 'blackjack' });
    await bots[0]!.until(() => count('blackjack') > 4);
    for (const b of bots) await b.until(() => !!b.me()?.table);
    const seats = bots.map((b) => b.me().table + ':' + b.me().seat); expect(new Set(seats).size).toBe(24);
    bots[3]!.send({ t: 'goto', game: 'roulette', solo: true });
    await bots[3]!.until(() => bots[3]!.list.some((t) => t[3] === bots[3]!.id));
    const priv = bots[3]!.list.find((t) => t[3] === bots[3]!.id);
    bots[4]!.send({ t: 'goto', table: priv[0] }); await bots[4]!.until(() => bots[4]!.no.includes('private'));
    for (const b of bots) b.ws.close();
  }, 30_000);
  it('keeps cards private on the wire, with another player betting on the hand', async () => {
    const a = await new Bot().signup('anna'), b = await new Bot().signup('ben');
    a.send({ t: 'goto', game: 'blackjack', table: undefined }); await a.until(() => !!a.me()?.table);
    const T = a.me().table; b.send({ t: 'goto', table: T }); await b.until(() => b.me()?.table === T);
    const sa = a.me().seat; a.send({ t: 'act', a: { t: 'bet', seat: sa, amt: 100 } });
    await b.until(() => !!b.tables.get(T)?.s.spots[sa]); b.send({ t: 'act', a: { t: 'bet', seat: sa, amt: 50 } });
    await a.until(() => a.tables.get(T).s.spots[sa].hands[0].backs.length === 1);
    expect(a.tables.get(T).s.spots[sa].hands[0].backs[0]).toEqual([b.id, 50]); expect(b.chips).toBe(9950);
    a.send({ t: 'act', a: { t: 'ready' } });
    await a.until(() => a.tables.get(T).s.spots[sa]?.hands[0].cards?.length === 2);
    a.send({ t: 'mode', mode: 'float' }); b.send({ t: 'mode', mode: 'float' }); b.send({ t: 'focus', x: 0, z: -14 });
    await a.until(() => ['play', 'dealer', 'show'].includes(a.tables.get(T).s.phase), 9000);
    a.send({ t: 'act', a: { t: 'stand' } });
    await b.until(() => b.tables.get(T).s.phase === 'show', 20_000);
    const seen = b.msgs.filter((m) => m.t === 'table').flatMap((m) => (m.s.spots ?? []).filter(Boolean).filter((s: any) => s.p !== b.id));
    expect(seen.length).toBeGreaterThan(3); for (const s of seen) for (const h of s.hands) { expect(h.cards).toBeUndefined(); expect(h.total).toBeUndefined(); }
    await app.casino.flush();
    expect((await store.userByKey('ben'))!.chips).toBe(b.chips); a.ws.close(); b.ws.close();
  }, 40_000);
  it('walks, refuses walls and jumps, and does not walk while the eyes float', async () => {
    const a = await new Bot().signup('walker'); await a.until(() => !!a.me()); const at = () => app.casino.players.get(a.id)!; const x0 = at().x;
    a.send({ t: 'move', x: at().x + 0.5, z: at().z, ry: 1 }); await a.until(() => at().x !== x0); const x1 = at().x;
    a.send({ t: 'move', x: 500, z: 0, ry: 1 }); await a.until(() => a.msgs.some((m) => m.t === 'at'));
    a.send({ t: 'mode', mode: 'float' }); a.send({ t: 'move', x: x1 + 0.4, z: at().z, ry: 0 }); await new Promise((r) => setTimeout(r, 80)); expect(at().x).toBe(x1); a.ws.close();
  });
  it('moves an account to the newest device and keeps its chair through a short disconnect', async () => {
    const a = await new Bot().signup('dev'); a.send({ t: 'goto', game: 'crash' }); await a.until(() => !!a.me()?.table);
    const b = new Bot(); b.cookie = a.cookie; await b.open(); await a.until(() => a.closed === 4001); await b.until(() => !!b.me()?.table); expect(b.me().table).toBe(a.me().table);
    b.ws.close(); await new Promise((r) => setTimeout(r, 60)); const c = new Bot(); c.cookie = a.cookie; await c.open(); await c.until(() => !!c.me()?.table); c.ws.close();
  });
});
