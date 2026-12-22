/** European roulette: one zero, 37 pockets, in the order they stand on the wheel. */
export const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n: number) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

/** u and v place the chip on the layout: u in columns (0..12, zero is left of 0), v in rows (0 = the row of 3). */
export interface RBet { nums: number[]; pay: number; u: number; v: number }
export const RBETS: Record<string, RBet> = {};
const num = (col: number, row: number) => col * 3 + (3 - row); // row 0 = 3,6,9.. row 2 = 1,4,7..
RBETS['n0'] = { nums: [0], pay: 35, u: -0.5, v: 1.5 };
for (let c = 0; c < 12; c++) for (let r = 0; r < 3; r++) {
  const n = num(c, r);
  RBETS['n' + n] = { nums: [n], pay: 35, u: c + 0.5, v: r + 0.5 };
  if (r < 2) RBETS[`s${num(c, r + 1)}-${n}`] = { nums: [num(c, r + 1), n], pay: 17, u: c + 0.5, v: r + 1 };
  if (c < 11) RBETS[`s${n}-${num(c + 1, r)}`] = { nums: [n, num(c + 1, r)], pay: 17, u: c + 1, v: r + 0.5 };
  if (c < 11 && r < 2) {
    const q = [num(c, r), num(c, r + 1), num(c + 1, r), num(c + 1, r + 1)].sort((a, b) => a - b);
    RBETS['c' + q.join('-')] = { nums: q, pay: 8, u: c + 1, v: r + 1 };
  }
}
for (let r = 0; r < 3; r++) RBETS[`s0-${num(0, r)}`] = { nums: [0, num(0, r)], pay: 17, u: 0, v: r + 0.5 };
for (let c = 0; c < 12; c++) {
  const t = [num(c, 2), num(c, 1), num(c, 0)];
  RBETS['t' + t[0]] = { nums: t, pay: 11, u: c + 0.5, v: 3 };
  if (c < 11) RBETS['l' + t[0]] = { nums: [...t, num(c + 1, 2), num(c + 1, 1), num(c + 1, 0)], pay: 5, u: c + 1, v: 3 };
}
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const all = range(1, 36);
for (let r = 0; r < 3; r++) RBETS['col' + (3 - r)] = { nums: all.filter((n) => n % 3 === (3 - r) % 3), pay: 2, u: 12.5, v: r + 0.5 };
for (let d = 0; d < 3; d++) RBETS['doz' + (d + 1)] = { nums: range(d * 12 + 1, d * 12 + 12), pay: 2, u: d * 4 + 2, v: 3.5 };
RBETS['low'] = { nums: range(1, 18), pay: 1, u: 1, v: 4.5 };
RBETS['even'] = { nums: all.filter((n) => n % 2 === 0), pay: 1, u: 3, v: 4.5 };
RBETS['red'] = { nums: all.filter((n) => RED.has(n)), pay: 1, u: 5, v: 4.5 };
RBETS['black'] = { nums: all.filter((n) => !RED.has(n)), pay: 1, u: 7, v: 4.5 };
RBETS['odd'] = { nums: all.filter((n) => n % 2 === 1), pay: 1, u: 9, v: 4.5 };
RBETS['high'] = { nums: range(19, 36), pay: 1, u: 11, v: 4.5 };

/** The bet under a point of the layout, or null. Points near a line mean the bet on that line. */
export function betAt(u: number, v: number): string | null {
  if (v > 3.18 && v <= 4 && u >= 0 && u <= 12) return 'doz' + (Math.min(2, Math.floor(u / 4)) + 1);
  if (v > 4 && v <= 5 && u >= 0 && u <= 12) return ['low', 'even', 'red', 'black', 'odd', 'high'][Math.min(5, Math.floor(u / 2))]!;
  if (v < -0.1 || v > 3.18) return null;
  if (u > 12 && u <= 13.05) return 'col' + (3 - Math.min(2, Math.max(0, Math.floor(v))));
  if (u < -0.2 && u > -1.05) return 'n0';
  if (u < -0.2 || u > 12) return null;
  const near = 0.2;
  let best: string | null = null, bd = 1e9;
  for (const k in RBETS) {
    const b = RBETS[k]!;
    if (k[0] === 'n' || /^(col|doz|low|even|red|black|odd|high)/.test(k)) continue;
    const du = Math.abs(b.u - u), dv = Math.abs(b.v - v);
    // A split sits along a whole edge; a corner only at its crossing.
    const alongU = b.nums.length === 2 && Number.isInteger(b.v) ? 0.28 : b.nums.length === 3 ? 0.28 : near;
    const alongV = b.nums.length === 2 && Number.isInteger(b.u) ? 0.28 : near;
    if (du < alongU && dv < alongV) { const d = du * du + dv * dv; if (d < bd) { bd = d; best = k; } }
  }
  if (best) return best;
  const c = Math.min(11, Math.max(0, Math.floor(u))), r = Math.min(2, Math.max(0, Math.floor(v)));
  return 'n' + num(c, r);
}
