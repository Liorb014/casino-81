import { expect, test } from 'vitest';
import { GAMES, SEATS, WINGS, aisleOf, besideChair, fromWing, nearWalk, tablePose, toLocal, toWorld, walkable, type Game } from '../shared/layout.ts';
import { route, taken, type Spot, type Standing } from '../shared/route.ts';

const places = Object.fromEntries(GAMES.map((g) => [g, WINGS[g].minTables])) as Record<Game, number>;
const hall: Standing[] = GAMES.flatMap((game) => Array.from({ length: places[game] }, (_, idx) => ({ game, idx, solo: 0 })));
const length = (a: Spot, pts: Spot[]) => { let l = 0, p = a; for (const q of pts) { l += Math.hypot(q.x - p.x, q.z - p.z); p = q; } return l; };
/** Walks along and says what is in the way. */
const hits = (a: Spot, pts: Spot[], tables: Standing[]) => { let p = a; for (const q of pts) { const l = Math.hypot(q.x - p.x, q.z - p.z); for (let d = 0; d <= l; d += 0.05) { const x = p.x + ((q.x - p.x) * d) / (l || 1), z = p.z + ((q.z - p.z) * d) / (l || 1); for (const t of tables) { const k = toLocal(tablePose(t.game, t.idx), x, z); if (Math.hypot(k.x, k.z) < 4.6 && taken(t.game, !!t.solo, k.x, k.z, 0.1)) return `${t.game} ${t.idx} at ${k.x.toFixed(2)},${k.z.toFixed(2)}`; } } p = q; } return ''; };
const chair = (t: Standing, i: number) => { const s = besideChair(t.game, i); return toWorld(tablePose(t.game, t.idx), s.x, s.z); };

test('from the aisle every chair is reached straight, touching no table and no chair', () => {
  for (const solo of [0, 7]) for (const t of hall.filter((q) => q.idx < 2)) SEATS[t.game].forEach((_, i) => {
    const tables = hall.map((q) => (q.game === t.game && q.idx === t.idx ? { ...q, solo } : q)), to = chair(t, i), a = aisleOf(t.game, t.idx, tablePose(t.game, t.idx).x, tablePose(t.game, t.idx).z), pts = route(a, to, places, tables);
    expect(hits(a, pts, tables), `${t.game} ${i} ${solo}`).toBe(''); const far = Math.hypot(to.x - a.x, to.z - a.z); expect(length(a, pts), `${t.game} ${i} ${solo}`).toBeLessThan(far * 1.35 + 1.2); expect(pts.length).toBeLessThan(6);
  });
});
test('from the lobby and from other wings the way is short and clear', () => {
  const T0 = performance.now(); let n = 0; for (const t of hall.filter((q) => q.idx === places[q.game] - 1)) for (const a of [{ x: 0.4, z: 19 }, { x: 2, z: 5 }, ...GAMES.map((g) => fromWing(g, 6, 0))]) {
    const to = chair(t, 0), pts = route(a, to, places, hall); n++; expect(hits(a, pts, hall), `${t.game} from ${a.x},${a.z}`).toBe(''); expect(pts.at(-1)).toEqual(to); expect(pts.length).toBeLessThan(14); expect(length(a, pts), `${t.game} from ${a.x},${a.z}`).toBeLessThan(a.z > 11 ? a.z - 10 + (Math.abs(to.x) + Math.abs(to.z - 10)) * 1.25 + 3 : (Math.abs(to.x - a.x) + Math.abs(to.z - a.z)) * 1.25 + 3);
  } console.log(`${((performance.now() - T0) / n).toFixed(1)} ms a way`);
});
test('goes round somebody who stands on the way', () => {
  const t = hall[0]!, a = fromWing('blackjack', 4, 0), to = chair(t, 2), mid = { x: (a.x + to.x) / 2, z: (a.z + to.z) / 2 }; let p: Spot = a, best = 9;
  for (const q of route(a, to, places, hall, [mid])) { for (let k = 0; k <= 40; k++) best = Math.min(best, Math.hypot(p.x + ((q.x - p.x) * k) / 40 - mid.x, p.z + ((q.z - p.z) * k) / 40 - mid.z)); p = q; } expect(best).toBeGreaterThan(0.45);
});
test('a place in a wall or a pillar has a free one next to it, and every way out of a chair ends on the floor', () => {
  for (const [x, z] of [[-34.6, 0], [22.6, 10.38], [9, 12], [0, 0], [60, 60], [3.4, 14]] as const) { const q = nearWalk(x, z, places); expect(walkable(q.x, q.z, places), `${x} ${z}`).toBe(true); }
  expect(nearWalk(5, 5, places)).toEqual({ x: 5, z: 5 }); const q = nearWalk(-34.6, 0, places); expect(Math.hypot(q.x + 34.6, q.z)).toBeLessThan(2.5);
  for (const g of GAMES) for (let i = 0; i < places[g]; i++) for (const s of SEATS[g]) { const w = toWorld(tablePose(g, i), s.x, s.z), a = aisleOf(g, i, w.x, w.z); expect(walkable(a.x, a.z, places), `${g} ${i}`).toBe(true); }
});
