// The cloth around the hips. The model has only a few large triangles there, tied hard to the hips or to a leg, and a raised
// thigh tore them into spikes. Here they are cut smaller, and the cloth goes over from the hips to the leg along the groin.

const HIPS = 0, TH_L = 11, TH_R = 14;
type Arr = Float32Array | Int8Array | Uint8Array;
export interface Skin { pos: Float32Array; nor: Int8Array; reg: Float32Array; bi: Uint8Array; bw: Uint8Array; tone: Arr; ex: Arr; lid: Arr; smi: Arr; card: Arr; dir: Arr }
const ss = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** How much of a point in the resting body goes with the thigh on its side. */
export function withThigh(x: number, y: number, z: number, jacket = false): number {
  const a = Math.abs(x), front = 0.862 + 0.62 * Math.max(0, a - 0.01), back = 0.85 + 0.12 * a, k = ss(-0.05, 0.05, z), line = back + (front - back) * k, w = 1 - ss(-0.06 - 0.02 * (1 - k), 0.05 + 0.02 * (1 - k), y - line + (jacket ? 0.03 : 0));
  return w * (y > 0.835 ? ss(0, 0.03, a) : 1);
}
/** The same for a skirt, which bends in one line across the lap. */
export const withSkirt = (y: number, z: number) => { const k = ss(-0.05, 0.05, z); return 1 - ss(-0.09, 0.07, y - (0.85 + 0.05 * k)); };
export function hips(s: Skin, idx: Uint16Array | Uint32Array, solid: number, dress: boolean, fine = 0.034): Skin & { idx: Uint16Array | Uint32Array; solid: number } {
  const n = s.reg.length, P: number[] = [], own = (i: number) => { for (let k = 0; k < 4; k++) { const b = s.bi[i * 4 + k]!; if (s.bw[i * 4 + k]! > 2 && b !== HIPS && b !== 1 && b !== TH_L && b !== TH_R) return false; } return true; };
  const part = new Uint8Array(n); for (let i = 0; i < n; i++) { const y = s.pos[i * 3 + 1]!; if (y > (dress && s.reg[i] === 5 ? 0.4 : 0.6) && y < 1.04 && Math.abs(s.pos[i * 3]!) < 0.32 && own(i)) part[i] = 1; }
  const X = (i: number, j: number) => (i < n ? s.pos[i * 3 + j]! : P[(i - n) * 3 + j]!), from: [number, number][] = [], mid = new Map<number, number>(), far = (a: number, b: number) => (X(a, 0) - X(b, 0)) ** 2 + (X(a, 1) - X(b, 1)) ** 2 + (X(a, 2) - X(b, 2)) ** 2, F = fine * fine;
  const cut = (a: number, b: number) => { const k = Math.min(a, b) * 1048576 + Math.max(a, b); let m = mid.get(k); if (m === undefined) { m = n + from.length; from.push([a, b]); for (let j = 0; j < 3; j++) P.push((X(a, j) + X(b, j)) / 2); mid.set(k, m); } return m; };
  const out: number[] = [], todo: number[] = []; for (let t = 0; t < solid; t += 3) { const a = idx[t]!, b = idx[t + 1]!, c = idx[t + 2]!; if ((part[a] || part[b] || part[c]) && a !== b && b !== c && c !== a) todo.push(a, b, c); else out.push(a, b, c); }
  while (todo.length) { // the longest side is halved until every side is short; a shared side is halved for both of its triangles
    const c = todo.pop()!, b = todo.pop()!, a = todo.pop()!, ab = far(a, b), bc = far(b, c), ca = far(c, a), m = Math.max(ab, bc, ca); if (m <= F) { out.push(a, b, c); continue; }
    if (m === ab) { const q = cut(a, b); todo.push(a, q, c, q, b, c); } else if (m === bc) { const q = cut(b, c); todo.push(b, q, a, q, c, a); } else { const q = cut(c, a); todo.push(c, q, b, q, a, b); }
  }
  const N = n + from.length, grow = <T extends Arr>(a: T, k: number): T => { const o = new (a.constructor as new (n: number) => T)(N * k); o.set(a as never); for (let i = 0; i < from.length; i++) { const [p, q] = from[i]!; for (let j = 0; j < k; j++) o[(n + i) * k + j] = k === 1 ? o[p]! : (o[p * k + j]! + o[q * k + j]!) / 2; } return o; };
  const r: Skin = { pos: grow(s.pos, 3), nor: grow(s.nor, 4), reg: grow(s.reg, 1), bi: grow(s.bi, 4), bw: grow(s.bw, 4), tone: grow(s.tone, 4), ex: grow(s.ex, 4), lid: grow(s.lid, 4), smi: grow(s.smi, 4), card: grow(s.card, 4), dir: grow(s.dir, 4) };
  const mine = (i: number): boolean => (i < n ? !!part[i] : mine(from[i - n]![0]) && mine(from[i - n]![1]));
  for (let i = 0; i < N; i++) {
    if (i < n && !part[i]) continue; if (i >= n) { // a new point follows the bones of both ends of the side it halves
      const [p, q] = from[i - n]!, m = new Map<number, number>(); for (const e of [p, q]) for (let k = 0; k < 4; k++) if (r.bw[e * 4 + k]) m.set(r.bi[e * 4 + k]!, (m.get(r.bi[e * 4 + k]!) ?? 0) + r.bw[e * 4 + k]! / 2);
      const L = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = L.reduce((a, b) => a + b[1], 0) || 1; let left = 255; for (let k = 3; k >= 0; k--) { const e = L[k], v = e ? (k ? Math.round((e[1] / sum) * 255) : left) : 0; r.bi[i * 4 + k] = e ? e[0] : 0; r.bw[i * 4 + k] = v; left -= v; }
    }
    if (dress && r.reg[i] === 5) { // a skirt lies over both legs
      if (!mine(i)) continue; const x = r.pos[i * 3]!, y = r.pos[i * 3 + 1]!; if (y > 1) continue; const w = withSkirt(y, r.pos[i * 3 + 2]!), l = Math.round(255 * w * ss(-0.11, 0.11, x)), k = Math.round(255 * w) - l;
      r.bi[i * 4] = HIPS; r.bi[i * 4 + 1] = TH_L; r.bi[i * 4 + 2] = TH_R; r.bi[i * 4 + 3] = 0; r.bw[i * 4] = 255 - l - k; r.bw[i * 4 + 1] = l; r.bw[i * 4 + 2] = k; r.bw[i * 4 + 3] = 0; continue;
    }
    const x = r.pos[i * 3]!, y = r.pos[i * 3 + 1]!, w = Math.round(255 * withThigh(x, y, r.pos[i * 3 + 2]!, r.reg[i] === 5)); if (!w && y > 0.98) continue; // the waist stays as it is
    if (i >= n && !mine(i)) continue;
    r.bi[i * 4] = HIPS; r.bi[i * 4 + 1] = x > 0 ? TH_L : TH_R; r.bi[i * 4 + 2] = r.bi[i * 4 + 3] = 0; r.bw[i * 4] = 255 - w; r.bw[i * 4 + 1] = w; r.bw[i * 4 + 2] = r.bw[i * 4 + 3] = 0;
  }
  const rest = idx.length - solid, all = N > 65535 ? new Uint32Array(out.length + rest) : new Uint16Array(out.length + rest); all.set(out); all.set(idx.subarray(solid), out.length); return { ...r, idx: all, solid: out.length };
}
