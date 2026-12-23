import * as THREE from 'three';
/** Skin, eyes and lips of the human heads, drawn in the shader, and the fitting of hair to them. The heads are made by tools/make_faces.py. */
type P3 = ArrayLike<number>;
/** How far the skin of a head is from its middle, in each direction. Ears are skipped: the nearest skin counts. */
function reach(pos: P3, ok: (i: number) => boolean, n: number) {
  const W = 40, H = 24, g = new Float32Array(W * H).fill(9);
  for (let i = 0; i < n; i++) { if (!ok(i)) continue; const x = pos[i * 3]!, y = pos[i * 3 + 1]! - 0.03, z = pos[i * 3 + 2]! + 0.01, r = Math.hypot(x, y, z); if (r < 0.055) continue; const a = Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * W) % W, b = Math.min(H - 1, Math.floor((Math.acos(y / r) / Math.PI) * H)); if (r < g[b * W + a]!) g[b * W + a] = r; }
  for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) if (g[b * W + a] === 9) { let s = 0, k = 0; for (let d = 1; d < 8 && !k; d++) for (const [u, v] of [[a + d, b], [a - d, b], [a, b + d], [a, b - d]] as const) if (v >= 0 && v < H) { const q = g[v * W + ((u + W) % W)]!; if (q < 9) { s += q; k++; } } g[b * W + a] = k ? s / k : 0.09; }
  let h = g; for (let t = 0; t < 2; t++) { const o = new Float32Array(W * H); for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) { let s = 0, k = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (b + v >= 0 && b + v < H) { s += h[(b + v) * W + ((a + u + W) % W)]!; k++; } o[b * W + a] = s / k; } h = o; }
  return (x: number, y: number, z: number) => { y -= 0.03; z += 0.01; const r = Math.hypot(x, y, z) || 1, A = ((Math.atan2(x, z) / Math.PI + 1) / 2) * W - 0.5, B = Math.min(H - 1.001, Math.max(0, (Math.acos(y / r) / Math.PI) * H - 0.5)), a = Math.floor(A), b = Math.floor(B), fa = A - a, fb = B - b, at = (u: number, v: number) => h[Math.min(H - 1, v) * W + ((u + W) % W)]!; return (at(a, b) * (1 - fa) + at(a + 1, b) * fa) * (1 - fb) + (at(a, b + 1) * (1 - fa) + at(a + 1, b + 1) * fa) * fb; };
}
/** Moves hair made for one head onto another, keeping how thick it is. */
export function refit(from: { pos: P3; ok: (i: number) => boolean; v: number }, to: { pos: P3; ok: (i: number) => boolean; v: number }) {
  const A = reach(from.pos, from.ok, from.v), B = reach(to.pos, to.ok, to.v);
  return (p: Float32Array) => { for (let i = 0; i < p.length; i += 3) { const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, r = Math.hypot(x, y - 0.03, z + 0.01) || 1, d = (B(x, y, z) - A(x, y, z)) * Math.min(1, Math.max(0, (y + 0.09) / 0.06)), k = 1 + d / r; p[i] = x * k; p[i + 1] = 0.03 + (y - 0.03) * k; p[i + 2] = -0.01 + (z + 0.01) * k; } };
}
let noise: THREE.Data3DTexture | null = null;
/** Red: a random number at every point of a grid. Green: how far the nearest of scattered points is, eight cells across. Both repeat without a seam. */
export function grain() {
  if (noise) return noise; const N = 32, C = 8, d = new Uint8Array(N * N * N * 2), pt = new Float32Array(C * C * C * 3); let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < pt.length; i++) pt[i] = r();
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = ((z * N + y) * N + x) * 2, p = [((x + 0.5) * C) / N, ((y + 0.5) * C) / N, ((z + 0.5) * C) / N] as const, [a, b, c] = p.map(Math.floor) as [number, number, number]; let m = 1;
    for (let w = -1; w <= 1; w++) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const k = ((((c + w + C) % C) * C + ((b + v + C) % C)) * C + ((a + u + C) % C)) * 3, q = (a + u + pt[k]! - p[0]) ** 2 + (b + v + pt[k + 1]! - p[1]) ** 2 + (c + w + pt[k + 2]! - p[2]) ** 2; if (q < m) m = q; }
    d[i] = r() * 255.99; d[i + 1] = Math.sqrt(m) * 255;
  }
  noise = new THREE.Data3DTexture(d, N, N, N); noise.format = THREE.RGFormat; noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.unpackAlignment = 1; noise.needsUpdate = true; return noise;
}
export const SKIN = `
uniform highp sampler3D uNoise;
// Soft noise and pores come ready made from a small texture, which is far cheaper for a phone than making them at every point.
float sn3(vec3 p) { return texture(uNoise, p * .03125).r; }
float cell(vec3 p) { return texture(uNoise, p * .125).g; }
float blob(vec3 p, vec3 c, vec3 r) { vec3 d = (p - c) / r; return exp(-dot(d, d)); }
// The colour of skin at a point of the head or the hand. old goes from 0 (twenty five) to 1 (seventy).
vec3 skinTone(vec3 base, vec3 q, bool head, bool woman, float old, float dark) {
  vec3 m = vec3(abs(q.x), q.yz); float b1 = sn3(q * 38.), b2 = sn3(q * 130. + 7.), b3 = sn3(q * 420.);
  vec3 c = base * (1. + ((b1 - .5) * .13 + (b2 - .5) * .10 + (b3 - .5) * .07)); c = mix(c, c * vec3(1.03, .93, .91), (b1 * .7 + b2 * .3) * .5);
  c = mix(c, c * vec3(.80, .66, .56), smoothstep(.66, .80, sn3(q * 210. + 3.)) * .5 * smoothstep(.45, 1., old)); // spots that come with age
  if (!head) return c;
  float red = blob(m, vec3(0., -.030, .100), vec3(.017, .014, .03)) * .9 + blob(m, vec3(.046, -.030, .064), vec3(.022, .020, .04)) * .75 + blob(m, vec3(.078, -.004, -.008), vec3(.016, .035, .03)) * .85 + blob(m, vec3(0., -.092, .082), vec3(.022, .013, .03)) * .35 + blob(m, vec3(.017, .012, .080), vec3(.010, .012, .02)) * .35;
  c = mix(c, c * vec3(1.05, .80, .78), clamp(red * (.7 + .6 * b2), 0., 1.) * (.9 - .45 * dark));
  float under = blob(m, vec3(.030, -.0155, .078), vec3(.017, .0065, .03)) + .6 * blob(m, vec3(.017, -.006, .078), vec3(.007, .010, .02)); c = mix(c, c * vec3(.84, .74, .78), clamp(under, 0., 1.) * (.5 + .35 * old));
  c = mix(c, c * vec3(1.02, 1.0, .93), smoothstep(.030, .06, q.y) * smoothstep(.0, .06, q.z) * .7);
  if (!woman) { float jaw = smoothstep(-.030, -.055, q.y + max(0., .05 - m.x) * -.10) * smoothstep(-.03, .02, q.z) * smoothstep(-.150, -.112, q.y) + blob(m, vec3(0., -.046, .095), vec3(.022, .007, .03)) * .8; jaw = clamp(jaw, 0., 1.) * (.75 + .5 * (b2 - .5)); c = mix(c, c * vec3(.76, .79, .84), jaw * .6 * (1. - dark * .5)); }
  return c;
}
float skinHeight(vec3 q, bool head, float old, float px) {
  float h = 0., f = .6 + .5 * old; vec3 m = vec3(abs(q.x), q.yz);
  float a = 1. - smoothstep(.00025, .0009, px); if (a > 0.) h -= (1. - smoothstep(.10, .55, cell(q * 780.))) * .000042 * a * f * (head ? .6 + 1.2 * (blob(m, vec3(.0, -.02, .09), vec3(.03, .03, .05)) + blob(m, vec3(.035, -.025, .07), vec3(.02, .02, .04))) : .35);
  h += (sn3(q * 330.) - .5) * .00008 * f * (1. - smoothstep(.0008, .0025, px)); h += (sn3(q * 95.) - .5) * .00026 * f;
  float wr = smoothstep(.22, 1., old) * 1.5; if (!head) { float kn = sn3(vec3(q.x * 260., q.y * 700., q.z * 260.)); h -= kn * .00022 * wr; } else if (wr > .01) {
    float h0 = h;
    float fo = smoothstep(.030, .042, q.y) * smoothstep(.088, .068, q.y) * smoothstep(.052, .025, m.x) * step(0., q.z), w = q.y + .0025 * sin(q.x * 85. + 1.) + .0014 * sn3(q * 90.); float l = abs(fract(w * 92.) - .5) * 2.; h -= smoothstep(.36, .0, l) * .00036 * fo * (.35 + .9 * sn3(vec3(q.x * 40., floor(w * 92.) * 3., 1.)));
    vec2 e = vec2(m.x - .0435, q.y - .001); float an = atan(e.y, e.x), r = length(e); h -= smoothstep(.42, .0, abs(fract(an * 2.6 + .1 + sn3(q * 120.) * .25) - .5) * 2.) * .00022 * smoothstep(.003, .007, r) * smoothstep(.017, .009, r) * smoothstep(1.1, .6, abs(an)) * step(0., q.z);
    float gl = blob(m, vec3(.0052, .022, .088), vec3(.0011, .0080, .03)); h -= gl * .0005;
    vec2 u = vec2(m.x - .029, q.y + .0125 - .10 * pow(max(0., .029 - m.x), 1.) * 1.4); h -= exp(-pow(u.y / .0014, 2.)) * smoothstep(.019, .008, abs(u.x)) * .00022 * step(.04, q.z);
    h = h0 + (h - h0) * wr;
  }
  return h;
}
// The eye by the direction from its middle: white, iris with fibres and a dark ring, pupil.
vec4 eyeball(vec3 n, vec3 white, vec3 iris, vec3 pupil, vec2 gaze) {
  { float a = .10 - gaze.y; n.yz = vec2(n.y * cos(a) + n.z * sin(a), n.z * cos(a) - n.y * sin(a)); a = -gaze.x; n.xz = vec2(n.x * cos(a) + n.z * sin(a), n.z * cos(a) - n.x * sin(a)); } float th = acos(clamp(n.z, -1., 1.)), ph = atan(n.y, n.x), R = .44, u = th / R, aa = fwidth(u) + .02;
  vec3 w = white * mix(vec3(.72, .68, .65), vec3(.72, .48, .43), smoothstep(.75, 1.25, abs(n.x) > .0 ? th * abs(cos(ph)) : 0.) * .7); float v = smoothstep(.10, .0, abs(fract(ph * 3.2 + sin(th * 14.) * .22) - .5)) * smoothstep(.62, 1.1, th) * .20; w = mix(w, vec3(.62, .16, .13), v);
  float fb = sn3(vec3(cos(ph) * 22., sin(ph) * 22., u * 2.6)), fb2 = sn3(vec3(cos(ph) * 9., sin(ph) * 9., u * 4. + 5.)); vec3 ir = iris * (.18 + .62 * fb) * (1.15 - .25 * fb2); ir = mix(ir, iris * vec3(.95, .72, .45) + vec3(.03, .015, .0), smoothstep(.62, .36, u) * .55); ir *= mix(1., .22, smoothstep(.80, 1.0, u)); ir *= 1. + .8 * smoothstep(.3, -1., n.y / max(sin(th), .01)) * .5;
  vec3 c = mix(ir, w, smoothstep(1. - aa, 1. + aa, u)); return vec4(mix(pupil, c, smoothstep(.40 - aa, .40 + aa, u)), u);
}
vec3 mouthLines(vec3 c, vec3 q, float w) { float l = sn3(vec3(q.x * 1100. + sn3(q * 160.) * 3., q.y * 90., 3.)); return c * (1. - .12 * w * l); }
`;
