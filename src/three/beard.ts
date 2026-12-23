/** Beards and moustaches, grown hair by hair out of the skin where hair really grows. Everything is measured on the regular head, in metres from its middle; the kind of face moves it all afterwards. */
type V3 = [number, number, number];
export interface Grown { v: number; t: number; pos: Float32Array; nor: Int8Array; tone: Uint8Array; low: Float32Array; idx: number[] }
export interface Skin { pos: ArrayLike<number>; nor: ArrayLike<number>; idx: ArrayLike<number>; v: number; t: number; ok: (i: number) => boolean }
const { abs, min, max, sin, cos, exp, hypot, PI, sign } = Math, cl = (v: number) => min(1, max(0, v)), ss = (a: number, b: number, v: number) => { const k = cl((v - a) / (b - a)); return k * k * (3 - 2 * k); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
const line = (x: number, X: number[], Y: number[]) => { if (x <= X[0]!) return Y[0]!; for (let i = 1; i < X.length; i++) if (x <= X[i]!) return mix(Y[i - 1]!, Y[i]!, (x - X[i - 1]!) / (X[i]! - X[i - 1]!)); return Y[Y.length - 1]!; };

// ---- where hair grows: each gives how dense it is at a point, from 0 to 1. `a` is the distance from the middle line.
/** The upper edge on the cheek, from the ear to the corner of the mouth. */
const cheekLine = (z: number) => line(z, [0.006, 0.022, 0.04, 0.058, 0.072, 0.082], [0.012, -0.014, -0.034, -0.0455, -0.0505, -0.0525]);
/** The lower edge: under the jaw at the side, above the throat in front. */
const throat = (z: number) => line(z, [0.0, 0.025, 0.05, 0.075], [-0.066, -0.09, -0.108, -0.121]);
const lips = (a: number, y: number) => ss(1.0, 1.2, hypot(a / 0.0262, (y + 0.0608) / (y > -0.0608 ? 0.0066 : 0.0108)));
const sides = (a: number, y: number, z: number, soft = 0.007) => ss(0.0, soft, cheekLine(z) - y) * ss(-0.004, 0.012, y - throat(z)) * ss(0.007, 0.016, z) * ss(0.0785, 0.0745, a) * lips(a, y) * ss(-0.043, -0.05, y - (a > 0.036 ? 0.08 : 0));
/** Just under the lower lip only the middle grows. */
const under = (a: number, y: number) => 1 - 0.85 * ss(0.0045, 0.009, a) * ss(0.029, 0.021, a) * ss(-0.0795, -0.0745, y) * ss(-0.064, -0.067, y);
const fullZone = (a: number, y: number, z: number) => sides(a, y, z) * under(a, y) * ss(0.0265, 0.037, a + max(0, -0.0665 - y) * 9);
/** Just above the edge of the upper lip of the human head, measured on it, and on down past the corner of the mouth. */
const lipTop = (a: number) => line(a, [0, 0.003, 0.006, 0.009, 0.012, 0.015, 0.018, 0.021, 0.024, 0.027, 0.031, 0.037], [-0.0527, -0.0521, -0.0521, -0.0525, -0.0536, -0.0543, -0.0551, -0.0562, -0.0572, -0.0588, -0.062, -0.067]);
const stacheZone = (a: number, y: number, z: number, wide = 0.0285, high = 0.0118) => { const b = lipTop(a), h = min(0.0108, high) * (1 - 0.35 * (a / wide) ** 2); return ss(-0.0405, -0.0428, y - (a > 0.014 ? (a - 0.014) * 0.3 : 0)) * ss(-0.0004, 0.0012, y - b) * ss(0.0008, -0.0012, y - b - h) * ss(wide + 0.0015, wide - 0.003, a) * ss(0.05, 0.06, z) * (1 - 0.45 * exp(-((a / 0.0024) ** 2))); };
const chinZone = (a: number, y: number, z: number, w = 0.0225) => max(ss(w + 0.002, w - 0.004, a - 0.1 * max(0, -y - 0.1)) * ss(-0.0755, -0.08, y), ss(0.0062, 0.0035, a) * ss(-0.0725, -0.0742, y)) * ss(-0.125, -0.117, y) * ss(0.035, 0.05, z);
const ringZone = (a: number, y: number, z: number) => max(ss(0.0055, 0.0035, abs(a - 0.0318 + 0.05 * max(0, -y - 0.075))) * ss(-0.05, -0.062, y) * ss(-0.104, -0.096, y), chinZone(a, y, z, 0.031)) * ss(0.045, 0.055, z);

interface Coat { n: number; /** density */ zone: (a: number, y: number, z: number) => number; /** length, width, pieces */ len: (a: number, y: number, z: number) => number; w: number; seg: number; /** how far it stands off the skin, 0 to 1 */ rise: number; /** the way it grows, before it is laid on the skin */ way: (a: number, y: number, z: number) => V3; /** bends the hair to a line: where its end goes for a root */ to?: (a: number, y: number, z: number, r: () => number) => V3; along?: V3[]; still?: boolean; /** how far over the lip the hairs of a moustache may hang */ over?: number; mess?: number; fall?: number }
const down: Coat['way'] = (a, y, z) => [a > 0.05 ? -0.12 : 0.05, -1, y < -0.1 ? 0.75 : z > 0.06 ? 0.22 : 0.3];
const out: Coat['way'] = (a) => [0.35 + a * 28, -0.95, 0.12];
const FULL = (len: number, chin: number, n = 2500, rise = 0.5): Coat => ({ n, zone: fullZone, len: (a, y) => mix(len, chin, ss(-0.07, -0.105, y) * ss(0.05, 0.025, a)) * mix(0.5, 1, ss(0.012, -0.03, y)), w: 0.0011, seg: 2, rise, way: down, fall: 0.35 });
const BEARD: Coat[][] = [
  [],
  [{ ...FULL(0.0056, 0.0088, 4000, 0.44), w: 0.00105, mess: 0.7, fall: 0.2 }],
  [{ ...FULL(0.0038, 0.0052, 4300, 0.42), w: 0.00095, seg: 1 }],
  [{ n: 820, zone: (a, y, z) => chinZone(a, y, z), len: (_, y) => mix(0.007, 0.018, ss(-0.075, -0.1, y)), w: 0.001, seg: 2, rise: 0.4, way: down, fall: 0.4 }, { n: 330, zone: (a, y, z) => chinZone(a, y, z, 0.02) * ss(-0.082, -0.09, y), len: () => 1, w: 0.0013, seg: 4, rise: 0.5, way: down, to: (a, y, _z, r) => [a * 0.16, -0.136 - r() * 0.018 + (y + 0.1) * 0.15, 0.086 + r() * 0.004] }],
  [{ n: 1250, zone: ringZone, len: (_, y) => mix(0.0055, 0.0085, ss(-0.08, -0.1, y)), w: 0.001, seg: 2, rise: 0.4, way: down, fall: 0.3 }],
  [FULL(0.011, 0.02, 1700), { n: 620, zone: (a, y, z) => fullZone(a, y, z) * ss(-0.062, -0.08, y) * ss(0.02, 0.045, z), len: () => 1, w: 0.0024, seg: 6, rise: 0.8, way: down, to: (a, y, z, r) => { const k = r(); return [a * (0.5 + 0.35 * r()), -0.162 - 0.075 * k * (1 - a * 9) + (y + 0.09) * 0.4, 0.072 + 0.018 * r() - (0.075 - z) * 0.25]; } }],
  [{ n: 1700, zone: (a, y, z) => fullZone(a, y, z) * ss(0.032, 0.041, a + max(0, z - 0.07)), len: (_, y) => mix(0.007, 0.0145, ss(0, -0.05, y)), w: 0.0011, seg: 2, rise: 0.55, way: (a, y) => [0.1, -1, a > 0.06 && y > -0.04 ? -0.15 : 0.1], fall: 0.3 }],
  [{ n: 2300, zone: (a, y, z) => sides(a, y, z, 0.003) * ss(0.0, 0.004, line(z, [0.006, 0.022, 0.04, 0.058, 0.075, 0.095], [0.012, -0.034, -0.066, -0.083, -0.0925, -0.098]) + (a < 0.02 ? 0.006 : 0) - y), len: () => 0.0042, w: 0.0009, seg: 1, rise: 0.4, way: down }],
  [FULL(0.0095, 0.013, 1900), { n: 300, zone: (a, y, z) => chinZone(a, y, z, 0.034) * ss(-0.078, -0.09, y), len: () => 1, w: 0.0016, seg: 5, rise: 0.7, way: down, to: (a, _y, _z, r) => [a * 0.1, -0.13 - r() * 0.008, 0.077 + (r() - 0.5) * 0.01] }],
  [{ n: 3000, zone: (a, y, z) => max(fullZone(a, y, z), stacheZone(a, y, z, 0.031, 0.0125) * 0.9) * 0.85, len: () => 0.0013, w: 0.00075, seg: 1, rise: 0.75, way: down }],
  [{ n: 760, zone: (a, y, z) => chinZone(a, y, z, 0.02), len: (_, y) => mix(0.007, 0.017, ss(-0.075, -0.1, y)), w: 0.001, seg: 2, rise: 0.36, way: down, fall: 0.4 }, { n: 420, zone: (a, y, z) => chinZone(a, y, z, 0.019) * ss(-0.08, -0.088, y), len: () => 1, w: 0.0013, seg: 5, rise: 0.5, way: down, to: (a, y, _z, r) => [a * 0.05, -0.138 - r() * 0.034 + (y + 0.1) * 0.15, 0.089 + r() * 0.003] }],
  [{ n: 1150, zone: (a, y, z) => max(ss(0.0042, 0.0026, a) * ss(-0.0725, -0.074, y) * ss(-0.1, -0.094, y), ss(0.0078, 0.0048, abs(y + 0.1035 - 5.5 * a * a)) * ss(0.043, 0.038, a)) * ss(0.03, 0.045, z), len: () => 0.0068, w: 0.001, seg: 2, rise: 0.35, way: down, fall: 0.3 }],
  [FULL(0.0075, 0.013, 2200), { n: 520, zone: (a, y, z) => fullZone(a, y, z) * ss(-0.076, -0.088, y) * ss(0.032, 0.05, z), len: () => 1, w: 0.0016, seg: 5, rise: 0.6, way: down, to: (a, y, z, r) => [a * 0.14, -0.134 - r() * 0.036 * (1 - a * 8) + (y + 0.1) * 0.2, 0.084 + r() * 0.006 - (0.075 - z) * 0.08] }],
  [{ ...FULL(0.015, 0.024, 2300, 0.7), w: 0.0015, seg: 3 }, { n: 620, zone: (a, y, z) => fullZone(a, y, z) * ss(-0.07, -0.085, y) * ss(0.01, 0.035, z), len: () => 1, w: 0.0022, seg: 5, rise: 0.8, way: down, to: (a, y, z, r) => [a * (0.92 + 0.12 * r()), -0.137 - 0.026 * r() * (1 - (a / 0.07) ** 2) + (y + 0.09) * 0.35, 0.086 - (0.075 - z) * 0.55 + r() * 0.008] }],
  [{ n: 420, zone: (a, y, z) => ss(0.0062, 0.0044, a) * ss(-0.0725, -0.074, y) * ss(-0.108, -0.102, y) * ss(0.045, 0.055, z), len: () => 0.0078, w: 0.001, seg: 2, rise: 0.36, way: down, fall: 0.3 }],
  [FULL(0.0095, 0.014, 2000), { n: 520, zone: (a, y, z) => fullZone(a, y, z) * ss(-0.074, -0.086, y) * ss(0.03, 0.048, z), len: () => 1, w: 0.0018, seg: 6, rise: 0.7, way: down, to: (a, y, z, r) => [0.0215 + a * 0.12, -0.152 - r() * 0.032 + (y + 0.1) * 0.2, 0.084 + r() * 0.006 - (0.075 - z) * 0.1] }],
  [{ n: 4300, zone: (a, y, z) => max(fullZone(a, y, z), stacheZone(a, y, z, 0.031, 0.0125)), len: () => 0.0029, w: 0.00085, seg: 1, rise: 0.55, way: down }],
];
const S = (o: Partial<Coat> & { len: Coat['len'] }): Coat => ({ n: 620, zone: (a, y, z) => stacheZone(a, y, z), w: 0.00095, seg: 2, rise: 0.33, way: out, still: true, fall: 0.25, mess: 0.8, ...o });
/** The lines below were drawn over a lip that was lower. */
const UP = (a: number) => 0.0028 * ss(0.046, 0.03, a);
const CURL: V3[] = [[0.003, -0.0505, 0.0955], [0.014, -0.0535, 0.0955], [0.026, -0.0585, 0.0925], [0.037, -0.0605, 0.0868], [0.0455, -0.0568, 0.0825], [0.0485, -0.0505, 0.0808], [0.0462, -0.0455, 0.0815], [0.0425, -0.046, 0.0825]];
const WAX: V3[] = [[0.003, -0.0515, 0.095], [0.016, -0.0545, 0.0945], [0.029, -0.0572, 0.0905], [0.04, -0.054, 0.085], [0.048, -0.045, 0.0815], [0.0525, -0.0335, 0.081]];
const HANG: V3[] = [[0.004, -0.0525, 0.0957], [0.017, -0.0555, 0.0945], [0.0295, -0.0625, 0.0895], [0.0345, -0.08, 0.0855], [0.0355, -0.108, 0.082], [0.034, -0.146, 0.08]];
const SIDE: V3[] = [[0.003, -0.0522, 0.0957], [0.016, -0.0545, 0.0947], [0.0295, -0.0568, 0.0903], [0.0425, -0.0578, 0.0845], [0.056, -0.0572, 0.0785]];
const HIGH: V3[] = [[0.003, -0.0522, 0.0957], [0.014, -0.0548, 0.095], [0.0265, -0.0565, 0.092], [0.0365, -0.0525, 0.0885], [0.0415, -0.037, 0.0875], [0.0425, -0.012, 0.089]];
const STACHE: Coat[][] = [
  [],
  [S({ n: 720, zone: (a, y, z) => stacheZone(a, y, z, 0.0268), len: (a) => 0.0058 + a * 0.04, mess: 0.55 })],
  [S({ len: (a) => 0.007 + a * 0.12, n: 420 }), S({ n: 330, len: () => 0.62, along: CURL, seg: 7, w: 0.0011, rise: 0.4 })],
  [S({ n: 520, zone: (a, y, z) => stacheZone(a, y, z, 0.0265, 0.0036) * (1 - exp(-((a / 0.003) ** 2))), len: () => 0.0034, w: 0.0008, seg: 1, rise: 0.25 })],
  [S({ n: 950, zone: (a, y, z) => stacheZone(a, y, z, 0.0305, 0.0132), len: (a, y) => 0.008 + max(0, y + 0.056) * 0.35 + a * 0.05, way: (a) => [0.1 + a * 14, -1, 0.15], rise: 0.4, w: 0.0011 })],
  [S({ len: (a) => 0.006 + a * 0.05, n: 620, mess: 0.6 }), S({ n: 620, zone: (a, y, z) => ss(0.0068, 0.0045, abs(a - 0.0335)) * ss(-0.0525, -0.056, y) * ss(-0.116, -0.108, y) * ss(0.045, 0.055, z), len: () => 0.0075, way: () => [0, -1, 0.05], still: false })],
  [S({ n: 1050, over: 0.0042, zone: (a, y, z) => stacheZone(a, y, z, 0.032, 0.0135), len: (a, y) => 0.0092 + max(0, y + 0.056) * 0.4 + a * 0.15, way: (a) => [0.12 + a * 19, -1, 0.3], rise: 0.5, w: 0.0012, seg: 3, fall: 0.5 })],
  [S({ n: 260, zone: (a, y, z) => stacheZone(a, y, z, 0.027, 0.008), len: () => 0.006 }), S({ n: 250, zone: (a, y, z) => stacheZone(a, y, z, 0.027, 0.008), len: () => 0.7, along: WAX, seg: 6, w: 0.001, rise: 0.3 })],
  [S({ n: 1100, over: 0.0014, zone: (a, y, z) => stacheZone(a, y, z, 0.035, 0.0128), len: (_, y) => 0.0082 + max(0, y + 0.056) * 0.38, way: (a) => [0.2 + a * 11, -1, 0.12], rise: 0.4, w: 0.0011 })],
  [S({ n: 820, zone: (a, y, z) => ss(-0.0004, 0.0012, y - lipTop(a)) * ss(0.0008, -0.0012, y - lipTop(a) - 0.0118 * max(0, 1 - a / 0.0305)) * ss(-0.0405, -0.0425, y) * ss(0.0305, 0.026, a) * ss(0.05, 0.06, z), len: (_, y) => 0.0058 + max(0, y + 0.056) * 0.3, way: (a) => [0.3 + a * 20, -1, 0.1] })],
  [S({ n: 420, zone: (a, y, z) => stacheZone(a, y, z, 0.029, 0.0075), len: () => 0.007 }), S({ n: 330, zone: (a, y, z) => stacheZone(a, y, z, 0.029, 0.0075), len: () => 0.95, along: HANG, seg: 8, w: 0.0012, rise: 0.3 })],
  [S({ n: 330, zone: (a, y, z) => stacheZone(a, y, z, 0.027, 0.0065) * ss(0.001, 0.003, a), len: () => 0.0055, way: () => [1, -0.35, 0.1] }), S({ n: 280, zone: (a, y, z) => stacheZone(a, y, z, 0.027, 0.0065) * ss(0.001, 0.003, a), len: () => 0.75, along: SIDE, seg: 6, w: 0.001, rise: 0.3 })],
  [S({ n: 620, zone: (a, y, z) => stacheZone(a, y, z, 0.029, 0.0062) * ss(0.0036, 0.0056, a), len: () => 0.0052, way: () => [0.9, -0.75, 0.1], w: 0.0009, rise: 0.28 })],
  [S({ n: 1000, zone: (a, y, z) => stacheZone(a, y, z, 0.031, 0.0125), len: () => 0.0024, w: 0.00085, seg: 1, rise: 0.5, way: down })],
  [S({ n: 220, zone: (a, y, z) => stacheZone(a, y, z, 0.026, 0.005), len: () => 0.0045 }), S({ n: 210, zone: (a, y, z) => stacheZone(a, y, z, 0.026, 0.005), len: () => 0.85, along: HIGH, seg: 8, w: 0.0009, rise: 0.3 })],
];
/** How much the skin under the hair is darkened by the roots. */
export function shade(beard: number, stache: number, x: number, y: number, z: number) {
  const a = abs(x); let k = 0; for (const c of [...(BEARD[beard] ?? []), ...(STACHE[stache] ?? [])]) if (!c.to && !c.along) k = max(k, c.zone(a, y, z) * (beard === 9 && c === BEARD[9]![0] ? 0.3 : (beard === 16 && c === BEARD[16]![0]) || (stache === 13 && c === STACHE[13]![0]) ? 0.48 : c.len(a, y, z) < 0.0055 ? 0.74 : 0.84)); return k;
}
const curve = (p: V3[], s: number): V3 => { const f = cl(s) * (p.length - 1), i = min(p.length - 2, Math.floor(f)), k = f - i, a = p[i]!, b = p[i + 1]!, q = p[max(0, i - 1)]!, c = p[min(p.length - 1, i + 2)]!; return [0, 1, 2].map((j) => { const m0 = (b[j]! - q[j]!) / 2, m1 = (c[j]! - a[j]!) / 2, k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * a[j]! + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * b[j]! + (k3 - k2) * m1; }) as V3; };
const unit = (v: V3): V3 => { const l = hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Grows the hair on a head. `far` makes fewer and wider hairs. */
export function grow(h: Skin, beard: number, stache: number, far: boolean): Grown {
  const P: number[] = [], N: number[] = [], T: number[] = [], L: number[] = [], I: number[] = []; let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tri: number[] = [], area: number[] = []; let all = 0;
  for (let i = 0; i < h.t; i++) { const [a, b, c] = [h.idx[i * 3]!, h.idx[i * 3 + 1]!, h.idx[i * 3 + 2]!]; if (!h.ok(a)) continue; const g = (k: number, j: number) => h.pos[k * 3 + j]!, y = (g(a, 1) + g(b, 1) + g(c, 1)) / 3, z = (g(a, 2) + g(b, 2) + g(c, 2)) / 3; if (y > 0.02 || y < -0.135 || z < 0) continue;
    const u = [g(b, 0) - g(a, 0), g(b, 1) - g(a, 1), g(b, 2) - g(a, 2)], v = [g(c, 0) - g(a, 0), g(c, 1) - g(a, 1), g(c, 2) - g(a, 2)]; tri.push(a, b, c); all += hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; area.push(all); }
  const at = (q: number): [V3, V3] => { let lo = 0, hi = area.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (area[m]! < q) lo = m + 1; else hi = m; } let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, [a, b, c] = [tri[lo * 3]!, tri[lo * 3 + 1]!, tri[lo * 3 + 2]!], f = (A: ArrayLike<number>, j: number) => A[a * 3 + j]! * w + A[b * 3 + j]! * u + A[c * 3 + j]! * v; return [[f(h.pos, 0), f(h.pos, 1), f(h.pos, 2)], unit([f(h.nor, 0), f(h.nor, 1), f(h.nor, 2)])]; };
  for (const c of [...(BEARD[beard] ?? []), ...(STACHE[stache] ?? [])]) {
    // how much of the skin this coat covers, so that the number of hairs comes out as asked
    let cover = 0; for (let i = 0; i < 1500; i++) { const [p] = at(((i + 0.5) / 1500) * all); cover += c.zone(abs(p[0]), p[1], p[2]) / 1500; } if (cover < 1e-4) continue;
    const want = c.n * (far ? 0.2 : 1), tries = Math.ceil(want / cover), seg = far ? max(1, Math.ceil(c.seg / 2)) : c.seg, wide = far ? 2.1 : 1;
    for (let i = 0; i < tries; i++) {
      const [p, n] = at(((i + r()) / tries) * all), a = abs(p[0]), sd = sign(p[0]) || 1; if (r() >= c.zone(a, p[1], p[2])) continue;
      const mess = (c.mess ?? 1) * 0.42, j = (): number => (r() + r() - 1) * mess, f = c.way(a, p[1], p[2]), g: V3 = [sd * f[0] + j(), f[1] + j(), f[2] + j()], dn = g[0] * n[0] + g[1] * n[1] + g[2] * n[2];
      const d = unit([g[0] - n[0] * dn * 0.85, g[1] - n[1] * dn * 0.85, g[2] - n[2] * dn * 0.85]), rise = c.rise * (0.7 + 0.6 * r()), full = c.len(a, p[1], p[2]) * (0.65 + 0.6 * r()), len = c.still && !c.along && !c.to ? min(full, max(0.0024, (p[1] - lipTop(a) + 0.0022 + (c.over ?? 0)) / max(0.3, -d[1]))) : full, tone = 0.72 + 0.5 * r(), pts: V3[] = [];
      const e0 = c.to?.(a, p[1], p[2], r), end: V3 | null = e0 ? [sd * e0[0] + (r() - 0.5) * 0.005, e0[1], e0[2]] : null, off: V3 = [(r() - 0.5), (r() - 0.5), r() * 0.8], wave = (r() - 0.5) * 0.007, ph = r() * 6, s0 = c.along ? cl((a - 0.002) / 0.052) * 0.85 : 0;
      for (let k = 0; k <= seg; k++) {
        const t = k / seg;
        if (end) { const b: V3 = [p[0] + n[0] * 0.02 + d[0] * 0.018, p[1] + n[1] * 0.014 - 0.02, p[2] + n[2] * 0.02 + 0.004], u = 1 - t, w = wave * sin(t * 7 + ph) * t; pts.push([u * u * p[0] + 2 * u * t * b[0] + t * t * end[0] + w, u * u * p[1] + 2 * u * t * b[1] + t * t * end[1], u * u * p[2] + 2 * u * t * b[2] + t * t * end[2] + w * 0.5]); }
        else if (c.along) { const q = curve(c.along, s0 + t * len * (1.05 - s0 * 0.3)), k2 = ss(0, 0.45, t), rad = 0.0042 * (1 - 0.8 * cl(s0 + t * len)); pts.push([mix(p[0] + n[0] * 0.0012, sd * (q[0] + off[0] * rad), k2), mix(p[1], q[1] + off[1] * rad + UP(q[0]), k2), mix(p[2] + n[2] * 0.0012, q[2] + off[2] * rad + 0.0032 * ss(0.016, 0.004, q[0]), k2)]); }
        else { const l = len * t, up = rise * l * (1 - 0.35 * t), fl = (c.fall ?? 0) * l * t; pts.push([p[0] + d[0] * l * (1 - rise * 0.3) + n[0] * up, p[1] + d[1] * l * (1 - rise * 0.3) + n[1] * up - fl, p[2] + d[2] * l * (1 - rise * 0.3) + n[2] * up]); }
      }
      // a ribbon that lies facing outwards and ends in a point
      const lean: V3 = [n[0] + j() * 0.9, n[1] + j() * 0.9 - 0.1, n[2] + j() * 0.9], o = P.length / 3;
      for (let k = 0; k <= seg; k++) {
        const q = pts[k]!, A = pts[max(0, k - 1)]!, B = pts[min(seg, k + 1)]!, dir = unit([B[0] - A[0], B[1] - A[1], B[2] - A[2]]), sx = unit([dir[1] * n[2] - dir[2] * n[1], dir[2] * n[0] - dir[0] * n[2], dir[0] * n[1] - dir[1] * n[0]]), t = k / seg, w = (c.w / 2) * wide * (0.8 + 0.4 * tone - 0.4) * (1 - t ** 1.6 * 0.95);
        const al = lean[0] * dir[0] + lean[1] * dir[1] + lean[2] * dir[2], m = unit([lean[0] - dir[0] * al * 0.7, lean[1] - dir[1] * al * 0.7, lean[2] - dir[2] * al * 0.7]), tn = tone * mix(0.62, 1.12, cl(t * 1.4 + (end ? 0.15 : 0)));
        for (const e of k === seg ? [0] : [-1, 1]) { P.push(q[0] + sx[0] * w * e, q[1] + sx[1] * w * e, q[2] + sx[2] * w * e); N.push(m[0], m[1], m[2]); T.push(min(255, tn * 170), 0, c.still ? 255 : 0); L.push(p[1]); }
        if (k) { const b = o + (k - 1) * 2; if (k === seg) I.push(b, b + 1, b + 2); else I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
    }
  }
  void cos; void PI; const nor = new Int8Array(N.length); N.forEach((v, i) => (nor[i] = Math.round(v * 127)));
  return { v: P.length / 3, t: I.length / 3, pos: new Float32Array(P), nor, tone: new Uint8Array(T), low: new Float32Array(L), idx: I };
}
