import { expect, test } from 'vitest';
import { GAMES, SEATS, besideChair, freeSide, sideRoom } from '../shared/layout.ts';
import { giveRoom, makeWay } from '../src/three/space.ts';
import { hips, withThigh, type Skin } from '../src/three/hips.ts';


test('whoever dances from a chair has room from every chair and every other dancer', () => {
  for (const g of GAMES) SEATS[g].forEach((_, i) => {
    const p = besideChair(g, i); expect(Math.abs(freeSide(g, i))).toBe(1);
    SEATS[g].forEach((s, j) => { expect(Math.hypot(p.x - s.x, p.z - s.z), `${g} ${i} chair ${j}`).toBeGreaterThan(0.6); if (j !== i) { const q = besideChair(g, j); expect(Math.hypot(p.x - q.x, p.z - q.z), `${g} ${i} ${j}`).toBeGreaterThan(0.8); } });
  });
});

test('the cloth at the hips is cut without gaps and bends along the groin', () => {
  // A square of cloth over the left hip: every side inside it still belongs to two triangles after the cut.
  const pos = new Float32Array([0.02, 0.7, 0.09, 0.16, 0.7, 0.09, 0.16, 0.98, 0.09, 0.02, 0.98, 0.09]), n = 4, b = () => new Uint8Array(n * 4), bw = b(); for (let i = 0; i < n; i++) bw[i * 4] = 255;
  const s: Skin = { pos, nor: new Int8Array(n * 4), reg: new Float32Array(n).fill(8), bi: b(), bw, tone: b(), ex: b(), lid: b(), smi: b(), card: b(), dir: b() }, h = hips(s, new Uint16Array([0, 1, 2, 0, 2, 3]), 6, false);
  const sides = new Map<string, number>(); for (let i = 0; i < h.idx.length; i += 3) for (let k = 0; k < 3; k++) { const e = [h.idx[i + k]!, h.idx[i + ((k + 1) % 3)]!].sort((x, y) => x - y).join(); sides.set(e, (sides.get(e) ?? 0) + 1); }
  for (const [e, c] of sides) if (c === 1) { const [p, q] = e.split(',').map(Number), edge = (j: number, v: number) => Math.abs(h.pos[p! * 3 + j]! - v) < 1e-5 && Math.abs(h.pos[q! * 3 + j]! - v) < 1e-5; expect(edge(0, 0.02) || edge(0, 0.16) || edge(1, 0.7) || edge(1, 0.98), e).toBe(true); }
  expect(h.solid).toBe(h.idx.length); for (let i = 0; i < h.reg.length; i++) expect(h.bw[i * 4]! + h.bw[i * 4 + 1]! + h.bw[i * 4 + 2]! + h.bw[i * 4 + 3]!).toBe(255);
  expect(withThigh(0.1, 0.7, 0.09)).toBe(1); expect(withThigh(0.1, 1.02, 0.09)).toBe(0); expect(withThigh(0.1, 0.9, 0.09)).toBe(withThigh(-0.1, 0.9, 0.09));
});

test('a glass and an ashtray stand on their own side of the table', () => {
  for (const g of GAMES) SEATS[g].forEach((s, i) => { const x = sideRoom(g, i, 0.52); expect(x).toBeGreaterThanOrEqual(0.19); expect(x).toBeLessThanOrEqual(0.34); const at = (q: typeof s, side: number, k: number) => ({ x: q.x + Math.sin(q.ry) * 0.52 + Math.cos(q.ry) * side * k, z: q.z + Math.cos(q.ry) * 0.52 - Math.sin(q.ry) * side * k }); const glass = at(s, -1, x); SEATS[g].forEach((o, j) => { if (j === i) return; const tray = at(o, 1, sideRoom(g, j, 0.52)); expect(Math.hypot(glass.x - tray.x, glass.z - tray.z), `${g} ${i} ${j}`).toBeGreaterThan(0.1); }); });
});
test('people behind a chair make way for its dancer, and nobody else moves', () => {
  expect(makeWay(0, -0.5, { x: 0, z: 0 }, 0)).toEqual([-0, -0.35]); expect(makeWay(1, -0.5, { x: 0, z: 0 }, 0)).toEqual([0, 0]); expect(makeWay(0, -1, { x: 0, z: 0 }, 0)).toEqual([0, 0]);
});
test('two neighbours get a wall half way, there from the first moment', () => {
  const one = (x: number, build: number, smoke = false) => ({ walls: new Map(), fresh: true, pose: 'sit', up: false, smoke: smoke || null, drink: null, tall: 1, look: { build }, root: { position: { x, y: 0, z: 0 }, rotation: { y: 0 } }, floor(v: any) { return v.set(x, 0, 0); } }) as any;
  const a = one(0, 0), b = one(0.6, 0), c = one(1.2, 3), d = one(1.8, 1, true); giveRoom([a, b, c, d].map((p, i) => ({ id: i + 1, p })), 0.016);
  expect(a.walls.get(2)).toMatchObject({ x: 1, d: 0.3, k: 1 }); expect(b.walls.get(1).d).toBeCloseTo(0.3); expect(b.walls.get(3).d).toBeLessThan(0.3); expect(b.walls.get(3).d + c.walls.get(2).d).toBeCloseTo(0.6); expect(d.walls.get(3).d).toBeCloseTo(0.3); // beside an ashtray the wall stays in the middle
});
