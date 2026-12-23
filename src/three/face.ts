/** Kinds of faces. All are made from the same head by moving its points, so hair, beards, glasses and hats fit every one of them. Lengths are in the head's own space, where a head is about 0.2 high. */
interface Face { /** width of the jaw, of the cheeks and of the whole head */ jaw?: number; cheek?: number; wide?: number; /** hollow (−) or full (+) cheeks, and the bone above them */ full?: number; bone?: number; /** the chin: forward, down, broad */ chin?: [number, number, number]; /** eyes and forehead up, chin down */ long?: number; /** the nose: wide, forward, down, and the bump on its bridge */ nose?: [number, number, number, number]; /** size of the eyes and the lift of their outer corner */ eye?: number; slant?: number; /** brows: up, tilted to a frown (−) or softly down (+), thick */ brow?: [number, number, number]; lips?: number; ears?: number; /** a double chin, and a dimple in the middle of it */ soft?: number; dent?: number }
const FACES: Face[] = [
  {},
  { jaw: 0.1, cheek: 0.1, full: 0.0075, chin: [-0.002, 0.007, 0.1], nose: [-0.08, -0.003, -0.002, 0], eye: 0.05, long: -0.05, brow: [0.002, 0.05, 0], wide: 0.03 }, // round
  { jaw: 0.155, cheek: 0.03, chin: [0.004, -0.002, 0.5], nose: [0.12, 0.001, 0, 0.001], eye: -0.06, brow: [-0.0035, -0.1, 0.35], full: -0.002, lips: -0.12 }, // square
  { jaw: -0.05, cheek: -0.07, wide: -0.04, long: 0.13, chin: [0.002, -0.011, 0], nose: [-0.05, 0.003, 0.006, 0.001], full: -0.003, brow: [0.001, 0.05, -0.1] }, // long
  { jaw: -0.2, cheek: -0.04, bone: 0.005, chin: [0.004, -0.006, -0.35], full: -0.004, nose: [-0.18, 0.001, 0, 0], slant: 0.16, brow: [0.001, -0.1, -0.15], lips: 0.1 }, // pointed
  { nose: [0.38, 0.0125, 0.0055, 0.0055], ears: 0.01, jaw: -0.04, full: -0.0015, chin: [-0.002, 0, 0], brow: [0.001, 0.04, 0.15] }, // a big nose
  { jaw: 0.17, cheek: 0.11, wide: 0.06, full: 0.0085, soft: 0.012, chin: [-0.003, 0.004, 0.3], nose: [0.22, 0.001, 0, 0], eye: -0.09, brow: [0.0015, 0.05, 0.1], lips: 0.12, long: -0.03 }, // full
  { eye: 0.21, nose: [-0.24, -0.005, -0.0045, -0.001], jaw: -0.11, chin: [-0.002, 0.006, -0.1], lips: 0.3, full: 0.004, brow: [0.0055, 0.14, -0.2], long: -0.02 }, // gentle
  { jaw: 0.12, bone: 0.006, full: -0.0075, chin: [0.0075, -0.005, 0.4], nose: [0.26, 0.004, 0.001, 0.0045], eye: -0.1, brow: [-0.0055, -0.26, 0.5], lips: -0.25, ears: 0.003 }, // tough
];
/** What the player's choice of a chin adds to the face. */
const CHINS: Face[] = [{}, { chin: [0.004, -0.004, -0.5], jaw: -0.09 }, { chin: [0.001, 0, 0.85], jaw: 0.06 }, { chin: [0.0135, -0.001, 0.12] }, { chin: [-0.0095, 0.002, -0.12] }, { chin: [0.003, -0.0165, -0.08] }, { chin: [0, 0.0125, 0.08] }, { chin: [0.004, -0.001, 0.4], dent: 0.0062 }, { soft: 0.0185, jaw: 0.05, chin: [-0.001, 0.003, 0.15] }];
const made = new Map<number, Face>();
function both(face: number, chin: number): Face {
  const k = face * 100 + chin, old = made.get(k); if (old) return old; const a = FACES[face] ?? {}, b = CHINS[chin] ?? {}, c = a.chin ?? [0, 0, 0], d = b.chin ?? [0, 0, 0];
  const f: Face = { ...a, jaw: (a.jaw ?? 0) + (b.jaw ?? 0), chin: [c[0] + d[0], c[1] + d[1], c[2] + d[2]], soft: Math.max(a.soft ?? 0, b.soft ?? 0), dent: b.dent }; made.set(k, f); return f;
}
const HY = 1.668, HZ = 0.002, HS = 1.13, { exp, abs, sign, min, max } = Math, ss = (a: number, b: number, v: number) => { const k = min(1, max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, g = (v: number, m: number, w: number) => exp(-(((v - m) / w) ** 2));
const EY = 0.003, EX = 0.026, EZ = 0.069, HAIR = 1, BROW = 10;
/** Where a point of the head goes in this face. `reg` is what it is made of. */
function move(F: Face, woman: boolean, reg: number, p: [number, number, number], o: [number, number, number]) {
  let [x, y, z] = p; const s = sign(x) || 1, ball = y > -0.03 && (reg === 2 || reg === 3 || reg === 15), k = woman ? 0.72 : 1;
  const sx = x, sy = y, sz = z; if (ball) { x = s * EX; y = EY; z = EZ + 0.0122; } // an eyeball moves as a whole and stays round
  const a = abs(x), yb = reg === HAIR && z > 0.03 && a < 0.06 ? max(y, -0.092) : y; let dx = 0, dy = 0, dz = 0; // what hangs from the chin goes with it
  if (F.wide) dx += x * F.wide; const low = ss(-0.012, -0.062, yb);
  if (F.jaw) dx += x * F.jaw * k * low * (0.45 + 0.55 * ss(0.075, 0.045, z)); if (F.cheek) dx += x * F.cheek * g(yb, -0.028, 0.034);
  if (F.full) { const w = g(a, 0.045, 0.026) * g(yb, -0.044, 0.03) * ss(-0.01, 0.03, z); dx += s * F.full * 0.75 * w; dz += F.full * 0.8 * w; }
  if (F.bone) { const w = g(a, 0.052, 0.017) * g(yb, -0.017, 0.014) * ss(0, 0.03, z); dx += s * F.bone * 0.4 * w; dz += F.bone * 0.3 * w; }
  if (F.chin) { const w = g(a, 0, 0.032) * ss(-0.07, -0.092, yb) * ss(0, 0.045, z), [f, d, b] = F.chin; dz += f * w; dy += d * w; dx += x * b * k * g(yb, -0.096, 0.02) * ss(0.02, 0.05, z) * g(a, 0, 0.03); }
  if (F.dent) { const w = g(a, 0, 0.0052) * g(yb, -0.092, 0.0125) * ss(0.04, 0.06, z), side = g(a, 0.0125, 0.007) * g(yb, -0.093, 0.013) * ss(0.04, 0.06, z); dz += F.dent * (0.42 * side - w); }
  if (F.soft) { const w = g(a, 0, 0.045) * g(yb, -0.112, 0.022) * ss(-0.02, 0.02, z); dy -= F.soft * w; dz += F.soft * 0.35 * w; }
  if (F.long) { dy += F.long * max(0, y + 0.045) * 0.62; dy -= F.long * 0.4 * max(0, min(0.05, -0.072 - yb)); }
  if (F.nose) { const [w, f, d, b] = F.nose, n = g(a, 0, 0.02) * ss(0.072, 0.086, z) * g(y, -0.027, 0.017), br = g(a, 0, 0.012) * g(y, -0.004, 0.012) * ss(0.07, 0.085, z); dx += x * w * n; dz += f * n + b * br + f * 0.35 * br; dy -= d * n * ss(-0.046, -0.034, y); }
  const e = Math.hypot(a - EX, y - EY, (z - EZ - 0.008) * 0.7), we = ss(0.036, 0.016, e); let grow = 0;
  if (!ball && F.eye) { dx += s * (a - EX) * F.eye * we; dy += (y - EY) * F.eye * we; dz += (z - EZ) * F.eye * we * 0.8; } if (ball) grow = F.eye ?? 0; if (F.slant && !ball) dy += F.slant * (a - EX) * we;
  if (F.brow && reg === BROW) { const [u, t, th] = F.brow, m = 0.0167 + 0.0065 * Math.sin(min(1, max(0, (a - 0.0075) / 0.038)) * 2.15); dy += u * 0.7 - t * (a - 0.027) * 0.5 + (y - m) * th; if (u < 0) dz -= u * 0.35; dz += abs(t) * 0.004; }
  if (F.lips) { const w = g(y, -0.0605, 0.0125) * g(a, 0, 0.026) * ss(0.045, 0.065, z); dy += (y + 0.0605) * F.lips * w; dz += max(0, F.lips) * 0.003 * w; }
  if (F.ears) { const w = ss(0.064, 0.078, a) * g(y, -0.004, 0.028) * ss(-0.04, -0.015, z) * ss(0.02, 0.004, z); dx += s * F.ears * w; dz += F.ears * 0.5 * w; }
  if (ball) { o[0] = s * EX + dx + (sx - s * EX) * (1 + grow); o[1] = EY + dy + (sy - EY) * (1 + grow); o[2] = EZ + (dz + grow * 0.0006) + (sz - EZ) * (1 + grow); } else { o[0] = x + dx; o[1] = y + dy; o[2] = z + dz; }
}
const A: [number, number, number] = [0, 0, 0], B: [number, number, number] = [0, 0, 0], C: [number, number, number] = [0, 0, 0], D: [number, number, number] = [0, 0, 0], E: [number, number, number] = [0, 0, 0];
/** Moves the points of a head, and turns their normals to fit. `weight` tells how much of a point belongs to the head. */
export function reface(face: number, chin: number, woman: boolean, pos: Float32Array, nor: Int8Array | null, reg: ArrayLike<number>, weight: (i: number) => number) {
  if (!face && !chin) return; const F = both(face, chin); const h = 0.0006;
  for (let i = 0; i < reg.length; i++) {
    const w = weight(i); if (w <= 0) continue; const r = reg[i]! & 127, y = pos[i * 3 + 1]!; A[0] = pos[i * 3]! / HS; A[1] = (y - HY) / HS; A[2] = (pos[i * 3 + 2]! - HZ) / HS; move(F, woman, r, A, B);
    if (nor && r !== 2 && r !== 3 && r !== 15) { // the tangents are moved too, and the normal is what stands on them
      const n0 = nor[i * 4]! / 127, n1 = nor[i * 4 + 1]! / 127, n2 = nor[i * 4 + 2]! / 127, up = abs(n1) < 0.8, u = up ? [n2, 0, -n0] : [0, -n2, n1], l = Math.hypot(u[0]!, u[1]!, u[2]!) || 1; u[0]! /= l; u[1]! /= l; u[2]! /= l;
      const v = [n1 * u[2]! - n2 * u[1]!, n2 * u[0]! - n0 * u[2]!, n0 * u[1]! - n1 * u[0]!];
      E[0] = A[0] + u[0]! * h; E[1] = A[1] + u[1]! * h; E[2] = A[2] + u[2]! * h; move(F, woman, r, E, C); E[0] = A[0] + v[0]! * h; E[1] = A[1] + v[1]! * h; E[2] = A[2] + v[2]! * h; move(F, woman, r, E, D);
      const a0 = C[0] - B[0], a1 = C[1] - B[1], a2 = C[2] - B[2], b0 = D[0] - B[0], b1 = D[1] - B[1], b2 = D[2] - B[2], c0 = a1 * b2 - a2 * b1, c1 = a2 * b0 - a0 * b2, c2 = a0 * b1 - a1 * b0, q = Math.hypot(c0, c1, c2) || 1, m = c0 * n0 + c1 * n1 + c2 * n2 < 0 ? -127 / q : 127 / q;
      nor[i * 4] = Math.round(c0 * m); nor[i * 4 + 1] = Math.round(c1 * m); nor[i * 4 + 2] = Math.round(c2 * m);
    }
    for (let j = 0; j < 3; j++) pos[i * 3 + j]! += (B[j]! - A[j]!) * HS * w;
  }
}
/** How far the tip of the nose is from that of the regular face: up and forward, in metres. */
export const noseOf = (face: number): [number, number] => { const n = FACES[face]?.nose; return n ? [-n[2] * HS * 0.8, n[1] * HS * 0.8] : [0, 0]; };
