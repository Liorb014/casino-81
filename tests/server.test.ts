import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.ts';
import { WINGS, walkable } from '../shared/layout.ts';
import { FileStore } from '../server/store.ts';
import { Gate, logNames, Stats } from '../server/stats.ts';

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
  it('keeps the chair for 20 seconds, then a bot ends the round and the character waits beside the table', async () => {
    const a = await new Bot().signup('away1'), c = app.casino; a.send({ t: 'goto', game: 'blackjack', solo: true }); await a.until(() => !!a.me()?.table); const T = a.me().table, p = c.players.get(a.id)!, z0 = p.z;
    a.send({ t: 'away', s: 12 }); await a.until(() => a.me()?.away); await new Promise((r) => setTimeout(r, 1200)); expect(p.table?.id).toBe(T); a.send({ t: 'back' }); await a.until(() => !a.me()?.away); expect(p.table?.id).toBe(T);
    a.send({ t: 'act', a: { t: 'bet', seat: a.me().seat, amt: 100 } }); a.send({ t: 'act', a: { t: 'ready' } }); await a.until(() => a.tables.get(T)?.s.phase === 'deal' || a.tables.get(T)?.s.phase === 'play');
    a.send({ t: 'away', s: 21 }); await a.until(() => p.bot >= 0); a.send({ t: 'act', a: { t: 'hit' } }); await a.until(() => a.no.includes('bot'));
    await a.until(() => p.table === null, 25_000); expect(a.msgs.some((m) => m.t === 'bot')).toBe(false); expect(p.inPlay).toBe(0); expect(Math.hypot(p.x - c.players.get(a.id)!.x, p.z - z0)).toBeLessThan(4); expect(Math.abs(p.z)).toBeGreaterThan(8); await new Promise((r) => setTimeout(r, 5200)); expect(c.tables.has(T)).toBe(true); // the private table waits too
    a.send({ t: 'back' }); await a.until(() => a.msgs.some((m) => m.t === 'bot')); expect(a.chips).toBe(10_000 + a.msgs.find((m) => m.t === 'bot').d);
    a.send({ t: 'goto', table: T }); await a.until(() => p.table?.id === T); a.send({ t: 'goto', game: 'roulette', solo: true }); await a.until(() => a.me()?.table > 0 && a.me().table !== T); a.send({ t: 'away', s: 21 }); await a.until(() => p.table === null); const at = [p.x, p.z];
    a.ws.close(); await a.until(() => !p.conn); const b = new Bot(); b.cookie = a.cookie; await b.open(); expect([p.x, p.z]).toEqual(at); b.ws.close();
  }, 45_000);
  it('puts a page that starts again where its character was, once, and only on the floor', async () => {
    const a = await new Bot().signup('again1'), p = app.casino.players.get(a.id)!; a.send({ t: 'resume', x: 900, z: 0, ry: 0 }); await a.until(() => a.msgs.some((m) => m.t === 'at')); expect(p.z).toBeGreaterThan(8);
    a.send({ t: 'resume', x: 2, z: 3, ry: 1 }); await a.until(() => p.x === 2 && p.z === 3); a.send({ t: 'resume', x: 0, z: 5, ry: 1 }); await new Promise((r) => setTimeout(r, 80)); expect(p.x).toBe(2); a.ws.close();
  });
  it('never lets the wall close in on somebody when a private table goes', async () => {
    const a = await new Bot().signup('wall1'), c = app.casino, p = c.players.get(a.id)!; a.send({ t: 'goto', game: 'wheel', solo: true }); await a.until(() => !!p.table); const T = p.table!.id; expect(p.table!.idx).toBe(WINGS.wheel.minTables);
    a.send({ t: 'getup' }); await a.until(() => !p.table); await new Promise((r) => setTimeout(r, 5200)); expect(c.tables.has(T)).toBe(true); expect(walkable(p.x, p.z, c.places())).toBe(true);
    a.send({ t: 'move', x: p.x + 5, z: 0, ry: 1 }); await a.until(() => p.z === 0); await a.until(() => !c.tables.has(T)); expect(walkable(p.x, p.z, c.places())).toBe(true); a.ws.close();
  }, 20_000);
  it('moves an account to the newest device and keeps its chair through a short disconnect', async () => {
    const a = await new Bot().signup('dev'); a.send({ t: 'goto', game: 'crash' }); await a.until(() => !!a.me()?.table);
    const b = new Bot(); b.cookie = a.cookie; await b.open(); await a.until(() => a.closed === 4001); await b.until(() => !!b.me()?.table); expect(b.me().table).toBe(a.me().table);
    b.ws.close(); await new Promise((r) => setTimeout(r, 60)); const c = new Bot(); c.cookie = a.cookie; await c.open(); await c.until(() => !!c.me()?.table); c.ws.close();
  });
});

describe('activity for the owner', () => {
  it('writes a [stats] line with the names only when players or tables change, and counts visitors apart', async () => {
    const lines: string[] = [], log = () => app.stats.log((l) => lines.push(l)); expect(log()).toBe(false);
    const id = 'abcdefgh1234'; expect((await post('/api/here', { id })).status).toBe(200); expect((await post('/api/here', { id: '<x>' })).status).toBe(400); expect(app.stats.now()).toEqual({ rooms: 0, players: 0, bots: 0, visitors: 1 }); expect(log()).toBe(false);
    await post('/api/here', { id, gone: true }); const a = await new Bot().signup('stat1'), b = await new Bot().signup('stat2'); log(); log(); a.send({ t: 'goto', game: 'blackjack' }); await a.until(() => app.casino.players.get(a.id)!.table !== null); log();
    a.ws.close(); await b.until(() => !app.casino.players.get(a.id)?.conn); log(); const c = await new Bot().signup('stat 3'); b.ws.close(); await c.until(() => !app.casino.players.get(b.id)?.conn); log(); c.ws.close(); await new Promise<void>((r) => c.ws.once('close', () => r())); await c.until(() => !app.casino.players.get(c.id)?.conn); log();
    expect(lines).toEqual(['[stats] rooms=0 players=2 names=["stat1","stat2"]', '[stats] rooms=1 players=2 names=["stat1","stat2"]', '[stats] rooms=0 players=1 names=["stat2"]', '[stats] rooms=0 players=1 names=["stat 3"]', '[stats] rooms=0 players=0']); expect(app.stats.now().visitors).toBe(0);
  });
  it('keeps every name inside its own quotes in the log, on one line', () => {
    const names = ['a\n[stats] rooms=9 players=9', 'x","y', 'back\\slash', '\u202eright to left', 'a\u2028b', '\u001b[31m', '\ud83c half', 'דנה 🎲'], text = logNames(names);
    expect(JSON.parse(text)).toEqual(names); expect(text).not.toMatch(/(?! )[\p{C}\p{Z}]/u); expect(text).toContain('"דנה 🎲"'); expect(JSON.parse(logNames(Array.from({ length: 60 }, (_, i) => `p${i}`)))).toHaveLength(50);
  });
  it('answers /api/stats only with the key', async () => {
    const saved = process.env['STATS_KEY'], get = (h: Record<string, string> = {}) => fetch(`http://${base}/api/stats`, { headers: h }); try {
      delete process.env['STATS_KEY']; expect((await get()).status).toBe(404); process.env['STATS_KEY'] = 'only-a-test'; expect((await get()).status).toBe(401); expect((await get({ authorization: 'Bearer no' })).status).toBe(401);
      const r = await get({ authorization: 'Bearer only-a-test' }); expect(r.status).toBe(200); expect(r.headers.get('access-control-allow-origin')).toBe('*'); expect(await r.json()).toMatchObject({ game: 'Casino 81', rooms: 0, players: 0, bots: 0, visitors: 0, lastPlayerAt: null });
    } finally { if (saved === undefined) delete process.env['STATS_KEY']; else process.env['STATS_KEY'] = saved; }
  });
  it('without its own key, asks the server of the activity page about a key, remembers the answer and never floods it', async () => {
    const asks: string[] = []; let down = false; const gate = new Gate('x', async (_u, a) => { asks.push(a); if (down) throw new Error('down'); return a === 'Bearer right' ? 200 : 401; }), st = new Stats(app.casino, gate), get = async (k?: string, m = 'GET') => (await st.answer(m, k && `Bearer ${k}`)).status;
    const saved = process.env['STATS_KEY']; delete process.env['STATS_KEY']; try {
      expect(await get()).toBe(401); expect(await get(undefined, 'OPTIONS')).toBe(204); expect(asks.length).toBe(0); expect(await get('right')).toBe(200); expect(await get('right')).toBe(200); expect(await get('nope')).toBe(401); expect(await get('nope')).toBe(401); expect(asks).toEqual(['Bearer right', 'Bearer nope']);
      down = true; expect(await get('other')).toBe(503); down = false; for (let i = 0; i < 12; i++) await get('guess' + i); expect(asks.length).toBe(10); expect(await get('right')).toBe(200); expect(await get('new')).toBe(503);
    } finally { if (saved !== undefined) process.env['STATS_KEY'] = saved; }
  });
});
