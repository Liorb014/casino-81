// The way to a chair: the shortest one from where a person stands, round tables, chairs, ropes and people.
import { BJ, DEALER, GAMES, PK, PLAZA_X, PLAZA_Z, RL, SEATS, WINGS, WING_HALF, inWing, ropePosts, tablePose, toLocal, walkable, wingLength, type Game } from './layout.ts';

export interface Spot { x: number; z: number }
export interface Standing { game: Game; idx: number; solo: number }
const CELL = 0.2, BODY = 0.25;
/** The pillars of the hall, one in each quarter. */
const PILLARS = [[3.5, PLAZA_Z - 0.62], [PLAZA_X - 0.75, PLAZA_Z - 0.62], [PLAZA_X - 0.55, WING_HALF + 0.42]] as const;
const near = (x: number, z: number, a: Spot, b: Spot) => { const dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a.x - dx * k, z - a.z - dz * k); };
/** Is this place, in the table's own space, taken by the table, its dealer, a chair or the rope? */
export function taken(game: Game, solo: boolean, x: number, z: number, m = BODY): boolean {
  if (game === 'blackjack') { if (Math.hypot(x, z - BJ.cz) < BJ.r + 0.05 + m && z > -0.85 - m) return true; }
  else if (game === 'roulette') { if (Math.abs(x) < RL.halfL + 0.05 + m && Math.abs(z) < RL.halfW + 0.05 + m) return true; }
  else if (game === 'poker') { if ((x / (PK.a + 0.05 + m)) ** 2 + (z / (PK.b + 0.05 + m)) ** 2 < 1) return true; }
  else if (game === 'slots') { if (Math.abs(x) < 2.0 + m && z < 0.2 + m) return true; }
  else if ((Math.hypot(x, z + 1.15) < 2.1 + m && z > -1.4) || (Math.abs(x) < 2.6 && z < -1)) return true;
  const d = DEALER[game]; if (Math.hypot(x - d.x, z - d.z) < 0.35 + m) return true;
  for (const s of SEATS[game]) if (Math.hypot(x - s.x, z - s.z) < 0.22 + m) return true;
  if (solo) { const p = ropePosts(game); for (let k = 0; k < 4; k++) if (k === 1 ? Math.min(Math.hypot(x - p[1]!.x, z - p[1]!.z), Math.hypot(x - p[2]!.x, z - p[2]!.z)) < 0.17 + m : near(x, z, p[k]!, p[k + 1]!) < 0.1 + m) return true; }
  return false;
}
/** `tables`: those that stand in the hall; `people`: who stands still on the way. */
export function route(from: Spot, to: Spot, places: Record<Game, number>, tables: Standing[], people: Spot[] = []): Spot[] {
  const poses = tables.map((t) => ({ ...t, p: tablePose(t.game, t.idx) })), crowd = people.filter((q) => Math.hypot(q.x - to.x, q.z - to.z) > 0.5 && Math.hypot(q.x - from.x, q.z - from.z) > 0.5);
  const seen = new Map<number, boolean>();
  const clear = (x: number, z: number): boolean => {
    let ok = walkable(x, z, places); if (!ok) for (const g of GAMES) { const { along, lat } = inWing(g, x, z); if (along > 0.3 && along < wingLength(g, places[g]) - 0.35 && Math.abs(lat) < WING_HALF - 0.35 && WINGS[g]) { ok = true; break; } }
    if (!ok) return false; for (const t of poses) { if (Math.abs(x - t.p.x) > 4.6 || Math.abs(z - t.p.z) > 4.6) continue; const l = toLocal(t.p, x, z); if (taken(t.game, !!t.solo, l.x, l.z)) return false; }
    for (const [a, b] of PILLARS) if (Math.hypot(Math.abs(x) - a, Math.abs(z) - b) < 0.62 + BODY - 0.05) return false;
    for (const q of crowd) if (Math.hypot(x - q.x, z - q.z) < 0.5) return false; return true;
  };
  const x0 = Math.min(from.x, to.x, -26) - 1, W = 2048, key = (i: number, j: number) => i * W + j, z0 = -70, X = (i: number) => x0 + i * CELL, Z = (j: number) => z0 + j * CELL, open = (i: number, j: number) => { const k = key(i, j); let v = seen.get(k); if (v === undefined) seen.set(k, (v = clear(X(i), Z(j)))); return v; };
  const sees = (a: Spot, b: Spot) => { const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 0.08); for (let i = 1; i < n; i++) if (!clear(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false; return true; };
  if (sees(from, to)) return [to];
  // The free cell next to a place, for somebody who stands very close to something.
  const cell = (p: Spot): [number, number] | null => { const a = Math.round((p.x - x0) / CELL), b = Math.round((p.z - z0) / CELL); let best: [number, number] | null = null, bd = 9; for (let r = 0; r < 8 && !best; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r && open(a + i, b + j)) { const d = Math.hypot(X(a + i) - p.x, Z(b + j) - p.z); if (d < bd) { bd = d; best = [a + i, b + j]; } } return best; };
  const S = cell(from), E = cell(to); if (!S || !E) return [to];
  const cost = new Map<number, number>([[key(...S), 0]]), back = new Map<number, number>(), heap: [number, number][] = [], end = key(...E), left = (i: number, j: number) => { const a = Math.abs(i - E[0]), b = Math.abs(j - E[1]); return Math.max(a, b) + 0.4142 * Math.min(a, b); };
  const push = (f: number, k: number) => { let i = heap.push([f, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= f) break; heap[i] = heap[p]!; i = p; } heap[i] = [f, k]; };
  const pop = () => { const top = heap[0]!, e = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[c]![0] >= e[0]) break; heap[i] = heap[c]!; i = c; } heap[i] = e; } return top[1]; };
  push(left(...S), key(...S)); const done = new Set<number>();
  while (heap.length) {
    const k = pop(); if (k === end) break; if (done.has(k)) continue; done.add(k); const i = Math.floor(k / W), j = k % W, c = cost.get(k)!;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; if (!open(i + a, j + b) || (a && b && !(open(i + a, j) && open(i, j + b)))) continue; const n = key(i + a, j + b), q = c + (a && b ? 1.4142 : 1); if (q < (cost.get(n) ?? 1e9)) { cost.set(n, q); back.set(n, k); push(q + left(i + a, j + b), n); } }
  }
  if (!cost.has(end)) return [to]; const pts: Spot[] = [to]; for (let k: number | undefined = end; k !== undefined; k = back.get(k)) pts.push({ x: X(Math.floor(k / W)), z: Z(k % W) }); pts.push(from); pts.reverse();
  // Straight wherever the next points can be seen.
  const out: Spot[] = []; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 1), s = 1; while (i + s * 2 < pts.length && sees(pts[i]!, pts[i + s * 2]!)) s *= 2; j = Math.min(pts.length - 1, i + s); while (j + 1 < pts.length && sees(pts[i]!, pts[j + 1]!)) j++; if (j === pts.length - 1 || Math.hypot(pts[j]!.x - pts[i]!.x, pts[j]!.z - pts[i]!.z) > 0.05) out.push(pts[j]!); i = j; }
  return out;
}
