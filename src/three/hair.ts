/** The hair of the head: strips of fine hairs that are combed over a dark under-layer. Each strip starts on that layer, walks over it the way the style is combed, and ends in loose tips. Measured in metres from the middle of the head. */
type V3 = [number, number, number];
export interface Shell { pos: ArrayLike<number>; nor: ArrayLike<number>; idx: ArrayLike<number>; v: number; t: number }
/** `src` is the vertex each new vertex moves with: of the under-layer, or, from `skin` on, of the head. */
export interface Locks { v: number; t: number; pos: Float32Array; nor: Int8Array; tone: Uint8Array; card: Uint8Array; dir: Int8Array; src: Uint16Array; skin: number; idx: number[] }
const { abs, min, max, sin, cos, hypot, sign, PI, floor, ceil, exp } = Math, cl = (v: number) => min(1, max(0, v)), ss = (a: number, b: number, v: number) => { const k = cl((v - a) / (b - a)); return k * k * (3 - 2 * k); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: V3): V3 => { const l = hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], blend = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)], to = (p: V3, x: number, y: number, z: number): V3 => unit([x - p[0], y - p[1], z - p[2]]);
const line = (x: number, X: number[], Y: number[]) => { if (x <= X[0]!) return Y[0]!; for (let i = 1; i < X.length; i++) if (x <= X[i]!) return mix(Y[i - 1]!, Y[i]!, (x - X[i - 1]!) / (X[i]! - X[i - 1]!)); return Y[Y.length - 1]!; };
const LZ = [-0.12, -0.06, -0.02, 0.02, 0.045, 0.068, 0.1], SHORT = [-0.075, -0.06, -0.03, 0, 0.03, 0.057, 0.062], LONG = [-0.09, -0.085, -0.05, -0.01, 0.03, 0.06, 0.064], isShort = (s: number, woman: boolean) => [1, 2, 9, 10, 13, 15, 16].includes(s) || (!woman && [3, 8, 12].includes(s));
/** How far a point is above the edge of the hair. */
export const above = (s: number, woman: boolean, x: number, y: number, z: number) => y - line(z - 0.25 * max(0, abs(x) - 0.045), LZ, isShort(s, woman) || ([5, 6, 11].includes(s) && z < -0.02) ? SHORT : LONG);

interface Coat { /** how many strips */ n: number; /** where, 0 to 1 */ at?: (p: V3, n: V3) => number; /** which way it is combed */ way: (p: V3, n: V3) => V3; len: (p: V3) => number; /** width of a strip and how many hairs are drawn on it */ w: number; h: number; seg: number; /** how far off the layer it gets */ rise: number; mess?: number; /** a ringlet: its radius and turns */ coil?: [number, number]; /** how fast loose ends fall */ drop?: number; skin?: boolean; tone?: number }
const crown = (p: V3): V3 => unit([p[0] - 0.008, (p[1] - 0.135) * 0.8, p[2] + 0.05]);
/** Combed from a parting at x0: over the top to the sides, then down. */
const parted = (x0: number, back = 0.1): Coat['way'] => (p) => { const s = p[0] < x0 ? -1 : 1, k = ss(0.108, 0.05, p[1]); return unit(blend([s, -0.1, -back], [s * 0.12, -1, -back], k)); };
const nearBall = (x: number, y: number, z: number, r: number) => (p: V3) => hypot(p[0] - x, p[1] - y, p[2] - z) < r;
const bun5 = nearBall(0, 0.072, -0.128, 0.046), bun10 = (p: V3) => p[1] > 0.1275 && hypot(p[0], p[2] + 0.045) < 0.04, tail = (p: V3) => p[2] < -0.112 && abs(p[0]) < 0.034 && !(p[1] > 0.075) || (p[1] < -0.09 && p[2] < -0.1), crest = (p: V3) => p[0] ** 2 < 0.028 ** 2 && hypot(p[1] - 0.03, p[2] + 0.012) > 0.106 && (p[1] > 0.02 || p[2] < -0.05), top10 = (p: V3) => p[1] > 0.043 && abs(p[0]) < 0.056, plait = (p: V3) => p[1] < -0.022 && abs(p[0]) > 0.052 && p[2] > -0.052;
const stubble: Coat = { n: 5200, way: crown, len: () => 0.0042, w: 0.001, h: 1, seg: 1, rise: 0.5, mess: 0.5 };
const loose = (o: Coat): Coat => ({ ...o, n: Math.round(o.n * 0.3), w: 0.0016, h: 2, rise: o.rise * 2.2, mess: (o.mess ?? 0.2) * 2.2, tone: 1.12 });
const both = (o: Coat): Coat[] => [o, loose(o)];
const straight = both({ n: 1000, way: parted(0), len: (p) => (p[1] > 0.02 ? 0.12 : 0.085), w: 0.0085, h: 8, seg: 6, rise: 0.045, mess: 0.12, drop: 0.5 });
const STYLE: Coat[][] = [
  [],
  both({ n: 2600, way: crown, len: (p) => mix(0.012, 0.027, ss(0.03, 0.09, p[1])), w: 0.0034, h: 4, seg: 3, rise: 0.26, mess: 0.34 }),
  both({ n: 1150, way: (p) => (p[0] > 0.036 || p[1] < 0.045 ? unit([p[0] > 0 ? 0.25 : -0.25, -1, -0.45]) : unit([-1, 0.1 + p[2] * 2, -0.25 - p[2] * 3])), len: (p) => (p[1] < 0.045 ? 0.02 : 0.05), w: 0.0072, h: 7, seg: 4, rise: 0.16, mess: 0.2 }),
  [{ n: 1350, way: (p, n) => unit([n[0], n[1] * 0.8 - 0.5, n[2]]), len: () => 0.026, w: 0.0062, h: 5, seg: 9, rise: 1, mess: 0.8, coil: [0.0062, 1.25] }],
  straight,
  [...both({ n: 850, at: (p) => (bun5(p) ? 0 : 1), way: (p) => to(p, 0, 0.066, -0.108), len: () => 0.075, w: 0.0075, h: 8, seg: 5, rise: 0.03, mess: 0.08 }), { n: 260, at: (p) => (bun5(p) ? 1 : 0), way: (p) => { const c: V3 = [p[0], p[1] - 0.072, p[2] + 0.128]; return unit(add(cross([0.25, 0.1, -1], c), c, -0.25)); }, len: () => 0.06, w: 0.008, h: 8, seg: 6, rise: 0.05, mess: 0.18 }],
  [...both({ n: 850, at: (p) => (tail(p) ? 0 : 1), way: (p) => to(p, 0, 0.05, -0.115), len: () => 0.075, w: 0.0075, h: 8, seg: 5, rise: 0.03, mess: 0.08 }), ...both({ n: 420, at: (p) => (tail(p) ? 1 : 0), way: (p) => [p[0] * 4, -1, p[1] > 0.03 ? -0.8 : 0.1], len: () => 0.1, w: 0.0075, h: 8, seg: 6, rise: 0.06, mess: 0.14, drop: 0.4 })],
  [...both({ n: 950, at: (p) => (p[2] > 0.05 && abs(p[0]) < 0.062 && p[1] > 0.035 ? 0.1 : 1), way: parted(0, 0.02), len: (p) => (p[1] > 0.04 ? 0.09 : 0.055), w: 0.0085, h: 8, seg: 5, rise: 0.04, mess: 0.08, drop: 0.6 }), { n: 330, at: (p) => (p[2] > 0.0 && abs(p[0]) < 0.066 && p[1] > 0.035 ? 1 : 0), way: (p) => unit([p[0] * 5, p[2] > 0.05 ? -1 : -0.2, 0.9]), len: () => 0.05, w: 0.0075, h: 8, seg: 4, rise: 0.06, mess: 0.1, drop: 0.6 }],
  [{ n: 2100, way: (_p, n) => n, len: () => 0.0145, w: 0.005, h: 5, seg: 6, rise: 1, mess: 1, coil: [0.0042, 1.4] }],
  [{ ...stubble, at: (p) => (crest(p) ? 0 : 1) }, { n: 780, at: (p) => (crest(p) ? 1 : 0), way: (p) => unit([p[0] * 3, p[1] - 0.03, p[2] + 0.012]), len: (p) => (p[1] < 0.05 ? 0.03 : 0.05), w: 0.007, h: 7, seg: 4, rise: 0.12, mess: 0.16, drop: 0 }],
  [{ ...stubble, at: (p) => (top10(p) || bun10(p) ? 0 : 1) }, ...both({ n: 430, at: (p) => (top10(p) && !bun10(p) ? 1 : 0), way: (p) => to(p, 0, 0.13, -0.045), len: () => 0.06, w: 0.0075, h: 8, seg: 4, rise: 0.03, mess: 0.08 }), { n: 190, at: (p) => (bun10(p) ? 1 : 0), way: (p) => { const c: V3 = [p[0], 0, p[2] + 0.045]; return unit(add(add(cross([0.1, 1, 0.1], c), c, -0.2), [0, 1, 0], p[1] < 0.15 ? 0.006 : -0.004)); }, len: () => 0.05, w: 0.0075, h: 8, seg: 6, rise: 0.06, mess: 0.2 }],
  [...both({ n: 900, at: (p) => (plait(p) ? 0 : 1), way: (p) => { const s = sign(p[0]) || 1; return p[1] > 0.1 ? unit(blend([s, 0, -0.1], to(p, s * 0.074, -0.03, -0.03), 0.4)) : to(p, s * 0.074, -0.03, -0.03); }, len: () => 0.07, w: 0.0075, h: 8, seg: 5, rise: 0.025, mess: 0.07 }), { n: 1000, at: (p) => (plait(p) ? 1 : 0), way: (p) => { const i = floor((-0.03 - p[1]) / 0.0165 + 0.5), s = sign(p[0]); return unit([(i % 2 ? -0.75 : 0.75) * s, -1, 0.25]); }, len: () => 0.02, w: 0.0042, h: 4, seg: 3, rise: 0.05, mess: 0.14, drop: 0.2 }],
  [{ n: 2600, way: (p, n) => (p[1] > 0.095 ? unit([sign(p[0]), -0.2, 0.1]) : unit(add([0, -1, 0], cross([0, -1, 0], n), 0.55))), len: () => 0.022, w: 0.0036, h: 3, seg: 3, rise: 0.12, mess: 0.4, drop: 0.2 }],
  [{ n: 1700, way: (p) => unit(blend(crown(p), unit([p[0] / 0.082, p[1] / 0.096 + 0.45, (p[2] + 0.02) / 0.1 + 0.12]), hypot(p[0] / 0.092, p[1] / 0.107, (p[2] + 0.014) / 0.111) > 1.06 || p[1] > 0.075 ? 1 : 0)), len: (p) => (p[1] > 0.07 ? 0.036 : 0.012), w: 0.0055, h: 6, seg: 3, rise: 0.05, mess: 0.18, drop: 0 }],
  both({ n: 1050, way: (p) => { const q = parted(0.018)(p, p), k = ss(0.06, 0, p[1]); return unit([q[0] + 0.42 * cos(p[1] * 62) * k * sign(p[0]), q[1], q[2] + 0.3 * cos(p[1] * 62 + 1.6) * k]); }, len: (p) => (p[1] > 0.02 ? 0.12 : 0.09), w: 0.009, h: 8, seg: 7, rise: 0.05, mess: 0.13, drop: 0.5 }),
  both({ n: 800, way: (p) => unit([p[0] * 2, -1, -0.5]), len: () => 0.017, w: 0.006, h: 6, seg: 2, rise: 0.16, mess: 0.3 }),
  both({ n: 1000, way: (p) => to(p, p[0] * 0.55, -0.09, -0.115), len: (p) => (p[1] > 0.05 ? 0.07 : 0.045), w: 0.0072, h: 8, seg: 5, rise: 0.05, mess: 0.09 }),
];
/** Fine single hairs on the skin along the edge, so that the hair thins out instead of ending in a line. */
const EDGE = (style: number, woman: boolean): Coat[] => { const m = STYLE[style]![style === 10 ? 1 : 0]!, bald = style === 15, up = [3, 8].includes(style); return [{ n: bald ? 900 : 1900, skin: true, at: (p) => { const h = above(style, woman, p[0], p[1], p[2]), side = !woman && !bald ? ss(0.006, 0.012, p[2]) * ss(0.027, 0.02, p[2]) * ss(-0.014, -0.006, p[1]) * ss(0.03, 0.015, p[1]) * 0.55 : 0; return bald ? 0 : max(ss(-0.0045, 0.003, h) * ss(0.013, 0.007, h), side); }, way: up ? (_p, n) => [n[0] * 0.4, n[1] + 0.2, n[2] * 0.4] : (p, n) => (p[1] < 0.012 && p[2] > 0 ? [0, -1, -0.1] : m.way(p, n)), len: (p) => (p[1] < 0.02 && p[2] > 0 ? 0.0045 : style === 9 ? 0.0036 : p[2] < -0.03 ? 0.0065 : [1, 2].includes(style) ? 0.012 : 0.008), w: 0.0009, h: 1, seg: 2, rise: 0.22, mess: 0.3 }]; };
/** Where a style is shaved close, so that the skin shows through. */
export const shaved = (style: number, x: number, y: number, z: number) => style === 9 ? !crest([x * 0.8, y, z]) : style === 10 ? !top10([x, y, z]) && !bun10([x, y, z]) : false;
/** How dark the roots make the skin at a point. */
export const scalp = (style: number, woman: boolean, x: number, y: number, z: number) => (style && style !== 15 ? ss(-0.004, 0.008, above(style, woman, x, y, z)) * (abs(x) > 0.083 ? 0 : 1) : 0);

/** Finds the triangle across each edge, by place, because a mesh may hold a corner twice. */
function neighbours(h: Shell) {
  const id = new Map<number, number>(), w = new Int32Array(h.v), z = (v: number) => Math.round((v + 0.4) * 1e5); for (let i = 0; i < h.v; i++) { const k = (z(h.pos[i * 3]!) * 131072 + z(h.pos[i * 3 + 1]!)) * 131072 + z(h.pos[i * 3 + 2]!); let j = id.get(k); if (j === undefined) id.set(k, (j = i)); w[i] = j; }
  const e = new Map<number, number>(), nb = new Int32Array(h.t * 3).fill(-1); for (let t = 0; t < h.t; t++) for (let k = 0; k < 3; k++) { const a = w[h.idx[t * 3 + k]!]!, b = w[h.idx[t * 3 + ((k + 1) % 3)]!]!; e.set(a * 65536 + b, t * 3 + k); }
  for (let t = 0; t < h.t; t++) for (let k = 0; k < 3; k++) { const a = w[h.idx[t * 3 + k]!]!, b = w[h.idx[t * 3 + ((k + 1) % 3)]!]!, o = e.get(b * 65536 + a); if (o !== undefined) nb[t * 3 + k] = floor(o / 3); } return nb;
}
export function comb(cap: Shell, skin: Shell & { ok: (i: number) => boolean }, style: number, woman: boolean, detail: 0 | 1 | 2, hat: boolean): Locks { // 0 all of it, 1 far away, 2 about half, for the others at a table
  const far = detail === 1, mid = detail === 2;
  const P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], D: number[] = [], S: number[] = [], I: number[] = []; let s = 11, mark = -1; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), rr = () => r() + r() - 1;
  const coats = [...STYLE[style]!, ...(far ? [] : EDGE(style, woman))];
  for (const own of [false, true]) {
    const set = coats.filter((c) => !!c.skin === own); if (own) mark = P.length / 3; if (!set.length) continue; const h: Shell = own ? skin : cap, g = (i: number): V3 => [h.pos[i * 3]!, h.pos[i * 3 + 1]!, h.pos[i * 3 + 2]!], gn = (i: number): V3 => [h.nor[i * 3]! / 127, h.nor[i * 3 + 1]! / 127, h.nor[i * 3 + 2]! / 127], nb = neighbours(h);
    const list: number[] = [], sum: number[] = []; let all = 0; for (let t = 0; t < h.t; t++) { const a = g(h.idx[t * 3]!), b = g(h.idx[t * 3 + 1]!), c = g(h.idx[t * 3 + 2]!); if (own && (!skin.ok(h.idx[t * 3]!) || a[1] < -0.1)) continue; const m = cross(add(b, a, -1), add(c, a, -1)), y = (a[1] + b[1] + c[1]) / 3; if (!own && a[2] ** 2 + a[0] ** 2 < 0.001 && y < 0.09) continue; all += hypot(...m) / 2; list.push(t); sum.push(all); }
    const pick = (q: number): [number, V3, V3] => { let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m]! < q) lo = m + 1; else hi = m; } let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const t = list[lo]!, [a, b, c] = [h.idx[t * 3]!, h.idx[t * 3 + 1]!, h.idx[t * 3 + 2]!], f = (A: V3, B: V3, Q: V3): V3 => [0, 1, 2].map((j) => A[j]! * (1 - u - v) + B[j]! * u + Q[j]! * v) as V3; return [t, f(g(a), g(b), g(c)), unit(f(gn(a), gn(b), gn(c)))]; };
    /** The normal at a point of a triangle. */
    const normal = (t: number, p: V3): V3 => { const [i, j, k] = [h.idx[t * 3]!, h.idx[t * 3 + 1]!, h.idx[t * 3 + 2]!], a = g(i), v0 = add(g(j), a, -1), v1 = add(g(k), a, -1), v2 = add(p, a, -1), d00 = dot(v0, v0), d01 = dot(v0, v1), d11 = dot(v1, v1), d20 = dot(v2, v0), d21 = dot(v2, v1), q = d00 * d11 - d01 * d01 || 1e-12, v = (d11 * d20 - d01 * d21) / q, w = (d00 * d21 - d01 * d20) / q; return unit(add(add(add([0, 0, 0], gn(i), 1 - v - w), gn(j), v), gn(k), w)); };
    for (const c of set) {
      let cover = 0; const at = c.at; if (at) { for (let i = 0; i < 700; i++) { const [, p, n] = pick(((i + 0.5) / 700) * all); cover += at(p, n) / 700; } } else cover = 1; if (cover < 1e-3) continue;
      const tries = ceil((c.n * (far ? 0.13 : mid ? 0.42 : 1)) / cover), seg = far ? max(1, min(3, ceil(c.seg / 2.4))) : mid ? ceil(c.seg * 0.62) : c.seg, wide = far ? 2.7 : mid ? 1.6 : 1;
      for (let q = 0; q < tries; q++) {
        let [t, p, n] = pick(((q + r()) / tries) * all); if (at && r() >= at(p, n)) continue; if (hat && p[1] > 0.03 + max(0, -p[2]) * 0.1) continue;
        const mess = c.mess ?? 0.2, len = c.len(p) * (0.7 + 0.55 * r()), jx = rr() * mess, jy = rr() * mess, jz = rr() * mess, layer = r(), rise = c.rise * (0.4 + 1.2 * layer), pts: V3[] = [p], nn: V3[] = [n], sv: number[] = [h.idx[t * 3]!]; let free = false, d: V3 = [0, -1, 0];
        // neighbouring strips lean the same way, which gathers them into locks
        const lean = sin(p[0] * 95 + p[1] * 40) * cos(p[1] * 80 - p[2] * 70) * mess * 0.8;
        if (c.coil) { const ax = unit(add(c.way(p, n), [jx, jy, jz])), e1 = unit(cross(ax, abs(ax[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0])), e2 = cross(ax, e1), [R, turns] = c.coil, ph = r() * 6.28, sg = r() < 0.5 ? 1 : -1; pts.length = nn.length = sv.length = 0; for (let k = 0; k <= seg; k++) { const u = k / seg, A = ph + sg * u * turns * 2 * PI, rad = R * (0.75 + 0.5 * layer) * (1 - 0.35 * u), out = add([0, 0, 0], e1, cos(A) * rad); pts.push(add(add(add(p, ax, u * len - 0.002), out), e2, sin(A) * rad)); nn.push(unit(add(add(add([0, 0, 0], e1, cos(A)), e2, sin(A)), n, 0.7))); sv.push(h.idx[t * 3]!); } d = ax; }
        else for (let k = 1; k <= seg; k++) {
          let left = len / seg; const want = c.way(p, n);
          for (let hop = 0; hop < 24 && left > 1e-5 && !free; hop++) {
            const w = hop ? c.way(p, n) : want, sd = cross(w, n), v = add([w[0] + jx, w[1] + jy, w[2] + jz], sd, lean), [ia, ib, ic] = [h.idx[t * 3]!, h.idx[t * 3 + 1]!, h.idx[t * 3 + 2]!], tri = [g(ia), g(ib), g(ic)] as const, fn = unit(cross(add(tri[1], tri[0], -1), add(tri[2], tri[0], -1))), dn = dot(v, fn), flat = add(v, fn, -dn), fl = hypot(...flat);
            if (fl < 0.32 * hypot(...v)) { free = true; d = unit(add(v, d, 0.5)); break; } d = unit(flat);
            let go = left, edge = -1; for (let e = 0; e < 3; e++) { const a = tri[e]!, b = tri[(e + 1) % 3]!, out = cross(add(b, a, -1), fn), sp = dot(d, out); if (sp <= 1e-9) continue; const x = max(0, dot(add(a, p, -1), out) / sp); if (x < go) { go = x; edge = e; } }
            p = add(p, d, go); left -= go; if (edge >= 0) { const o = nb[t * 3 + edge]!; if (o < 0 || (own && !skin.ok(h.idx[o * 3]!))) { free = true; break; } t = o; p = add(p, d, 1e-6); }
          }
          if (free) { d = unit(add(d, [0, -1, 0], (c.drop ?? 0.35) * 0.5)); p = add(p, d, left * 0.7); } else n = normal(t, p);
          pts.push(p); nn.push(n); sv.push(h.idx[t * 3]!);
        }
        if (pts.some((v) => v[2] > 0.04 && abs(v[0]) < 0.055 && v[1] < (style === 7 ? 0.026 : 0.036) && v[1] > -0.13)) continue; // nothing hangs over the eyes
        const o = P.length / 3, tone = (c.tone ?? 1) * (0.7 + 0.3 * layer) * (0.9 + 0.2 * r()), seed = floor(r() * 256), sink = own || c.h === 1 ? 0 : 0.0016, deep = far ? 0.003 : 0;
        for (let k = 0; k <= seg; k++) {
          const u = k / seg, A = pts[max(0, k - 1)]!, B = pts[min(seg, k + 1)]!, dir = unit(add(B, A, -1)), m = nn[k]!, up = c.coil ? 0 : -sink * (1 - ss(0, 0.3, u)) + rise * len * u * (1 - 0.35 * u) + layer * 0.0016 + deep * 0.5; let sx = c.coil ? unit(add(d, dir, -dot(d, dir))) : cross(dir, m); sx = unit(sx); if (c.coil && dot(cross(sx, dir), m) < 0) sx = [-sx[0], -sx[1], -sx[2]];
          const w = (c.w / 2) * wide * (c.coil ? 1 : 0.75 + 0.35 * sin(PI * min(1, u * 1.15))), b = add(pts[k]!, m, up), nl = unit(add(add(m, sx, rr() * 0.12), dir, 0.05));
          for (const e of [-1, 1]) { P.push(b[0] + sx[0] * w * e, b[1] + sx[1] * w * e, b[2] + sx[2] * w * e); N.push(nl[0] + sx[0] * e * 0.3, nl[1] + sx[1] * e * 0.3, nl[2] + sx[2] * e * 0.3); T.push(min(255, tone * 170), 0, 255, 0); C.push(e < 0 ? 0 : 255, u * 255, seed, c.h * 16 - (far ? 1 : 0)); D.push(dir[0], dir[1], dir[2], 0); S.push(sv[k]!); }
          if (k) { const x = o + (k - 1) * 2; I.push(x, x + 1, x + 2, x + 1, x + 3, x + 2); }
        }
      }
    }
  }
  void exp; const pack = (a: number[], unitise: boolean) => { const o = new Int8Array(a.length), w = unitise ? 3 : 4; for (let i = 0; i < a.length; i += w) { const l = hypot(a[i]!, a[i + 1]!, a[i + 2]!) || 1; for (let j = 0; j < 3; j++) o[i + j] = Math.round((a[i + j]! / l) * 127); } return o; };
  return { v: P.length / 3, t: I.length / 3, pos: new Float32Array(P), nor: pack(N, true), tone: new Uint8Array(T), card: new Uint8Array(C), dir: pack(D, false), src: new Uint16Array(S), skin: mark < 0 ? P.length / 3 : mark, idx: I };
}
