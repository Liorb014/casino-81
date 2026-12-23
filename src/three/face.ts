/** Kinds of faces. All are made from the same head by moving its points, so hair, beards, glasses and hats fit every one of them. Lengths are in the head's own space, where a head is about 0.2 high. */
interface Face { /** width of the jaw, of the cheeks and of the whole head */ jaw?: number; cheek?: number; wide?: number; /** hollow (−) or full (+) cheeks, and the bone above them */ full?: number; bone?: number; /** the chin: forward, down, broad */ chin?: [number, number, number]; /** eyes and forehead up, chin down */ long?: number; /** the nose: wide, forward, down, and the bump on its bridge */ nose?: [number, number, number, number]; /** size of the eyes and the lift of their outer corner */ eye?: number; slant?: number; /** brows: up, tilted to a frown (−) or softly down (+), thick */ brow?: [number, number, number]; lips?: number; ears?: number; /** a double chin, and a dimple in the middle of it */ soft?: number; dent?: number; /** tip of the nose turned up; a nose that was broken */ tip?: number; crook?: number; /** the bone under the brows, the forehead (forward or sloping back), the temples, the corners of the jaw */ ridge?: number; fore?: number; temple?: number; angle?: number; /** how wide the mouth is */ mouth?: number; /** the chin: square, a ball, split down the middle */ square?: number; ball?: number; cleft?: number }
/** The shape of the eyes. */
interface Eyes { /** the upper lid up and the lower one down, and where along the eye it is highest */ up?: number; low?: number; peak?: number; /** the outer corner up; the eye longer; bigger */ slant?: number; long?: number; size?: number; /** further apart, deeper in the head */ apart?: number; deep?: number; /** skin that hangs over the fold; a lid with no fold */ hood?: number; flat?: number }
const EYES: Eyes[] = [
  {},
  { up: -0.0002, low: -0.0011, slant: 0.14, long: 0.13, peak: 0.25 }, // almond
  { up: 0.0023, low: 0.0015, long: -0.07 }, // round
  { up: -0.0021, low: -0.0016, long: 0.08, slant: 0.04 }, // narrow
  { up: 0.0003, slant: 0.3, long: 0.05, peak: 0.3 }, // turned up
  { slant: -0.27, peak: -0.25, hood: 0.35 }, // turned down
  { up: -0.0011, hood: 1 }, // hooded
  { size: 0.2, up: 0.0007, low: 0.0003 }, // big
  { size: -0.19 }, // small
  { deep: 0.0045, up: -0.0004, hood: 0.25 }, // deep
  { apart: 0.0036 }, // wide apart
  { apart: -0.003 }, // close together
  { up: -0.0008, low: -0.0006, slant: 0.15, long: 0.09, flat: 1 }, // no fold
];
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
  { jaw: -0.07, cheek: 0.02, long: 0.05, full: 0.0015, chin: [0, -0.003, -0.05], nose: [-0.14, 0.001, 0.002, 0.0005], brow: [0.0025, 0.04, -0.12], lips: 0.08, eye: 0.05 }, // oval
  { temple: 0.075, cheek: 0.015, jaw: -0.145, bone: 0.0035, chin: [0.001, -0.003, -0.3], eye: 0.09, nose: [-0.12, -0.001, -0.002, 0], lips: 0.14, brow: [0.002, 0.06, -0.05] }, // a heart
  { temple: -0.07, cheek: 0.055, bone: 0.0065, jaw: -0.08, full: -0.0035, chin: [0.003, -0.003, -0.2], slant: 0.1, brow: [0, -0.08, 0] }, // a diamond
  { nose: [0.02, 0.006, 0.0075, 0.0085], tip: -0.16, bone: 0.002, full: -0.0025, chin: [0.001, 0, 0], brow: [-0.001, -0.05, 0.15] }, // a hooked nose
  { nose: [-0.14, -0.0025, -0.0015, -0.003], tip: 0.1, full: 0.002, eye: 0.08, lips: 0.1, brow: [0.003, 0.08, 0] }, // a turned up nose
  { nose: [0.52, -0.0035, 0.0005, -0.003], cheek: 0.05, full: 0.003, lips: 0.42, mouth: 0.08, jaw: 0.04, brow: [0.001, 0, 0.1] }, // a broad nose
  { full: -0.0125, bone: 0.0065, temple: -0.05, jaw: -0.06, long: 0.05, ridge: 0.002, nose: [-0.02, 0.002, 0.002, 0.002], brow: [-0.001, 0, 0.05], lips: -0.12 }, // hollow cheeks
  { lips: 0.62, mouth: 0.12, bone: 0.0035, full: 0.0005, nose: [-0.04, -0.001, 0, 0], jaw: -0.03, eye: 0.04 }, // full lips
  { crook: 0.0062, nose: [0.24, -0.0005, 0.001, 0.003], ridge: 0.0036, ears: 0.007, jaw: 0.08, angle: 0.003, full: -0.002, brow: [-0.0035, -0.1, 0.3], lips: -0.05 }, // a broken nose
  { fore: 0.0075, temple: 0.045, long: 0.17, jaw: -0.05, chin: [-0.002, 0.001, 0], brow: [0.0055, 0.08, -0.05], nose: [0.02, 0.001, 0.001, 0] }, // a high forehead
  { angle: 0.0075, jaw: 0.07, bone: 0.003, full: -0.0045, ridge: 0.003, fore: -0.004, chin: [0.005, -0.004, 0.35], brow: [-0.003, -0.08, 0.3], nose: [0.06, 0.002, 0, 0.001] }, // a strong jaw
];
/** What the player's choice of a chin adds to the face. */
const CHINS: Face[] = [{}, { chin: [0.004, -0.004, -0.5], jaw: -0.09 }, { chin: [0.001, 0, 0.85], jaw: 0.06 }, { chin: [0.0135, -0.001, 0.12] }, { chin: [-0.0095, 0.002, -0.12] }, { chin: [0.003, -0.0165, -0.08] }, { chin: [0, 0.0125, 0.08] }, { chin: [0.004, -0.001, 0.4], dent: 0.0062 }, { soft: 0.0185, jaw: 0.05, chin: [-0.001, 0.003, 0.15] },
  { cleft: 0.0072, chin: [0.004, -0.002, 0.35] }, { square: 0.0085, jaw: 0.05, chin: [0.002, -0.002, 0.3] }, { ball: 0.0075, chin: [0, 0.002, 0] }, { chin: [0.001, -0.001, -0.36], jaw: -0.12 }, { chin: [0.0045, -0.016, -0.26], jaw: -0.07 }, { chin: [0.0035, -0.002, 0.95], jaw: 0.07, dent: 0.0066 }, { chin: [0.011, 0.0055, -0.25], ball: 0.0055, jaw: -0.03 }];
const made = new Map<number, Face>();
function both(face: number, chin: number): Face {
  const k = face * 100 + chin, old = made.get(k); if (old) return old; const a = FACES[face] ?? {}, b = CHINS[chin] ?? {}, c = a.chin ?? [0, 0, 0], d = b.chin ?? [0, 0, 0];
  const f: Face = { ...a, jaw: max(-0.24, (a.jaw ?? 0) + (b.jaw ?? 0)), chin: [c[0] + d[0], c[1] + d[1], max(-0.6, c[2] + d[2])], soft: Math.max(a.soft ?? 0, b.soft ?? 0), dent: b.dent, square: b.square, ball: b.ball, cleft: b.cleft }; made.set(k, f); return f;
}
const HY = 1.668, HZ = 0.002, HS = 1.13, { exp, abs, sign, min, max } = Math, /** a byte of a lid's movement is this many metres */ LID = 127 / 0.016, mix = (a: number, b: number, k: number) => a + (b - a) * k, ss = (a: number, b: number, v: number) => { const k = min(1, max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, g = (v: number, m: number, w: number) => exp(-(((v - m) / w) ** 2));
const EY = 0.003, EX = 0.026, EZ = 0.069, HAIR = 1, BROW = 10, HALF = 0.0118;
/** Where a point of the head goes in this face. `reg` is what it is made of. */
function move(F: Face, G: Eyes, woman: boolean, reg: number, p: [number, number, number], o: [number, number, number]) {
  let [x, y, z] = p; opened[0] = opened[1] = opened[2] = 0; const s = sign(x) || 1, ball = y > -0.03 && (reg === 2 || reg === 3 || reg === 15), k = woman ? 0.72 : 1;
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
  if (F.tip || F.crook) { const n = ss(0.021, 0.012, a) * ss(0.074, 0.088, z); if (F.tip) dy += F.tip * max(0, z - 0.08) * n * ss(-0.05, -0.04, y) * ss(-0.006, -0.02, y); if (F.crook) dx += F.crook * (g(y, -0.007, 0.011) - 0.55 * g(y, -0.03, 0.011)) * ss(0.024, 0.004, a) * ss(0.068, 0.084, z); }
  if (F.ridge) dz += F.ridge * g(y, 0.0185, 0.0085) * ss(0.056, 0.036, a) * ss(0.04, 0.06, z); if (F.fore) dz += F.fore * ss(0.028, 0.066, y) * ss(-0.01, 0.05, z); if (F.temple) dx += x * F.temple * g(y, 0.036, 0.034);
  if (F.angle) { const w = g(yb, -0.066, 0.021) * g(z, 0.014, 0.026) * ss(0.03, 0.05, a); dx += s * F.angle * w; dy -= F.angle * 0.45 * w; } if (F.mouth) dx += x * F.mouth * g(y, -0.0605, 0.018) * ss(0.045, 0.06, z) * ss(0.056, 0.036, a);
  if (F.square) { const w = g(a, 0.0225, 0.011) * g(yb, -0.1, 0.0145) * ss(0.03, 0.055, z); dx += s * F.square * 0.55 * w; dz += F.square * 0.6 * w; dy -= F.square * 0.25 * w; }
  if (F.ball) { dz += F.ball * g(a, 0, 0.0145) * g(yb, -0.0925, 0.0115) * ss(0.045, 0.06, z) - F.ball * 0.42 * g(a, 0, 0.02) * g(yb, -0.0775, 0.0055) * ss(0.05, 0.065, z); }
  if (F.cleft) { const l = ss(-0.079, -0.088, yb) * ss(-0.124, -0.108, yb) * ss(0.035, 0.055, z); dz += F.cleft * l * (0.5 * g(a, 0.0115, 0.0065) - g(a, 0, 0.0042)); dy += F.cleft * 0.35 * l * g(a, 0, 0.0042) * ss(-0.1, -0.11, yb); }
  const e = Math.hypot(a - EX, y - EY, (z - EZ - 0.008) * 0.7), we = ss(0.036, 0.016, e), size = (F.eye ?? 0) + (G.size ?? 0), slant = (F.slant ?? 0) + (G.slant ?? 0); let grow = 0;
  if (!ball && size) { dx += s * (a - EX) * size * we; dy += (y - EY) * size * we; dz += (z - EZ) * size * we * 0.8; } if (ball) grow = size; if (slant && !ball) dy += slant * (a - EX) * we;
  if (G.apart || G.deep) { const w = ball ? 1 : ss(0.05, 0.017, Math.hypot(a - EX, (y - EY) * (reg === BROW ? 0.6 : 1), (z - EZ - 0.008) * 0.6)), b = reg === BROW ? 0.5 : 1; dx += s * (G.apart ?? 0) * w; dz -= (G.deep ?? 0) * w * b * (ball ? 1 : ss(0.03, 0.012, y - EY)); }
  if (!ball && we > 0 && z > EZ - 0.004 && (G.up || G.low || G.long || G.hood || G.flat)) { // the lids: they slide over the eyeball, which stays where it is
    const u = (a - EX) / HALF, v = y - EY, U = u - (G.peak ?? 0) * 0.5 * (1 - u * u), bow = max(0, 1 - U * U) ** 0.8, top = v > -0.0012, lid = top ? ss(0.0165, 0.0065, v) : ss(-0.0175, -0.0085, v), q = z - EZ, r0 = Math.hypot(a - EX, v, q);
    let mx = (G.long ?? 0) * (a - EX) * lid * ss(2, 1.05, abs(u)), my = (top ? (G.up ?? 0) : -(G.low ?? 0)) * bow * lid, mz = 0;
    if (r0 < 0.02) { const r1 = Math.hypot(a - EX + mx, v + my, q), k = mix(1, r0 / r1, ss(0.02, 0.0165, r0)); mx = (a - EX + mx) * k - (a - EX); mz = q * k - q; my = (v + my) * k - v; }
    if (top) opened[1] = my; if (top) opened[2] = mz;
    if (G.hood) { const w = g(v, 0.0108, 0.0056) * ss(-1.5, -0.1, u) * ss(2.3, 0.9, u); my -= G.hood * 0.0036 * w; mz += G.hood * 0.0019 * w; }
    if (G.flat && top) { const w = ss(0.0012, 0.0035, v) * ss(0.0165, 0.011, v) * ss(1.7, 1.0, abs(u)), want = 0.0159 + 0.59 * (v - 0.003) - 0.0026 * u - 0.0022 * u * u - (woman ? 0.0005 : 0); if (want > q && r0 > 0.0135) { mz += (want - q) * w * G.flat; opened[0] = w; opened[2] = mz; } }
    dx += s * mx; dy += my; dz += mz;
  }
  if (F.brow && reg === BROW) { const [u, t, th] = F.brow, m = 0.0167 + 0.0065 * Math.sin(min(1, max(0, (a - 0.0075) / 0.038)) * 2.15); dy += u * 0.7 - t * (a - 0.027) * 0.5 + (y - m) * th; if (u < 0) dz -= u * 0.35; dz += abs(t) * 0.004; }
  if (F.lips) { const w = g(y, -0.0605, 0.0125) * g(a, 0, 0.026) * ss(0.045, 0.065, z); dy += (y + 0.0605) * F.lips * w; dz += max(0, F.lips) * 0.003 * w; }
  if (F.ears) { const w = ss(0.064, 0.078, a) * g(y, -0.004, 0.028) * ss(-0.04, -0.015, z) * ss(0.02, 0.004, z); dx += s * F.ears * w; dz += F.ears * 0.5 * w; }
  if (ball) { o[0] = s * EX + dx + (sx - s * EX) * (1 + grow); o[1] = EY + dy + (sy - EY) * (1 + grow); o[2] = EZ + (dz + grow * 0.0006) + (sz - EZ) * (1 + grow); } else { o[0] = x + dx; o[1] = y + dy; o[2] = z + dz; }
}
/** Up and forward: how far the last point went only because the eye is more or less open; and, first, how much of a fold was filled there. A lid has that much more or less to go when the eye closes. */
const opened: [number, number, number] = [0, 0, 0];
const A: [number, number, number] = [0, 0, 0], B: [number, number, number] = [0, 0, 0], C: [number, number, number] = [0, 0, 0], D: [number, number, number] = [0, 0, 0], E: [number, number, number] = [0, 0, 0];
/** Moves the points of a head, and turns their normals to fit. `weight` tells how much of a point belongs to the head. */
export function reface(face: number, chin: number, eyes: number, woman: boolean, pos: Float32Array, nor: Int8Array | null, reg: ArrayLike<number>, weight: (i: number) => number, lid: Int8Array | null = null, light: Uint8Array | null = null) {
  if (!face && !chin && !eyes) return; const G = EYES[eyes] ?? {}; const F = both(face, chin); const h = 0.0006;
  for (let i = 0; i < reg.length; i++) {
    const w = weight(i); if (w <= 0) continue; const r = reg[i]! & 127, y = pos[i * 3 + 1]!; A[0] = pos[i * 3]! / HS; A[1] = (y - HY) / HS; A[2] = (pos[i * 3 + 2]! - HZ) / HS; move(F, G, woman, r, A, B); if (light && opened[0]) light[i * 4]! += (240 - light[i * 4]!) * opened[0]; if (lid && lid[i * 4 + 1]! < -4) { const c = lid[i * 4 + 1]!, big = 1 + (F.eye ?? 0) + (G.size ?? 0); for (const j of [1, 2] as const) lid[i * 4 + j] = min(127, max(-127, Math.round(lid[i * 4 + j]! * big - opened[j]! * min(1, abs(c) / (j > 1 && G.flat ? 16 : 50)) * HS * w * LID))); } const filled = opened[0];
    if (nor && r !== 2 && r !== 3 && r !== 15) { // the tangents are moved too, and the normal is what stands on them
      const n0 = nor[i * 4]! / 127, n1 = nor[i * 4 + 1]! / 127, n2 = nor[i * 4 + 2]! / 127, up = abs(n1) < 0.8, u = up ? [n2, 0, -n0] : [0, -n2, n1], l = Math.hypot(u[0]!, u[1]!, u[2]!) || 1; u[0]! /= l; u[1]! /= l; u[2]! /= l;
      const v = [n1 * u[2]! - n2 * u[1]!, n2 * u[0]! - n0 * u[2]!, n0 * u[1]! - n1 * u[0]!];
      E[0] = A[0] + u[0]! * h; E[1] = A[1] + u[1]! * h; E[2] = A[2] + u[2]! * h; move(F, G, woman, r, E, C); E[0] = A[0] + v[0]! * h; E[1] = A[1] + v[1]! * h; E[2] = A[2] + v[2]! * h; move(F, G, woman, r, E, D);
      const a0 = C[0] - B[0], a1 = C[1] - B[1], a2 = C[2] - B[2], b0 = D[0] - B[0], b1 = D[1] - B[1], b2 = D[2] - B[2], c0 = a1 * b2 - a2 * b1, c1 = a2 * b0 - a0 * b2, c2 = a0 * b1 - a1 * b0, q = Math.hypot(c0, c1, c2) || 1, m = c0 * n0 + c1 * n1 + c2 * n2 < 0 ? -127 / q : 127 / q;
      nor[i * 4] = Math.round(c0 * m); nor[i * 4 + 1] = Math.round(c1 * m); nor[i * 4 + 2] = Math.round(c2 * m);
      if (filled) { const f = min(1, filled * 1.3), h0 = (abs(B[0]) - EX) * sign(B[0]) * 0.9 + sign(B[0]) * 0.0035, h1 = (B[1] - EY) * -0.55, h2 = 0.0145, l2 = 127 / Math.hypot(h0, h1, h2); nor[i * 4] = Math.round(mix(nor[i * 4]!, h0 * l2, f)); nor[i * 4 + 1] = Math.round(mix(nor[i * 4 + 1]!, h1 * l2, f)); nor[i * 4 + 2] = Math.round(mix(nor[i * 4 + 2]!, h2 * l2, f)); } // skin over a filled fold faces out
    }
    for (let j = 0; j < 3; j++) pos[i * 3 + j]! += (B[j]! - A[j]!) * HS * w;
  }
}
/** How far the tip of the nose is from that of the regular face: up and forward, in metres. */
export const noseOf = (face: number): [number, number] => { const n = FACES[face]?.nose; return n ? [-n[2] * HS * 0.8, n[1] * HS * 0.8] : [0, 0]; };
