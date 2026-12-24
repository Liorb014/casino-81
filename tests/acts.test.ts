import { describe, expect, it } from 'vitest';
import { Casino, type Conn } from '../server/casino.ts';
import { FileStore } from '../server/store.ts';
import { route } from '../shared/route.ts';
import { GAMES, LOBBY_Z, PLAZA_Z, WINGS, entrance, besideChair, tablePose, toWorld, walkable, type Game } from '../shared/layout.ts';
import { cleanLook, randomLook } from '../shared/look.ts';

const places = Object.fromEntries(GAMES.map((g) => [g, WINGS[g].minTables])) as Record<Game, number>;
async function room() {
  const store = new FileStore(); await store.init(); let now = 1_000_000; const c = new Casino(store, (n) => Math.floor(Math.random() * n), () => now), got = new Map<number, any[]>();
  const come = (id: number) => { const box: any[] = []; got.set(id, box); const conn: Conn = { send: (t) => { box.push(JSON.parse(t)); }, bin: () => {}, close: () => {}, buffered: () => 0 }; return c.join({ id, name: 'p' + id, pass: '', chips: 1000, look: {} }, conn); };
  return { c, come, go: (ms: number) => { for (let i = 0; i < ms; i += 100) { now += 100; c.tick(); } }, take: (id: number, t: string) => { const b = got.get(id)!, r = b.filter((m) => m.t === t); b.length = 0; return r; } };
}
const seen = (msgs: any[], id: number) => msgs.flatMap((m) => m.add ?? []).filter((p: any) => p.id === id).at(-1);
describe('what a character does', () => {
  it('shows emojis and gestures to the people around, only from the list, and not too many', async () => {
    const r = await room(), a = r.come(1); r.come(2); r.go(300); r.take(1, ''); r.take(2, '');
    r.c.handle(a, { t: 'fx', e: '😂' }); r.c.handle(a, { t: 'fx', e: 'dance' }); expect(r.take(2, 'fx')).toEqual([{ t: 'fx', id: 1, e: '😂' }, { t: 'fx', id: 1, e: 'dance' }]);
    for (const e of ['<b>', 'toString', 'constructor', '', undefined, '😂😂', { a: 1 }]) r.c.handle(a, { t: 'fx', e }); expect(r.take(2, 'fx')).toEqual([]);
    r.take(1, ''); for (let i = 0; i < 20; i++) r.c.handle(a, { t: 'fx', e: '🔥' }); expect(r.take(2, 'fx').length).toBe(6); expect(r.take(1, 'no').at(-1).why).toBe('slow_fx'); r.go(8200); r.c.handle(a, { t: 'fx', e: '🔥' }); expect(r.take(2, 'fx').length).toBe(1);
  });
  it('lets a line, a smoke and a drink be taken again and again', async () => {
    const r = await room(), a = r.come(1); r.come(2); r.go(300);
    for (let i = 0; i < 4; i++) { r.take(1, ''); r.take(2, ''); r.c.handle(a, { t: 'line', bare: i % 2 === 1 }); r.go(200); const p = seen(r.take(2, 'people'), 1); expect(p.line).toBeLessThan(400); expect(p.bare).toBe(i % 2 === 1); expect(r.take(1, 'no')).toEqual([]); r.c.handle(a, { t: 'line' }); expect(r.take(1, 'no')[0].why).toBe('not_now'); r.go(7000); }
    for (const k of [1, 2, 1, 2]) { r.take(2, ''); r.c.handle(a, { t: 'smoke', k }); r.go(3000); r.c.handle(a, { t: 'ash' }); r.go(200); const s = seen(r.take(2, 'people'), 1).smoke; expect(s[0]).toBe(k); expect(s[2]).toBeGreaterThan(0); expect(s[3]).toBe(0); }
    r.c.handle(a, { t: 'smoke', k: 0 }); r.go(200); expect(seen(r.take(2, 'people'), 1).smoke).toBe(0); r.take(1, ''); r.c.handle(a, { t: 'ash' }); expect(r.take(1, 'no').length).toBe(1);
    for (let i = 0; i < 3; i++) { r.c.handle(a, { t: 'drink', k: 2 }); r.go(200); expect(seen(r.take(2, 'people'), 1).drink[0]).toBe(2); r.go(4600); expect(seen(r.take(2, "people"), 1).drink).toBe(0); }
    r.c.handle(a, { t: 'drink', k: 1 }); for (let i = 0; i < 7; i++) { r.go(3100); r.c.handle(a, { t: 'sip' }); } r.go(200); expect(seen(r.take(2, 'people'), 1).drink[2]).toBe(8); r.go(4500); expect(seen(r.take(2, 'people'), 1).drink).toBe(0); r.c.handle(a, { t: 'drink', k: 1 }); r.go(200); expect(seen(r.take(2, 'people'), 1).drink[2]).toBe(1);
  });
  it('lets a cigarette and a cigar burn down by themselves', async () => {
    const r = await room(), a = r.come(1); r.come(2); r.c.handle(a, { t: 'smoke', k: 1 }); r.go(149_000); expect(seen(r.take(2, 'people'), 1).smoke[0]).toBe(1); r.go(2300); expect(seen(r.take(2, 'people'), 1).smoke).toBe(0);
  });
});
describe('the lobby', () => {
  it('starts everybody in the lobby, from where the way leads through the doors to every table', async () => {
    const r = await room(), a = r.come(1); expect(a.z).toBeGreaterThan(PLAZA_Z + 5); expect(a.z).toBeLessThan(LOBBY_Z);
    for (let i = 0; i < 40; i++) { const e = entrance(); expect(walkable(e.x, e.z, places)).toBe(true); for (let z = e.z; z > 6.9; z -= 0.1) expect(walkable(e.x * Math.max(0, (z - PLAZA_Z - 2) / 6), z, places), 'z ' + z).toBe(true); }
    for (const g of GAMES) { let p: { x: number; z: number } = a, crossed = 0; for (const q of route({ x: a.x, z: a.z }, toWorld(tablePose(g, 1), besideChair(g, 0).x, besideChair(g, 0).z), places, [{ game: g, idx: 1, solo: 0 }])) { const at = Math.abs(p.x + ((q.x - p.x) * (p.z - PLAZA_Z)) / (p.z - q.z)); if ((p.z - PLAZA_Z) * (q.z - PLAZA_Z) < 0 && at < 5) { crossed++; expect(at).toBeLessThan(1.2); } p = q; } expect(crossed).toBe(1); }
    for (const [x, z] of [[3, 11], [-2.7, 15.8], [3.2, 15.8], [0, 20.8], [0, -10.4], [4.5, 15]]) expect(walkable(x!, z!, places), `${x},${z}`).toBe(false);
  });
});
describe('looks', () => {
  it('has beards and builds, and keeps looks saved before them', () => {
    expect(cleanLook({ body: 0, skin: 2, hair: 1, hairColor: 1, outfit: 0, color: 3, extra: 0 })).toMatchObject({ skin: 2, beard: 0, stache: 0, face: 0, build: 0 }); for (const [old, beard, stache] of [[1, 0, 1], [2, 1, 0], [3, 1, 1]]) expect(cleanLook({ beard: old, build: 3 })).toMatchObject({ beard, stache, build: 3 }); expect(cleanLook({ beard: 16, stache: 14, face: 19, chin: 15, hair: 27, skin: 11, shape: 12 })).toMatchObject({ beard: 16, stache: 14, face: 19, chin: 15, hair: 27, skin: 11, shape: 12 }); expect(cleanLook({ beard: 17, stache: 15, face: 20, chin: 16, hair: 28, shape: 13, build: -1 })).toMatchObject({ beard: 0, stache: 0, face: 0, chin: 0, hair: 0, shape: 0, build: 0 });
    const all = Array.from({ length: 4000 }, () => randomLook()); expect(new Set(all.map((l) => l.build)).size).toBe(4); expect(new Set(all.map((l) => l.beard)).size).toBe(17); expect(new Set(all.map((l) => l.stache)).size).toBe(15); expect(new Set(all.map((l) => l.face)).size).toBe(20); expect(new Set(all.map((l) => l.shape)).size).toBe(13); expect(new Set(all.map((l) => l.chin)).size).toBe(16); expect(new Set(all.map((l) => l.hair)).size).toBe(27); expect(all.some((l) => l.body && (l.beard || l.stache))).toBe(false); expect(new Set(all.map((l) => l.age)).size).toBe(4); expect(new Set(all.map((l) => l.height)).size).toBe(4); expect(new Set(all.map((l) => l.eyes)).size).toBe(9);
  });
  it('has an age, a height and eyes of their own, and leaves saved looks the eyes they had', () => {
    expect(cleanLook({ age: 3, height: 3, eyes: 8 })).toMatchObject({ age: 3, height: 3, eyes: 8 }); expect(cleanLook({ age: 4, height: 4, eyes: 9 })).toMatchObject({ age: 0, height: 0, eyes: 0 }); expect(cleanLook({ skin: 5, hairColor: 1, color: 0 }).eyes).toBe(0); expect([0, 1, 2].map((color) => cleanLook({ skin: 1, hairColor: 0, color }).eyes)).toEqual([6, 1, 4]);
    const a = cleanLook({ skin: 0, hair: 2, hairColor: 3, eyes: 4, color: 5, age: 2 }); for (let skin = 1; skin < 12; skin++) expect({ ...cleanLook({ ...a, skin }), skin: 0 }).toEqual(a);
  });
});
