import { CLOTH } from './cloth';
import { comb, scalp, shaved, type Locks } from './hair';
import * as THREE from 'three';
import { FACE_FROM, LINE_END, LINE_S, LineShow, RED_FROM, grains, powderMat, type Fit, type Spot } from './line.ts';
import { GRIP, HOLD, INSET, SmokeShow, ss, type Tray } from './smoke.ts';
import { DrinkShow } from './drink.ts';
import { grow, shade, type Grown } from './beard.ts';
import { noseOf, reface } from './face.ts';
import { DANCES, step } from './dance.ts';
import { EMOTES, SMOKE_MS, type Emote } from '../../shared/emotes.ts';
import { COLORS, HAIR_COLORS, SKINS, type Look } from '../../shared/look.ts';

interface Lod { v: number; t: number; pos: number; nor: number; reg: number; bi: number; bw: number; idx: number }
interface Meta { bones: string[]; parent: number[]; rest: Record<'m' | 'f', [number, number, number][]>; scale: number; parts: Record<string, [Lod, Lod]> }
let meta: Meta, data: ArrayBuffer, base = 0;

export async function loadPeople(url = '/people.bin?v=7') {
  const r = await fetch(url);
  if (!r.ok) throw new Error('people ' + r.status);
  data = await r.arrayBuffer();
  const n = new DataView(data).getUint32(0, true);
  meta = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n)));
  base = 4 + n;
}

/** Thin, muscular or fat. The body is stretched as a whole around its middle line and around each bone, so clothes keep their layers. */
function shape(look: Look, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, reg: Float32Array) {
  const f = look.build, bump = (y: number, m: number, w: number) => Math.exp(-(((y - m) / w) ** 2)), k = look.body ? 0.85 : 1, R = meta.rest[look.body ? 'f' : 'm'], v = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3();
  const LIMB: Record<number, [number, number]> = { 5: [6, [0, -0.17, 0.34, 0.36][f]!], 6: [7, [0, -0.13, 0.22, 0.26][f]!], 8: [9, [0, -0.17, 0.34, 0.36][f]!], 9: [10, [0, -0.13, 0.22, 0.26][f]!], 11: [12, [0, -0.17, 0.14, 0.3][f]!], 12: [13, [0, -0.11, 0.12, 0.22][f]!], 14: [15, [0, -0.17, 0.14, 0.3][f]!], 15: [16, [0, -0.11, 0.12, 0.22][f]!] };
  for (let i = 0; i < reg.length; i++) {
    const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!; let dx = 0, dy = 0, dz = 0;
    for (let j = 0; j < 4; j++) {
      const w = bw[i * 4 + j]! / 255, b = bi[i * 4 + j]!; if (!w) continue;
      if (b < 4) { // the trunk and the neck
        const low = 1 - ss(1.27, 1.43, y), n = [0, -0.05, 0.1, 0.17][f]!; let sx = 0, sf = 0, sb = 0;
        if (f === 1) { sx = -0.12 * low; sf = -0.2 * low; sb = -0.12 * low; } else if (f === 2) { const q = bump(y, 1.33, 0.12); sx = 0.13 * q - 0.05 * bump(y, 1.07, 0.1); sf = look.body ? 0.3 * bump(y, 1.35, 0.09) - 0.05 * bump(y, 1.1, 0.09) : 0.05 * q - 0.05 * bump(y, 1.1, 0.09); sb = 0.22 * q; if (!look.body) sx += 0.05 * q; } else { const q = bump(y, 1.09, 0.17); sx = 0.17 * low + 0.27 * q; sf = 0.25 * low + 0.95 * q; sb = 0.2 * low + 0.12 * q; }
        const t = 1 - low; dx += w * x * (sx * k + n * t); dz += w * (z > 0 ? z * sf : z * sb) * k + w * (z + 0.018) * n * t; if (b < 3 && (reg[i] === 6 || reg[i] === 7)) dz -= w * Math.sign(z) * 0.0025; // the shirt stays under the jacket
      } else if (b === 4) dx += w * x * [0, -0.05, 0.02, 0.11][f]! * ss(1.655, 1.59, y) * k;
      else if (LIMB[b]) { const [e, s] = LIMB[b]!; a.fromArray(R[b]!); c.fromArray(R[e]!).sub(a).normalize(); v.set(x, y, z).sub(a); v.addScaledVector(c, -v.dot(c)); dx += w * v.x * s * k; dy += w * v.y * s * k; dz += w * v.z * s * k; }
    }
    pos[i * 3] = x + dx; pos[i * 3 + 1] = y + dy; pos[i * 3 + 2] = z + dz;
  }
}
const cache = new Map<string, THREE.BufferGeometry>();
const grown = new Map<string, Grown>(), Y0 = 1.668, Z0 = 0.002, HEAD = 1.13;
/** The hair on a man's face, grown out of the skin of his head. */
function facial(beard: number, stache: number, lod: 0 | 1): Grown {
  const key = beard + '.' + stache + '.' + lod, old = grown.get(key); if (old) return old; const l = meta.parts['m_head']![0], p = new Int16Array(data, base + l.pos, l.v * 3), reg = new Uint8Array(data, base + l.reg, l.v), q = new Float32Array(l.v * 3);
  for (let i = 0; i < l.v; i++) { q[i * 3] = (p[i * 3]! * meta.scale) / HEAD; q[i * 3 + 1] = (p[i * 3 + 1]! * meta.scale - Y0) / HEAD; q[i * 3 + 2] = (p[i * 3 + 2]! * meta.scale - Z0) / HEAD; }
  const g = grow({ pos: q, nor: new Int8Array(data, base + l.nor, l.v * 3), idx: new Uint16Array(data, base + l.idx, l.t * 3), v: l.v, t: l.t, ok: (i) => (reg[i]! & 127) === 0 }, beard, stache, lod === 1); grown.set(key, g); return g;
}
const combed = new Map<string, Locks>();
/** The hair of a head, combed over the under-layer of its style. */
function locks(style: number, woman: boolean, lod: 0 | 1 | 2, hat: boolean): Locks {
  const key = `${style}.${woman}.${lod}.${hat}`, old = combed.get(key); if (old) return old; const s = woman ? 'f' : 'm';
  const shell = (l: Lod) => { const p = new Int16Array(data, base + l.pos, l.v * 3), q = new Float32Array(l.v * 3); for (let i = 0; i < l.v; i++) { q[i * 3] = (p[i * 3]! * meta.scale) / HEAD; q[i * 3 + 1] = (p[i * 3 + 1]! * meta.scale - Y0) / HEAD; q[i * 3 + 2] = (p[i * 3 + 2]! * meta.scale - Z0) / HEAD; } return { pos: q, nor: new Int8Array(data, base + l.nor, l.v * 3), idx: new Uint16Array(data, base + l.idx, l.t * 3), v: l.v, t: l.t }; };
  const low = lod === 1 ? 1 : 0, h = meta.parts[`${s}_head`]![low], reg = new Uint8Array(data, base + h.reg, h.v), g = comb(shell(meta.parts[`${s}_hair${style}`]![low]), { ...shell(h), ok: (i) => (reg[i]! & 127) === 0 }, style, woman, lod, hat); combed.set(key, g); return g;
}
function geometry(look: Look, lod: 0 | 1, half = false): THREE.BufferGeometry {
  const s = look.body ? 'f' : 'm';
  // A hat sits on short hair, whatever the style, so that nothing sticks out of it.
  const hair = look.extra !== 3 ? look.hair : [0, 1, 1, 1, 4, 0, 6, 7, 1, 1, 1, 11, 12, 1, 14, 15, 1][look.hair] ?? 1;
  const names = [`${s}_head`, `${s}_hands`, `${s}_out${look.outfit}`, ...(hair ? [`${s}_hair${hair}`] : []), ...(look.extra ? [`x${look.extra}`] : [])];
  const beard = look.body ? 0 : look.beard, stache = look.body ? 0 : look.stache, hairy = beard + stache > 0; if (beard === 8) names.push('m_braid');
  const key = names.join() + beard + '.' + stache + lod + half + look.build + look.face + '.' + look.chin;
  const old = cache.get(key);
  if (old) return old;
  const L = names.map((n) => meta.parts[n]![lod]), curly = [3, 8].includes(hair) ? 128 : 255, K = hair ? locks(hair, !!look.body, half ? 2 : lod, look.extra === 3) : null, HI = hair ? 3 : -1, from = [0, 0]; // the head comes first, the hair fourth
  const G = hairy ? facial(beard, stache, lod) : null, nv = L.reduce((a, l) => a + l.v, 0) + (G?.v ?? 0) + (K?.v ?? 0), nt = L.reduce((a, l) => a + l.t, 0) + (G?.t ?? 0) + (K?.t ?? 0), tone = new Uint8Array(nv * 4), card = new Uint8Array(nv * 4), dir = new Int8Array(nv * 4);
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), reg = new Float32Array(nv), bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(nt * 3) : new Uint16Array(nt * 3);
  let v = 0, t = 0;
  for (const [li, l] of L.entries()) {
    if (li === HI) from[0] = v; // the under-layer lies a little lower than the hair on it
    const p = new Int16Array(data, base + l.pos, l.v * 3), n = new Int8Array(data, base + l.nor, l.v * 3), r = new Uint8Array(data, base + l.reg, l.v), ix = new Uint16Array(data, base + l.idx, l.t * 3);
    for (let i = 0; i < l.v * 3; i++) pos[v * 3 + i] = p[i]! * meta.scale - (li === HI ? (n[i]! / 127) * ([0, 0, 0, 0, 0, 0, 0, 0, 0, 0.0002, 0.0004, 0.0012, 0.0012, 0.0012][hair] || 0.0022) : 0);
    for (let i = 0; i < l.v; i++) { nor[(v + i) * 4] = n[i * 3]!; nor[(v + i) * 4 + 1] = n[i * 3 + 1]!; nor[(v + i) * 4 + 2] = n[i * 3 + 2]!; reg[v + i] = r[i]!; if (r[i] === 129) tone[(v + i) * 4 + 3] = curly; if (li === HI && shaved(hair, (p[i * 3]! * meta.scale) / HEAD, (p[i * 3 + 1]! * meta.scale - Y0) / HEAD, (p[i * 3 + 2]! * meta.scale - Z0) / HEAD)) { reg[v + i] = 128; tone[(v + i) * 4 + 3] = 0; } }
    bi.set(new Uint8Array(data, base + l.bi, l.v * 4), v * 4);
    bw.set(new Uint8Array(data, base + l.bw, l.v * 4), v * 4);
    for (let i = 0; i < l.t * 3; i++) idx[t + i] = ix[i]! + v;
    v += l.v; t += l.t * 3;
  }
  if (G) {
    for (let i = 0; i < v; i++) if (reg[i] === 128) tone[i * 4 + 1] = Math.round(255 * shade(beard, stache, pos[i * 3]! / HEAD, (pos[i * 3 + 1]! - Y0) / HEAD, (pos[i * 3 + 2]! - Z0) / HEAD)); // the roots darken the skin
    for (let i = 0; i < G.v; i++) { const o = v + i; pos[o * 3] = G.pos[i * 3]! * HEAD; pos[o * 3 + 1] = G.pos[i * 3 + 1]! * HEAD + Y0; pos[o * 3 + 2] = G.pos[i * 3 + 2]! * HEAD + Z0; for (let j = 0; j < 3; j++) { nor[o * 4 + j] = G.nor[i * 3 + j]!; tone[o * 4 + j] = G.tone[i * 3 + j]!; } reg[o] = 129; const w = Math.round(255 * Math.min(1, Math.max(0, (G.low[i]! * HEAD + Y0 - 1.5) / 0.07))); bi[o * 4] = 4; bi[o * 4 + 1] = 3; bw[o * 4] = w; bw[o * 4 + 1] = 255 - w; }
    for (let i = 0; i < G.idx.length; i++) idx[t + i] = G.idx[i]! + v; v += G.v; t += G.idx.length;
  }
  if (K) {
    for (let i = 0; i < v; i++) if (reg[i] === 128) tone[i * 4 + 1] = Math.max(tone[i * 4 + 1]!, Math.round((shaved(hair, 0, 0, 0) ? 150 : 200) * scalp(hair, !!look.body, pos[i * 3]! / HEAD, (pos[i * 3 + 1]! - Y0) / HEAD, (pos[i * 3 + 2]! - Z0) / HEAD)));
    pos.set(K.pos, v * 3); for (let i = 0; i < K.v; i++) { const o = v + i, from0 = (i >= K.skin ? from[1]! : from[0]!) + K.src[i]!; pos[o * 3] = K.pos[i * 3]! * HEAD; pos[o * 3 + 1] = K.pos[i * 3 + 1]! * HEAD + Y0; pos[o * 3 + 2] = K.pos[i * 3 + 2]! * HEAD + Z0; for (let j = 0; j < 3; j++) nor[o * 4 + j] = K.nor[i * 3 + j]!; for (let j = 0; j < 4; j++) { bi[o * 4 + j] = bi[from0 * 4 + j]!; bw[o * 4 + j] = bw[from0 * 4 + j]!; } reg[o] = 129; }
    tone.set(K.tone, v * 4); card.set(K.card, v * 4); dir.set(K.dir, v * 4); for (let i = 0; i < K.idx.length; i++) idx[t + i] = K.idx[i]! + v; v += K.v; t += K.idx.length;
  }
  reface(look.face, look.chin, !!look.body, pos, nor, reg, (i) => { let w = 0; for (let j = 0; j < 4; j++) if (bi[i * 4 + j] === 4) w += bw[i * 4 + j]! / 255; return w; });
  if (look.build) shape(look, pos, bi, bw, reg);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('reg', new THREE.BufferAttribute(reg, 1));
  g.setAttribute('aHair', new THREE.BufferAttribute(tone, 4, true));
  g.setAttribute('aCard', new THREE.BufferAttribute(card, 4, true)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(bi, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(bw, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
  if (lod || half) { cache.set(key, g); if (cache.size > 140) cache.delete(cache.keys().next().value!); } // the full one belongs to the player alone and goes when the look changes
  return g;
}

//               skin hair white iris lip main shirt tie trous shoe brow metal lens hat lapel pupil
const ROUGH = [0.56, 0.5, 0.12, 0.15, 0.4, 0.72, 0.8, 0.45, 0.8, 0.3, 0.7, 0.25, 0.08, 0.85, 0.62, 0.08, 0.5];
const col = (h: string) => new THREE.Color(h);
export type Uniform = 'player' | 'dealer' | 'guard';
function palette(look: Look, kind: Uniform): THREE.Color[] {
  const skin = col(SKINS[look.skin]!), hair = col(HAIR_COLORS[look.hairColor]!), main = col(kind !== 'player' ? (kind === 'guard' ? '#0c0d11' : '#15161c') : COLORS[look.color]!);
  const light = main.r * 0.3 + main.g * 0.6 + main.b * 0.1 > 0.45;
  const lip = skin.clone().lerp(col(look.body ? '#a3283c' : '#96483f'), look.body ? 0.62 : 0.34);
  const accents = ['#8f1d2c', '#1e3f78', '#c58b1b', '#5a2a78', '#0f4c3a', '#23252e'];
  const suit = look.outfit === 0;
  return [
    skin, hair, col('#f3efe9'), col(look.skin > 3 ? '#3a2114' : ['#4a6d8c', '#5a3d22', '#4d6b3c'][(look.hairColor + look.color) % 3]!), lip,
    main, kind !== 'player' ? col('#f5f3ee') : look.outfit === 2 ? main : col(look.color % 3 === 1 ? '#dfe8f3' : '#f5f3ee'),
    col(kind === 'dealer' ? '#a5182a' : kind === 'guard' ? '#08080a' : accents[look.color % accents.length]!),
    suit ? main : light ? col('#2b3140') : col(look.color % 2 ? '#23262f' : '#3a3f4b'), col(look.color % 3 ? '#17120f' : '#3b2114'),
    hair.clone().lerp(col('#1a120d'), 0.35), look.extra === 2 ? col('#1c1c1f') : col('#8d6b2c'), col('#0b0d12'), main.clone().multiplyScalar(0.55), main.clone().multiplyScalar(light ? 0.8 : 0.62), col('#050505'), skin.clone().lerp(col('#4a1512'), 0.75),
  ];
}

const REST_L = new THREE.Vector3(Math.sin(0.66323), -Math.cos(0.66323), 0), REST_R = new THREE.Vector3(-REST_L.x, REST_L.y, 0);
const PALM_L = new THREE.Vector3(-Math.cos(0.66323), -Math.sin(0.66323), 0), PALM_R = new THREE.Vector3(-PALM_L.x, PALM_L.y, 0);
const DOWN = new THREE.Vector3(0, -1, 0), FWD = new THREE.Vector3(0, 0, 1);
const [B_HIPS, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_ARM_L, B_FORE_L, B_HAND_L, B_ARM_R, B_FORE_R, B_HAND_R, B_TH_L, B_SH_L, B_FT_L, B_TH_R, B_SH_R, B_FT_R] = Array.from({ length: 17 }, (_, i) => i) as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler();

const ss1 = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const dusts = new Map<number, THREE.Vector3[]>();
/** Points on the skin between the nose and the lip, in the head's space. */
function dustOn(look: Look) {
  const kd = look.body + look.face * 2 + look.chin * 100, old = dusts.get(kd); if (old) return old; const l = meta.parts[look.body ? 'f_head' : 'm_head']![0], p = Float32Array.from(new Int16Array(data, base + l.pos, l.v * 3), (q) => q * meta.scale), ix = new Uint16Array(data, base + l.idx, l.t * 3), h = meta.rest[look.body ? 'f' : 'm'][B_HEAD]!, k = 1, out: THREE.Vector3[] = [], tri: THREE.Triangle[] = []; reface(look.face, look.chin, !!look.body, p, null, new Uint8Array(data, base + l.reg, l.v), () => 1);
  const at = (i: number) => new THREE.Vector3(p[i * 3]! * k, p[i * 3 + 1]! * k, p[i * 3 + 2]! * k); for (let i = 0; i < l.t; i++) { const t = new THREE.Triangle(at(ix[i * 3]!), at(ix[i * 3 + 1]!), at(ix[i * 3 + 2]!)), z = Math.max(t.a.z, t.b.z, t.c.z), y0 = Math.min(t.a.y, t.b.y, t.c.y), y1 = Math.max(t.a.y, t.b.y, t.c.y); if (z > 0.05 && y1 > 1.60 && y0 < 1.64 && Math.min(Math.abs(t.a.x), Math.abs(t.b.x)) < 0.03) tri.push(t); }
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), ray = new THREE.Ray(), hit = new THREE.Vector3(), best = new THREE.Vector3();
  for (let i = 0; i < 70; i++) { const side = i % 5 < 3 ? 1 : -1, x = side * 0.0085 + (r() + r() - 1) * 0.0085, y = 1.6265 - r() * r() * 0.017; ray.origin.set(x, y, 1); ray.direction.set(0, 0, -1); let z = -9; for (const t of tri) if (ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.z > z) { z = hit.z; best.copy(hit); } if (z > 0) out.push(best.clone().sub(new THREE.Vector3(h[0], h[1], h[2]))); }
  dusts.set(kd, out); return out;
}
/** Single hairs drawn on combed hair: light and dark lines that run down from the crown, or small curls. */
const STRANDS = `float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.), f * f * (3. - 2. * f)); }
float strands(vec3 p, float kind) {
  if (kind < .7) { vec3 q = p * 330. + sin(p.yzx * 210.) * 1.6; float c = sin(q.x) * sin(q.y) * sin(q.z) + .5 * sin(q.x * 2.1 + 1.) * sin(q.y * 2.3) * sin(q.z * 1.9 + 2.); return 1. + c * .55 * (1. - smoothstep(.4, 1.6, fwidth(q.x) + fwidth(q.y))); }
  float a = atan(p.x, p.z + .03) + sin(p.y * 38. + p.x * 20.) * .02, r = length(p.xz) + .02, u = a * 95. , v = a * 34., w = fwidth(p.x) + fwidth(p.z), f1 = 1. - smoothstep(.5, 1.4, w * 95. / r), f2 = 1. - smoothstep(.5, 1.4, w * 34. / r);
  return 1. + (n1(u + p.y * 9.) - .5) * .75 * f1 + (n1(v + 7.) - .5) * .5 * f2 + (n1(a * 9. + 3.) - .5) * .18;
}`;
/** The hairs on a strip: how much of the point is covered, and a number that is the same along one hair. The hairs end at different places and get thinner towards their tips. */
const CARD = `vec2 hairs(vec4 c) {
  float n = floor(c.w * 15.94 + .5), sd = floor(c.z * 255. + .5), x = c.x * n + sin(c.y * 5. + sd) * .55 * c.y * step(.001, c.y), i = floor(x), f = abs(fract(x) - .5) * 2., h = h1(i * 1.37 + sd * 7.13), end = .62 + .38 * h, w = .92 * (1. - smoothstep(.35, 1., c.y / end) * .95), px = fwidth(x) * 2.;
  float a = clamp((w - f) / max(px, .03) + .5, 0., 1.); a = mix(a, w * 1.15, smoothstep(.9, 2.2, px)); if (c.y > end || x < 0. || x > n) a = 0.; return vec2(a, mix(h, .5, smoothstep(1., 2.5, px)));
}`;
/** Red veins that grow over the white of the eye from its edge towards the iris. `n` is the direction from the middle of the eyeball. */
const VEINS = `vec4 veins(vec3 n) {
  float th = acos(clamp(n.z, -1., 1.)), ph = atan(n.y, n.x), a = 0.;
  for (int i = 0; i < 2; i++) {
    float f = float(i), k = i == 0 ? 9. : 14.;
    float c = ph * k / 6.28318 + f * .37 + sin(th * 11. + f * 2.3) * .20 + sin(th * 27. + f * 1.1 + floor(ph * 2.)) * .09, id = mod(floor(c), k), r = fract(sin(id * 12.99 + f * 78.2) * 43758.55);
    float w = (i == 0 ? .19 : .15) * smoothstep(.30, .95, th), d = abs(fract(c) - .5), aa = fwidth(c) * .55 + .01;
    a = max(a, (1. - smoothstep(w - aa, w + aa, d)) * smoothstep(.57 + r * .14, .63 + r * .14, th));
  }
  float pink = smoothstep(.95, 1.35, th) * .16;
  return vec4(mix(vec3(.80, .16, .15), vec3(.70, .004, .012), a), max(a, pink));
}`;
export type Pose = 'stand' | 'walk' | 'sit' | 'dealer';
/** One character: a skinned mesh, a cheap version of it for far away, and its movements. */
export class Person {
  root = new THREE.Group(); /** Hands held together in front, as guards stand. */ folded = false;
  look: Look;
  pose: Pose = 'stand';
  /** Seat height, table height and how far the table's edge is, for resting the hands. */
  sit = { seat: 0.66, table: 0.93, reach: 0.46 };
  speed = 0;
  headYaw = 0; headPitch = 0;
  private bones: THREE.Bone[] = [];
  private hi!: THREE.SkinnedMesh; private lo!: THREE.SkinnedMesh;
  private mat: THREE.MeshStandardMaterial;
  private u = { near: { value: true }, fit: { value: 0 }, woman: { value: false }, pal: { value: [] as THREE.Color[] }, noHead: { value: 0 }, jaw: { value: 0 }, puck: { value: 0 }, grip: { value: 0 }, fist: { value: new THREE.Vector4() }, handL: { value: new THREE.Vector3() }, red: { value: 0 } };
  private t = Math.random() * 10;
  private phase = 0;
  private blend = 0; // 0 standing, 1 sitting
  private yaw = 0; private pitch = 0;
  private blink = 2 + Math.random() * 4;
  private shut = false;
  private reachT = 0; private reachD = 0; private reachP = new THREE.Vector3();
  private cheerT = 0;
  drink: DrinkShow | null = null; smoke: SmokeShow | null = null; /** Where the ashtray stands when this character sits. */ tray: Tray | null = null; near = true;
  private em: Emote | null = null; private emT = 0; private onEm: (n: number) => void = () => {}; private emN = 0;
  line: LineShow | null = null; private red = false; private redLeft = 0; private dust: THREE.InstancedMesh | null = null;
  constructor(look: Look, private kind: Uniform = 'player', /** The player's own character has all its hair; others have half, in wider strips. */ private fine = false) {
    this.look = look;
    this.mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0 });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms['uPal'] = this.u.pal; s.uniforms['uNoHead'] = this.u.noHead; s.uniforms['uRed'] = this.u.red; s.uniforms['uJaw'] = this.u.jaw; s.uniforms['uPuck'] = this.u.puck; s.uniforms['uGrip'] = this.u.grip; s.uniforms['uFist'] = this.u.fist; s.uniforms['uHandL'] = this.u.handL; s.uniforms['uFit'] = this.u.fit; s.uniforms['uNear'] = this.u.near; s.uniforms['uWoman'] = this.u.woman;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nconst vec3 HC = vec3(0., 1.668, .002); const float HS = 1.13; const vec3 FING = vec3(${REST_L.x}, ${REST_L.y}, 0.), PALM = vec3(${PALM_L.x}, ${PALM_L.y}, 0.);\nattribute float reg; attribute vec4 aHair, aCard, aDir; varying float vReg; varying vec4 vCard; varying vec3 vDir; uniform vec3 uPal[17]; uniform float uNoHead, uJaw, uPuck, uGrip; uniform vec3 uHandL; uniform vec4 uFist; varying vec3 vPal; varying vec4 vLoc; varying vec3 vMou; varying float vRo; varying float vSkin; varying vec4 vEye;\nconst float RO[17] = float[17](${ROUGH.map((r) => r.toFixed(2)).join()});
// Closes the hand: the fingers roll in from the knuckles, the thumb comes over them. uFist: the left hand's three fingers and its index, then the right one's.
void fist(vec3 at, inout vec3 v, inout vec3 n) {
 float side = at.x > 0. ? 1. : -1.; vec2 F = side > 0. ? uFist.xy : uFist.zw; if (F.x + F.y < .004 || reg > 127.5) return; vec3 p = vec3(at.x * side, at.yz) - uHandL; float al = dot(p, FING), pa = dot(p, PALM); if (al < .03 || al > .21 || abs(pa) > .06 || abs(p.z) > .09) return;
 bool thumb = p.z > .045 - max(0., al - .06) * .1 && al < .125; vec3 q = p, m = vec3(n.x * side, n.yz);
 if (thumb) { vec2 d = vec2(al - .042, p.z - .034); float g = smoothstep(.0, .035, length(d) * step(0., d.x + d.y)), a = 1.15 * F.x * g, s = sin(a), o = cos(a); q = FING * (.042 + d.x * o + d.y * s) + PALM * (pa + .023 * F.x * g); q.z = .034 - d.x * s + d.y * o; float nf = dot(m, FING); m = FING * (nf * o + m.z * s) + PALM * dot(m, PALM) + vec3(0., 0., m.z * o - nf * s); }
 else if (al > .078) { float c = p.z > .0187 ? F.y : F.x, u = al - .078, a = min(u / .026, 4.1) * c, R = .026 / max(c, .001), s = sin(a), o = cos(a); float x = .078 + (c > .002 ? R * s : u) - pa * s, y = (c > .002 ? R * (1. - o) : 0.) + pa * o; q = FING * x + PALM * y; q.z = p.z * (1. - .06 * c); float nf = dot(m, FING), np = dot(m, PALM); m = FING * (nf * o - np * s) + PALM * (nf * s + np * o) + vec3(0., 0., m.z); }
 v = q + uHandL; v.x *= side; n = vec3(m.x * side, m.yz);
}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n { vec3 v0 = position; fist(position, v0, objectNormal); }`)
        // The mouth: what is below the line between the lips goes down with the jaw. The thin dark strip on that line is stretched into the opening.
        .replace('#include <begin_vertex>', `#include <begin_vertex>
 { vec3 n0 = normal; fist(position, transformed, n0); }
 // Something thin is held between the index and the middle finger: they open from the knuckles, just as far as it is thick.
 if (uGrip > 0. && reg < 127.5 && position.x > 0.) { vec3 p = position - uHandL; float al = dot(p, FING), k = max(0., al - .074) / .034; if (k > 0. && al < .19 && abs(dot(p, PALM)) < .034 && abs(p.z) < .05) transformed.z += (p.z > .0187 * (1. + .1 * k) ? .55 : -.45) * uGrip * k; }
 // Lips drawn together and forward.
 if (uPuck > 0. && reg > 127.5) { vec3 q = (position - HC) / HS; float w = exp(-pow(q.x / .034, 2.) - pow((q.y + .0605) / .02, 2.)) * smoothstep(.02, .07, q.z) * uPuck; transformed.x -= position.x * .46 * w; transformed.y += (q.y + .0605) * HS * .3 * w; transformed.z += .0095 * w; }
 vMou = vec3(0.); if (uJaw > 0. && reg > 127.5) { vec3 q = (position - HC) / HS; float u = abs(q.x) / .0232, below = -.0605 + .0022 * min(u * u, 1.44) - q.y, lo = step(0., below) * (1. - aHair.z), at = max(0., 1. - u * u), wide = exp(-pow(q.x / .05, 2.)) * smoothstep(-.02, .05, q.z);
  float k = lo * mix(pow(at, .6), wide, smoothstep(.002, .034, below)) * smoothstep(-.17, -.115, q.y); vMou = vec3(lo, step(abs(below), .006) * step(u, .97) * step(.03, q.z), float(int(reg - 128. + .5) == 16)); transformed.y -= k * uJaw; transformed.z -= k * uJaw * .28; if (reg < 128.5) transformed.z -= smoothstep(1.1, .8, u) * smoothstep(.012, .007, abs(below - .002)) * step(.03, q.z) * min(uJaw * .4, .006); } // the skin behind the lips stays behind them`)
        .replace('#include <project_vertex>', `float hd = step(127.5, reg); int ri = int(reg - hd * 128. + .5); vPal = mix(uPal[ri], uPal[1] * .5 + uPal[0] * .06, aHair.y) * (aHair.x > 0. ? aHair.x * 1.5 : 1.); vRo = aHair.x > 0. ? .85 : aHair.w > 0. ? .97 : mix(RO[ri], .8, aHair.y); vSkin = ri == 0 ? 1. - aHair.y : 0.; vEye = vec4(normal, ri == 2 ? 1. : 0.); vLoc = vec4(position - HC, aHair.w); vCard = aCard; vReg = reg; vDir = vec3(0.); if (aCard.w > 0.) vDir = normalMatrix * (bindMatrixInverse * (skinMatrix * (bindMatrix * vec4(aDir.xyz, 0.)))).xyz;\n if (hd * uNoHead > .5) transformed = vec3(0., -9., 0.);\n#include <project_vertex>`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec4 vCard; varying vec3 vDir; varying vec3 vPal; varying vec4 vLoc; varying float vRo; varying float vSkin; varying vec4 vEye; uniform float uRed, uJaw; varying vec3 vMou;
${VEINS}
${STRANDS}
${CARD}
#define CLOTHES
varying float vReg; uniform int uFit; uniform bool uWoman, uNear; uniform vec3 uHandL, uPal[17]; vec3 cl; int mi;
${CLOTH}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vPal; vec3 pal = vPal; float hs = .5; cl = vec3(0., 1., 0.); mi = int(vReg + .5); if (mi == 5 || mi == 8 || mi == 14) { diffuseColor.rgb += .02; pal += .055; } if (uNear && mi >= 5 && mi <= 14) { cl = cloth(vLoc.xyz + vec3(0., 1.668, .002), mi, uFit, uHandL, uWoman); if (cl.z > 1.5) diffuseColor.rgb = pal = uPal[6]; else if (cl.z > .5) diffuseColor.rgb = pal = uFit == 2 ? vec3(.75, .72, .66) : mix(uPal[5] * .4 + .035, uPal[6] * .8, mi == 6 ? 1. : 0.); diffuseColor.rgb *= cl.y; pal *= cl.y; } if (vLoc.w > .3) { float k = strands(vLoc.xyz, vLoc.w) * .5; diffuseColor.rgb *= k; pal *= k; } if (vCard.w > 0.) { vec2 k = hairs(vCard); if (k.x < .5) discard; hs = k.y; float m = (.62 + .7 * k.y) * mix(.62, 1., smoothstep(0., .4, vCard.y)); diffuseColor.rgb *= m; pal *= m; } float mu = abs(vLoc.x) / .0262; if (uJaw > .001 && vMou.y > .5 && vMou.x > .01 && vMou.x < .99 && (vMou.z > .5 || (mu < .9 && vMou.x < .86 && -.0605 + .0022 * mu * mu - vLoc.y / 1.13 < .0012))) { diffuseColor.rgb = pal = vMou.x < .27 * smoothstep(.005, .016, uJaw) ? vec3(.86, .83, .77) : mix(vec3(.045, .008, .01), vec3(.42, .09, .09), smoothstep(.6, .8, vMou.x)); } if (uRed > .5 && vEye.w > .99) { vec4 v = veins(normalize(vEye.xyz)); diffuseColor.rgb = pal = mix(pal, v.rgb, v.a); }')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cl.z > .5 && cl.z < 1.5 ? .3 : vRo;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (uNear && mi >= 5 && mi <= 14) normal = tilt(-vViewPosition, normal, cl.x);')
        // Hair shines in bands across its length: one the colour of the light, one the colour of the hair.
        .replace('#include <opaque_fragment>', `if (vCard.w > 0.) { vec3 T = normalize(vDir), V = normalize(vViewPosition), Nn = normalize(vNormal), H = normalize(V + normalize((viewMatrix * vec4(.15, 1., .25, 0.)).xyz)); float a = dot(normalize(T + Nn * (.10 + (hs - .5) * .3)), H), b = dot(normalize(T - Nn * (.12 - (hs - .5) * .3)), H); vec3 li = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(.012)); outgoingLight += min(li, vec3(1.5)) * (vec3(.10) * pow(max(0., 1. - a * a), 45.) + (vPal * .38 + .01) * pow(max(0., 1. - b * b), 9.)) * smoothstep(.0, .35, vCard.y) * smoothstep(1.05, .55, vCard.y); }
#include <opaque_fragment>`)
        // Light passes a little through skin, and cloth is brighter at a grazing angle.
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n float rim = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.);\n totalEmissiveRadiance += pal * mix(vec3(.10), vec3(.16, .055, .035) + .10, vSkin) * (.25 + rim * 1.4);`);
    };
    this.mat.customProgramCacheKey = () => 'person';
    this.build();
  }
  private build() {
    const rest = meta.rest[this.look.body ? 'f' : 'm'];
    if (this.fine && this.hi && this.hi !== this.lo) this.hi.geometry.dispose(); this.root.clear();
    this.bones = rest.map((_, i) => { const b = new THREE.Bone(); b.name = meta.bones[i]!; return b; });
    rest.forEach((p, i) => {
      const pi = meta.parent[i]!;
      const o = pi >= 0 ? rest[pi]! : [0, 0, 0];
      this.bones[i]!.position.set(p[0] - o[0]!, p[1] - o[1]!, p[2] - o[2]!);
      if (pi >= 0) this.bones[pi]!.add(this.bones[i]!);
    });
    this.root.add(this.bones[0]!); this.u.handL.value.fromArray(rest[B_HAND_L]!); this.u.fit.value = this.look.outfit; this.u.woman.value = !!this.look.body;
    this.bones[0]!.updateMatrixWorld(true);
    const inv = rest.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    const sk = new THREE.Skeleton(this.bones, inv);
    this.paint();
    const make = (l: 0 | 1) => { const m = new THREE.SkinnedMesh(geometry(this.look, l, !l && !this.fine), this.mat); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = true; this.root.add(m); return m; };
    this.lo = make(1); this.full = () => { this.hi = make(0); this.hi.receiveShadow = true; this.full = null; }; if (this.far) this.hi = this.lo; else { this.full(); this.lo.visible = false; } // the detailed one is made when somebody comes close
    if (this.line) this.root.add(this.line.root); if (this.smoke) this.holdSmoke(); if (this.drink) this.root.add(this.drink.root); if (this.dust) { this.dust = null; this.powder(true); }
  }
  setLook(l: Look) { this.look = l; const no = this.u.noHead.value; this.build(); this.u.noHead.value = no; }
  setLod(far: boolean) { this.far = far; this.u.near.value = !far; if (!far && this.full) this.full(); if (this.hi !== this.lo) this.hi.visible = !far; this.lo.visible = far || this.hi === this.lo; }
  private far = false; private full: (() => void) | null = null;
  /** In first person the camera is inside the head, so the head isn't drawn. */
  hideHead(on: boolean) { this.u.noHead.value = on ? 1 : 0; if (this.dust) this.dust.visible = !on; }
  /** The right hand goes to a point in the world and comes back. */
  reach(p: THREE.Vector3, seconds = 0.9) { this.reachP.copy(p); this.reachD = this.reachT = seconds; }
  cheer() { this.cheerT = 1.8; }
  eyePoint(out: THREE.Vector3) { return out.set(0, 0.108, 0.10).applyMatrix4(this.bones[B_HEAD]!.matrixWorld); }
  headTop(out: THREE.Vector3) { return out.set(0, 0.34, 0).applyMatrix4(this.bones[B_HEAD]!.matrixWorld); }
  /** Starts the scene of a line, `start` seconds into it. */
  startLine(start: number, spot: Spot, bare: boolean, beat: (n: 'chop' | 'sniff') => void) {
    if (this.line && start > this.line.t - 3) { if (Math.abs(this.line.t - start) > 0.6) this.line.t = start; return; }
    if (this.line) { this.redLeft = this.red ? LINE_END - this.line.t : 0; this.line.dispose(); } // another one, while the eyes are still red from the last
    this.line = new LineShow(start, spot, bare, (n, f) => this.fit(n, f), beat); this.root.add(this.line.root);
  }
  stopLine() { this.redLeft = 0; if (!this.line) return; this.line.dispose(); this.line = null; this.powder(false); if (this.red) { this.red = false; this.paint(); } }
  get lining() { return !!this.line && this.line.t < LINE_S - 0.3; }
  /** `ago`: seconds since it was lit, tipped into the ashtray and drawn on; 0 for not yet. */
  setSmoke(kind: number, ago: number, ash: number, puff: number, beat: (n: 'light' | 'ash') => void) {
    let s = this.smoke; if (s && (s.kind !== kind || s.end >= 0)) { s.dispose(); s = this.smoke = null; }
    if (!s) { s = this.smoke = new SmokeShow(kind, ago < 1 ? 0 : ago, 0, -99, SMOKE_MS[kind]!, beat); this.holdSmoke(); } else if (Math.abs(s.t - ago) > 1.5) s.t = ago;
    const a = ash ? s.t - ash : 0, p = puff ? s.t - puff : -99; if (Math.abs(a - s.ashAt) > 0.9) s.ashAt = a > 0 ? a : 0; if (Math.abs(p - s.puffAt) > 0.9) s.puffAt = p;
  }
  /** `ago` and `sip`: seconds since it was poured and since the last sip. */
  setDrink(kind: number, ago: number, sips: number, sip: number, beat: (n: 'gulp' | 'slam' | 'clink') => void) {
    let d = this.drink; if (d && (d.kind !== kind || d.end >= 0 || ago < d.t - 1)) { d.dispose(); d = this.drink = null; }
    if (!d) { if (ago < 0.6) ago = 0; d = this.drink = new DrinkShow(kind, ago, sips, sips > 1 ? ago - sip : 0, beat); this.root.add(d.root); return; }
    if (sips !== d.sips) { d.sips = sips; d.sipAt = d.t - (sip < 0.6 ? 0 : sip); }
  }
  endDrink() { if (this.drink && this.drink.end < 0) this.drink.end = 0; }
  /** Puts the glass where it is now, and the right hand around it. */
  private drinkHand(d: DrinkShow, T: THREE.Vector3, P: THREE.Vector3, F: THREE.Vector3, N: THREE.Vector3, sit: number) {
    const seat = sit > 0.5 && this.tray, s = d.size, g = d.root, base = new THREE.Vector3(), lift = d.lift, a = d.angle, stand = !seat;
    if (seat) base.set(-seat.x, seat.y, seat.z + 0.01); else base.set(-0.2, 1.06, 0.33);
    const lip = this.inRoot(0, 0.031, 0.125, new THREE.Vector3()), fwd = this.inRoot(0, 0.031, 1.125, new THREE.Vector3()).sub(lip).normalize(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, fwd).normalize(); fwd.crossVectors(side, up);
    const ax = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, -Math.sin(a)), p = up.clone().multiplyScalar(-Math.sin(a)).addScaledVector(fwd, -Math.cos(a)), top = lip.clone().addScaledVector(p, -s.r * 0.95).addScaledVector(fwd, 0.004), low = top.addScaledVector(ax, -s.h);
    base.lerp(low, lift); base.y += Math.sin(Math.min(1, lift) * Math.PI) * 0.03; g.position.copy(base); g.quaternion.setFromUnitVectors(v1.set(0, 1, 0), v2.set(0, 1, 0).lerp(ax, lift).normalize());
    const k = d.hold(stand); if (k <= 0) return; const u = v2.clone(), mid = base.clone().addScaledVector(u, s.h * (d.kind === 1 ? 0.42 : 0.5)), n = new THREE.Vector3(0.8, 0, -0.35).lerp(new THREE.Vector3(0.75, 0, -0.65), lift), f = new THREE.Vector3(0.3, -0.05, 0.95).lerp(new THREE.Vector3(0.6, 0.5, 0.55), lift); f.normalize(); n.addScaledVector(f, -n.dot(f)).normalize();
    const w = mid.addScaledVector(f, -0.088).addScaledVector(n, -s.r - 0.018); T.lerp(this.toChest(w), k); F.lerp(this.toChest(f, true), k); N.lerp(this.toChest(n, true), k); P.lerp(this.toChest(new THREE.Vector3(-0.9, -0.9, -0.1), true), k);
  }
  endSmoke() { if (this.smoke && this.smoke.end < 0) this.smoke.end = 0; }
  private holdSmoke() { const s = this.smoke!; this.root.add(s.root); s.stick.position.copy(REST_L).multiplyScalar(HOLD.f); s.stick.position.z += HOLD.s[s.kind]!; s.stick.quaternion.setFromUnitVectors(v1.set(0, 1, 0), v2.copy(PALM_L).negate()); this.bones[B_HAND_L]!.add(s.stick); }
  /** The right arm alone, in this player's sleeve. In its own space +x runs along the fingers, +y out of the palm, and the fingertips are at 0. */
  armMesh() {
    const g = geometry(this.look, 0, true), P = g.attributes['position']!.array as Float32Array, B = g.attributes['skinIndex']!.array as Uint8Array, W = g.attributes['skinWeight']!.array as Uint8Array, I = g.index!.array, R = meta.rest[this.look.body ? 'f' : 'm'], o = new THREE.Vector3().fromArray(R[B_HAND_R]!).addScaledVector(REST_R, 0.142).addScaledVector(PALM_R, 0.022), zz = new THREE.Vector3().crossVectors(REST_R, PALM_R), own = (i: number) => { let w = 0; for (let j = 0; j < 4; j++) { const b = B[i * 4 + j]!; if (b === B_ARM_R || b === B_FORE_R || b === B_HAND_R) w += W[i * 4 + j]!; } return w > 128; };
    const idx: number[] = []; for (let i = 0; i < I.length; i += 3) if (own(I[i]!) && own(I[i + 1]!) && own(I[i + 2]!)) idx.push(I[i]!, I[i + 1]!, I[i + 2]!);
    const map = new Map<number, number>(), pos: number[] = [], nor: number[] = [], reg: number[] = [], N = g.attributes['normal']!, G = g.attributes['reg']!, out: number[] = [];
    for (const i of idx) { let k = map.get(i); if (k === undefined) { k = map.size; map.set(i, k); v1.set(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!).sub(o); const far = v1.dot(REST_R); pos.push(far < -0.36 ? -0.36 + (far + 0.36) * 3 : far, v1.dot(PALM_R), v1.dot(zz)); /* the sleeve goes on out of the picture */ v1.set(N.getX(i), N.getY(i), N.getZ(i)); nor.push(v1.dot(REST_R), v1.dot(PALM_R), v1.dot(zz)); reg.push(G.getX(i)); } out.push(k); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setAttribute('reg', new THREE.Float32BufferAttribute(reg, 1)); q.setIndex(out); const m = new THREE.Mesh(q, this.mat); m.frustumCulled = false; return m;
  }
  /** How loud this person is in the call now, 0 to 1. */
  talk = 0; private said = 0;
  private folP = new THREE.Vector3(); private folT = 0; private folK = 0;
  /** The right hand goes to a point in the casino, for as long as this is called. */
  follow(p: THREE.Vector3) { this.folP.copy(p); this.folT = 0.06; }
  /** How far a player who dances has stepped back from the chair. */
  private off = 0;
  get dancing() { return !!this.em && !!DANCES[this.em]; }
  /** Where this person stands on the floor, also while dancing behind the chair. */
  floor(out: THREE.Vector3) { const r = this.root.rotation.y, d = this.pose === 'sit' ? 0.56 * this.off : 0; return out.set(this.root.position.x - Math.sin(r) * d, 0, this.root.position.z - Math.cos(r) * d); }
  /** A gesture. `beat` is called at each clap or knock. */
  emote(e: Emote, beat: (n: number) => void = () => {}) { if (e === 'cheer') return this.cheer(); this.em = e; this.emT = 0; this.emN = 0; this.onEm = beat; }
  private inRoot(x: number, y: number, z: number, out: THREE.Vector3) { const h = this.bones[B_HEAD]!; h.updateWorldMatrix(true, false); return this.root.worldToLocal(out.set(x, y, z).applyMatrix4(h.matrixWorld)); }
  /** The nostrils, in the character's own space. */
  nose(out: THREE.Vector3) { this.root.updateWorldMatrix(true, false); this.bones[B_HEAD]!.updateWorldMatrix(true, false); return this.root.worldToLocal(out.set(0, 0.052 + noseOf(this.look.face)[0], 0.122 + noseOf(this.look.face)[1]).applyMatrix4(this.bones[B_HEAD]!.matrixWorld)); }
  /** How far to move the hips back, bend the back and bend the neck so that the nostrils reach a point. */
  private fit(to: THREE.Vector3, face: number): Fit {
    const r = meta.rest[this.look.body ? 'f' : 'm'], sit = this.pose === 'sit', y0 = sit ? this.sit.seat + 0.105 : 0.95, o = (a: number, b: number) => [r[a]![1] - r[b]![1], r[a]![2] - r[b]![2]] as const;
    const S = o(B_SPINE, B_HIPS), C = o(B_CHEST, B_SPINE), K = o(B_NECK, B_CHEST), H = o(B_HEAD, B_NECK), rot = (v: readonly [number, number], a: number) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)] as const;
    const cost = (s: number, l: number, n: number) => { let y = y0 + S[0], z = S[1] - s; for (const [v, a] of [[C, l * 0.6], [K, l], [H, l + n * 0.45], [[0.052 + noseOf(this.look.face)[0], 0.122 + noseOf(this.look.face)[1]] as const, l + n]] as const) { const q = rot(v, a); y += q[0]; z += q[1]; } return (y - to.y) ** 2 + (z - to.z) ** 2 + 0.004 * (l + n - face) ** 2 + 0.02 * s * s; };
    let b: [number, number, number] = [0.05, 0.8, 0.2], c = cost(...b); for (let d = 0.2; d > 0.002; d *= 0.72) for (let k = 0; k < 3; k++) for (const [i, e] of [[0, 0.4], [1, 1], [2, 1]] as const) for (const g of [-1, 1]) { const q = [...b] as [number, number, number]; q[i] += g * d * e; if (q[0] < 0 || q[0] > 0.24 || q[1] > 1.35 || q[2] < -0.5 || q[2] > 0.75) continue; const v = cost(...q); if (v < c) { c = v; b = q; } }
    return { slide: b[0], lean: b[1], neck: b[2] };
  }
  /** Some powder that stays under the nose. */
  private powder(on: boolean) {
    if (on === !!this.dust) return; if (!on) { this.dust!.removeFromParent(); this.dust!.dispose(); this.dust = null; return; }
    const at = dustOn(this.look), d = (this.dust = new THREE.InstancedMesh(grains(), powderMat(), at.length)), m = new THREE.Matrix4(), q = new THREE.Quaternion(); at.forEach((p, i) => d.setMatrixAt(i, m.compose(p, q, new THREE.Vector3().setScalar(0.0008 + ((i * 37) % 11) * 0.00011)))); d.frustumCulled = false; d.visible = !this.u.noHead.value; this.bones[B_HEAD]!.add(d);
  }
  private paint() { const p = palette(this.look, this.kind); this.u.red.value = this.red && !this.shut ? 1 : 0; if (this.shut) p[2] = p[3] = p[15] = p[0]!; this.u.pal.value = p; }
  dispose() { this.stopLine(); this.smoke?.dispose(); this.smoke = null; this.drink?.dispose(); this.drink = null; this.mat.dispose(); this.hi.skeleton.dispose(); }

  private limb(a: number, b: number, rest: THREE.Vector3, d1: THREE.Vector3, d2: THREE.Vector3, restB = rest) {
    const A = this.bones[a]!, B = this.bones[b]!;
    A.quaternion.setFromUnitVectors(rest, d1);
    B.quaternion.setFromUnitVectors(restB, d2).premultiply(q1.copy(A.quaternion).invert());
  }
  /** Bends an arm so that the wrist is at `target` (in the chest's space), with the elbow towards `pole`. */
  private arm(left: boolean, target: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3) {
    const [a, b, h] = left ? [B_ARM_L, B_FORE_L, B_HAND_L] : [B_ARM_R, B_FORE_R, B_HAND_R];
    const S = this.bones[a]!.position, l1 = this.bones[b]!.position.length(), l2 = this.bones[h]!.position.length();
    const d = v1.copy(target).sub(S), len = Math.min(d.length(), (l1 + l2) * 0.985);
    d.normalize();
    const c = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), s = Math.sqrt(Math.max(0, 1 - c * c));
    const p = v2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const d1 = v3.copy(d).multiplyScalar(c).addScaledVector(p, s).normalize();
    const d2 = v4.copy(d).multiplyScalar(len).addScaledVector(d1, -l1).normalize();
    this.limb(a, b, left ? REST_L : REST_R, d1, d2);
    // Hand: from its resting frame to the wanted one, then taken into the forearm's space.
    const f = v5.copy(fingers).normalize(), n = v2.copy(palm).addScaledVector(f, -palm.dot(f)).normalize(), x = v3.crossVectors(f, n);
    m1.makeBasis(f, n, x);
    const rf = left ? REST_L : REST_R, rn = left ? PALM_L : PALM_R; m2.makeBasis(rf, rn, v1.crossVectors(rf, rn)).transpose();
    q2.setFromRotationMatrix(m1.multiply(m2));
    q3.copy(this.bones[a]!.quaternion).multiply(this.bones[b]!.quaternion).invert();
    this.bones[h]!.quaternion.copy(q3.multiply(q2));
  }

  update(dt: number) {
    this.t += dt;
    // A gesture: how much of it there is now, and what the back and the head do in it.
    let em = this.em, e = 0, eLean = 0, ePitch = 0, eYaw = 0, eRoll = 0; const et = (this.emT += dt);
    if (em) { const D = EMOTES[em]; if (et >= D || this.pose === 'walk') em = this.em = null; else { e = Math.min(1, et * 4.5, (D - et) * 4); e = e * e * (3 - 2 * e); } }
    // A dance is done standing: a seated player gets up, steps behind the chair, and sits down again at the end or when the hands are needed.
    if (em && DANCES[em] && (this.reachT > 0 || this.folT > 0 || this.line || this.drink)) this.emT = Math.max(this.emT, EMOTES[em] - 0.25);
    const D = em && DANCES[em] ? step(em, et) : null; if (D) { eLean = D.lean; ePitch = D.pitch; eYaw = D.yaw; eRoll = D.roll; }
    if (em === 'rage') { const h = Math.abs(Math.cos((et - 0.22) * Math.PI / 0.36)); eLean = 0.3 - 0.16 * h; ePitch = 0.2 - 0.3 * h; eYaw = Math.sin(et * 15) * 0.16; }
    if (em === 'laugh') { eLean = 0.1 + Math.abs(Math.sin(et * 9)) * 0.05; ePitch = -0.34 + Math.sin(et * 18) * 0.05; } else if (em === 'facepalm') { ePitch = 0.36; eYaw = Math.sin(et * 5) * 0.16; } else if (em === 'bow') { eLean = 0.62 * ss(0.1, 0.9, et) * (1 - ss(1.4, 2.1, et)); ePitch = 0.25; } else if (em === 'bang') { eLean = 0.12; ePitch = 0.12; } else if (em === 'kiss') { ePitch = -0.1; eLean = et > 0.8 ? 0.06 : 0; }
    // The mouth: laughing and cheering open it, a voice in the call moves it, and a kiss, a puff or a sip draws the lips together.
    this.said += (this.talk * (0.62 + 0.38 * Math.sin(this.t * 17 + Math.sin(this.t * 7.3) * 2)) - this.said) * Math.min(1, dt * 20);
    this.u.jaw.value = Math.max(em === 'laugh' ? e * (0.014 + 0.012 * Math.abs(Math.sin(et * 9))) : 0, em === 'rage' ? e * (0.008 + 0.014 * Math.abs(Math.sin(et * 7))) : 0, this.cheerT > 0 ? 0.017 * Math.min(1, this.cheerT * 3) : 0, this.said > 0.03 ? this.said * 0.015 : 0);
    this.u.puck.value = Math.max(em === 'kiss' ? ss(0.2, 0.5, et) * (1 - ss(1.0, 1.35, et)) : 0, this.smoke && !this.smoke.over ? this.smoke.mouth * 0.55 : 0, this.drink ? this.drink.lift * 0.5 : 0, this.said > 0.03 ? Math.max(0, Math.sin(this.t * 5.1)) * 0.5 : 0);
    const grip = this.smoke && !this.smoke.over && this.smoke.end < 0 ? GRIP[this.smoke.kind]! : 0; this.u.grip.value += (grip - this.u.grip.value) * Math.min(1, dt * 10); if (grip === 0 && this.u.grip.value < 0.0003) this.u.grip.value = 0;
    // Fists for banging, and in the disco the hand that points has one finger out.
    { const f = this.u.fist.value, both = em === 'rage' ? e : 0, w = D?.point ? e : 0, k = Math.min(1, dt * 14), to = [Math.max(both, D?.point === 1 ? w : 0), both, Math.max(both, em === 'bang' ? e : 0, D?.point === -1 ? w : 0), Math.max(both, em === 'bang' ? e : 0)]; (['x', 'y', 'z', 'w'] as const).forEach((c, i) => { f[c] += (to[i]! - f[c]) * k; if (f[c] < 0.002 && !to[i]) f[c] = 0; }); }
    const sm = this.smoke; if (sm && !sm.over) ePitch -= sm.head * 0.2;
    const dr = this.drink; if (dr) ePitch -= dr.tip * (dr.kind === 2 ? 0.5 : 0.22 + dr.angle * 0.12);
    const B = this.bones, t = this.t, up = !!D && et < EMOTES[em!] - 0.5, sitting = this.pose === 'sit' && !up ? 1 : 0; this.off += ((up && this.pose === 'sit' ? 1 : 0) - this.off) * Math.min(1, dt * 5);
    this.blend += Math.sign(sitting - this.blend) * Math.min(Math.abs(sitting - this.blend), dt * 2.2);
    const s = this.blend * this.blend * (3 - 2 * this.blend), w = this.pose === 'walk' ? Math.min(1, this.speed / 1.2) : 0;
    this.phase += dt * (this.pose === 'walk' ? 2.2 + this.speed * 2.6 : 0);
    const ph = this.phase, br = Math.sin(t * 1.5) * 0.006;
    const T = new THREE.Vector3(), P = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3();

    B[B_HIPS]!.position.set(Math.sin(ph) * 0.014 * w + (w || s ? 0 : Math.sin(t * 0.5) * 0.012), 0.95 - s * (0.95 - this.sit.seat - 0.105) - 0.012 * w + Math.abs(Math.sin(ph)) * 0.022 * w, 0);
    B[B_HIPS]!.quaternion.setFromEuler(e1.set(0, Math.sin(ph) * 0.09 * w, 0));
    const lean0 = s * 0.10 + w * 0.045 + (this.pose === 'dealer' ? 0.05 : 0) + this.reachLean(), ln = this.line && this.line.t < LINE_S ? this.line : null, K = ln?.k ?? 0, lean = ln ? lean0 + (ln.fit.lean - lean0) * K : lean0 + eLean * e;
    const dk = D ? e * (1 - s) : 0; if (D) { const c = Math.cos(D.spin), n = Math.sin(D.spin); B[B_HIPS]!.position.x += (D.x * c + D.z * n) * dk; B[B_HIPS]!.position.y += D.y * dk; B[B_HIPS]!.position.z += (D.z * c - D.x * n) * dk; B[B_HIPS]!.quaternion.setFromEuler(e1.set(0, (D.spin > Math.PI && e < 1 ? D.spin - Math.PI * 2 : D.spin) * dk + D.twist * dk, 0)); }
    if (this.pose === 'sit') B[B_HIPS]!.position.z -= 0.56 * this.off;
    if (ln) B[B_HIPS]!.position.z = -ln.fit.slide * K;
    B[B_SPINE]!.quaternion.setFromEuler(e1.set(lean * 0.6 + br, -Math.sin(ph) * 0.05 * w, Math.sin(t * 0.5) * 0.008 - (ln ? (ln.x / 0.52) * K : 0) + eRoll * e));
    B[B_CHEST]!.quaternion.setFromEuler(e1.set(lean * 0.4 + br, -Math.sin(ph) * 0.1 * w + (D ? D.chest * e : 0), 0));
    this.yaw += (THREE.MathUtils.clamp(this.headYaw + (w ? 0 : Math.sin(t * 0.37) * 0.10 * Math.sin(t * 0.11)), -1.25, 1.25) - this.yaw) * Math.min(1, dt * 7);
    this.pitch += (this.headPitch + s * 0.18 + (this.pose === 'dealer' ? 0.22 : 0) - lean0 * 0.8 - this.pitch) * Math.min(1, dt * 7);
    const pit = ln ? this.pitch + (ln.fit.neck - this.pitch) * K - ln.back * 0.42 : this.pitch + ePitch * (em ? e : 1), yw = this.yaw * (1 - K) * (1 - (sm ? sm.mouth * 0.7 : 0)) * (1 - (dr ? dr.lift : 0)) + eYaw * e;
    B[B_NECK]!.quaternion.setFromEuler(e1.set(pit * 0.45, yw * 0.4, 0));
    B[B_HEAD]!.quaternion.setFromEuler(e1.set(pit * 0.55 + Math.sin(t * 0.7) * 0.012 * (1 - K), yw * 0.6, Math.sin(t * 0.43) * 0.014 * (1 - K)));

    // Legs
    for (const L of [true, false]) {
      const x = L ? 1 : -1, sw = Math.sin(ph + (L ? 0 : Math.PI)), up = Math.max(0, Math.cos(ph + (L ? 0 : Math.PI)));
      const a = sw * 0.46 * w, k = up * 0.85 * w + 0.05 * w;
      d1.set(x * 0.02, -Math.cos(a), Math.sin(a)); d2.set(0, -Math.cos(a - k), Math.sin(a - k));
      T.set(x * 0.13, -0.05, 1).normalize(); d1.lerp(T, s).normalize();
      T.set(x * 0.02, -1, L ? 0.12 : -0.02).normalize(); d2.lerp(T, s).normalize();
      const [th, sh, ft] = L ? [B_TH_L, B_SH_L, B_FT_L] : [B_TH_R, B_SH_R, B_FT_R];
      if (D && dk > 0) { // the feet stay on the floor while the hips move over them
        const J = B[th]!.position, K1 = B[sh]!.position, K2 = B[ft]!.position, f = D.feet[L ? 0 : 1], c = Math.cos(-D.twist), n = Math.sin(-D.twist), X = J.x + f[0]! - D.x, Z = J.z + f[2]! - D.z, l1 = K1.length(), l2 = K2.length();
        v1.set(X * c + Z * n - J.x, -l1 - l2 + f[1]! - D.y, Z * c - X * n - J.z); const len = Math.min(v1.length(), (l1 + l2) * 0.998), dd = v1.normalize(), q = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), p = v2.set(x * 0.12, 0, 1).addScaledVector(dd, -dd.z - x * 0.12 * dd.x).normalize();
        v3.copy(dd).multiplyScalar(q).addScaledVector(p, Math.sqrt(Math.max(0, 1 - q * q))).normalize(); v4.copy(dd).multiplyScalar(len).addScaledVector(v3, -l1).normalize(); d1.lerp(v3, dk).normalize(); d2.lerp(v4, dk).normalize();
      }
      this.limb(th, sh, DOWN, d1, d2);
      B[ft]!.quaternion.setFromUnitVectors(FWD, T.set(x * 0.12, sw * 0.12 * w - s * 0.16, 1).normalize()).premultiply(q1.copy(B[th]!.quaternion).multiply(B[sh]!.quaternion).invert());
    }
    // Arms, in the chest's space (its origin is at 1.28 m when standing)
    const wide = (this.look.body ? 0.155 : 0.185) + [0, -0.008, 0.018, 0.05][this.look.build]!, chestY = 1.28 + (B[B_HIPS]!.position.y - 0.95);
    const cheer = this.cheerT > 0 ? Math.min(1, this.cheerT * 3, (1.8 - this.cheerT) * 5) : 0;
    if (this.cheerT > 0) this.cheerT -= dt;
    for (const L of [true, false]) {
      const x = L ? 1 : -1, sw = -Math.sin(ph + (L ? 0 : Math.PI));
      T.set(x * (wide + 0.065), -0.36 + Math.abs(sw) * 0.04 * w, 0.03 + sw * 0.2 * w); P.set(x * 0.35, 0, -1);
      F.set(x * 0.06, -1, 0.12 + sw * 0.35 * w); N.set(-x, -0.1, 0.1);
      if (s > 0) {
        T.lerp(v1.set(x * (0.15 + (L ? 0.02 : 0)), this.sit.table + 0.035 - chestY + Math.sin(t * 0.9 + x) * 0.003, this.sit.reach - 0.12 - lean * 0.1), s);
        P.lerp(v1.set(x * 0.9, -0.7, -0.4), s); F.lerp(v1.set(-x * 0.42, -0.05, 1), s); N.lerp(v1.set(0, -1, 0), s);
      } else if (this.pose === 'dealer') {
        T.set(x * 0.2, 0.93 + 0.035 - chestY, 0.32); P.set(x * 1, -0.6, -0.5); F.set(-x * 0.35, -0.1, 1); N.set(0, -1, 0);
      }
      if (this.folded) { T.set(x * (L ? 0.035 : 0.05), -0.4 + (L ? 0.015 : 0), L ? 0.225 : 0.195); P.set(x, -0.3, -0.35); F.set(-x * 0.75, -0.75, 0.12); N.set(0, 0.1, -1); }
      if (cheer) { T.lerp(v1.set(x * 0.3, 0.42 + Math.sin(t * 14 + x) * 0.03, 0.16), cheer); P.lerp(v1.set(x, -0.3, 0), cheer); F.lerp(v1.set(0, 1, 0.1), cheer); N.lerp(v1.set(0, 0, 1), cheer); }
      if (em && !ln) { // where the hands go in each gesture
        const k = e, g = (tx: number, ty: number, tz: number, px: number, py: number, pz: number, fx: number, fy: number, fz: number, nx: number, ny: number, nz: number) => { T.lerp(v1.set(tx, ty, tz), k); P.lerp(v1.set(px, py, pz), k); F.lerp(v1.set(fx, fy, fz), k); N.lerp(v1.set(nx, ny, nz), k); };
        if (em === 'wave' && !L) g(-0.33, 0.4, 0.14, -1, -0.5, 0, Math.sin(et * 11) * 0.5, 1, 0.08, 0, 0, 1);
        else if (em === 'clap') { const c = Math.abs(Math.sin(et * 9)); g(x * (0.035 + 0.1 * c), 0.03, 0.31, x, -0.7, -0.2, -x * 0.12, 0.75, 0.7, -x, 0, 0); }
        else if (em === 'laugh') g(x * 0.1, -0.17, 0.2, x, -0.4, -0.3, -x, 0.05, 0.25, 0, 0, -1);
        else if (em === 'facepalm' && !L) { const h = this.toChest(this.inRoot(-0.012, 0.135, 0.105, v5.clone())); g(h.x - 0.055, h.y - 0.095, h.z + 0.055, -1, -0.7, 0.1, 0.42, 0.85, -0.3, 0, -0.1, -1); }
        else if (em === 'kiss' && !L) { const o = ss(0.75, 1.15, et); g(-0.07 - 0.05 * o, 0.19 + 0.02 * o, 0.21 + 0.24 * o, -1, -0.8, 0, 0.4 * (1 - o), 0.9 - 0.7 * o, -0.25 + 1.25 * o, 0, o, -1 + o); }
        else if (D) { const h = D.hands[L ? 0 : 1] as Parameters<typeof g>; g(...h); }
        else if (em === 'rage') { const h = Math.abs(Math.cos((et - 0.22) * Math.PI / 0.36)) ** 0.7, y0 = s ? this.sit.table + 0.05 - chestY + 0.05 : -0.12; g(x * 0.17, y0 + 0.36 * h, 0.36 - 0.12 * h, x, -0.2, -0.5, -x * 0.1, 0.1 + 0.7 * h, 1, -x, -0.35, 0); } // both fists at once
        else if (em === 'bang' && !L) { const h = Math.abs(Math.cos(((et - 0.25) * Math.PI) / 0.42)) ** 0.8, y0 = s ? this.sit.table + 0.045 - chestY : -0.12; g(-0.2, y0 + 0.2 * h, 0.33, -1, -0.3, -0.4, 0.15, 0.1, 1, 0.7, -0.7, 0); }
        else if (em === 'bow' && !L) g(-0.03, -0.12, 0.2, -1, -0.4, -0.3, 1, 0.05, 0.2, 0, 0, -1);
      }
      if (!L && this.reachT > 0) {
        this.reachT -= dt;
        const k = Math.sin(Math.min(1, Math.max(0, 1 - this.reachT / this.reachD)) * Math.PI), kk = k * k * (3 - 2 * k);
        v1.copy(this.reachP); B[B_CHEST]!.updateWorldMatrix(true, false); B[B_CHEST]!.worldToLocal(v1); v1.y += 0.05; v1.z -= 0.13;
        T.lerp(v1, kk); F.lerp(v1.set(0.05, -0.25, 1), kk); N.lerp(v1.set(0, -1, 0), kk);
      }
      if (!L) {
        this.folT -= dt; this.folK += ((this.folT > 0 ? 1 : 0) - this.folK) * Math.min(1, dt * 9); if (this.folK > 0.01) { const c = B[B_CHEST]!; c.updateWorldMatrix(true, false); v1.copy(this.folP); c.worldToLocal(v1); v1.y += 0.05; const far = Math.hypot(v1.x, v1.z) || 1; v1.x -= (v1.x / far) * 0.15; v1.z -= (v1.z / far) * 0.15; F.lerp(v2.set(v1.x / far, -0.3, v1.z / far), this.folK); T.lerp(v1, this.folK); N.lerp(v1.set(0, -1, 0), this.folK); }
      }
      if (ln) { // hands on the table's edge, whatever the back does
        const c = B[B_CHEST]!, a = L ? Math.min(ln.arms, ss1(K * 2)) : ln.arms, w1 = new THREE.Vector3(), f1 = new THREE.Vector3(), n1 = new THREE.Vector3(); if (!L || !ln.spot.table) { if (L) { w1.set(0.24, ln.spot.y + 0.03, ln.spot.z - 0.1); f1.set(-0.45, -0.1, 1); n1.set(0, -1, 0); } else ln.hand(this.nose(new THREE.Vector3()), w1, f1, n1);
        c.updateWorldMatrix(true, false); c.worldToLocal(this.root.localToWorld(w1)); q3.setFromRotationMatrix(m1.extractRotation(this.root.matrixWorld)); q2.setFromRotationMatrix(m1.extractRotation(c.matrixWorld)).invert().multiply(q3); T.lerp(w1, a); F.lerp(f1.applyQuaternion(q2), a); N.lerp(n1.applyQuaternion(q2), a); P.lerp(f1.set(x * 0.9, -0.5, -0.35).applyQuaternion(q2), a); }
      }
      if (!L && dr && !ln) this.drinkHand(dr, T, P, F, N, s);
      if (L && sm && !sm.over && !ln) this.smokeHand(sm, T, P, F, N, s, em === 'clap' || D || em === 'rage' || em === 'laugh' ? 1 - e : 1);
      this.arm(L, T, P, F, N);
    }
    if (em && (em === 'clap' || em === 'bang' || em === 'rage' || D)) { const n = em === 'clap' ? Math.floor((et * 9) / Math.PI) : D ? Math.floor((et * DANCES[em]!) / 60) : em === 'rage' ? Math.floor((et - 0.04) / 0.36) : Math.floor((et - 0.04) / 0.42); if (n > this.emN && et < EMOTES[em] - 0.3) { this.emN = n; this.onEm(n); } }
    // Blinking: for a moment the eyeballs take the colour of the lids.
    this.blink -= dt;
    const shut = this.blink < 0.11;
    if (this.blink < 0) this.blink = 1.8 + Math.random() * 4;
    if (shut !== this.shut) {
      this.shut = shut; this.paint();
    }
    if (dr) { dr.update(dt, this.near && !(ln && !(this.tray && s > 0.5))); if (dr.over) { dr.dispose(); this.drink = null; } }
    if (sm) {
      this.root.updateWorldMatrix(true, true); const tip = sm.stick.localToWorld(new THREE.Vector3(0, 0.06, 0)), mouth = this.inRoot(0, 0.032, 0.125, new THREE.Vector3()), fwd = v5.set(0, -0.12, 1).transformDirection(B[B_HEAD]!.matrixWorld).clone();
      sm.update(dt, t, this.pose === 'sit' && s > 0.9 ? this.tray : null, tip, this.root.worldToLocal(tip.clone()), this.root.localToWorld(mouth), fwd, this.root.parent, this.near && this.root.visible); if (sm.over) { sm.dispose(); this.smoke = null; }
    }
    if (this.line) {
      const l = this.line; l.update(dt, this.nose(v1)); this.redLeft -= dt; this.powder((l.t > FACE_FROM || this.redLeft > 0) && l.t < LINE_END); const red = (l.t > RED_FROM || this.redLeft > 0) && l.t < LINE_END; if (red !== this.red) { this.red = red; this.paint(); } if (l.t >= LINE_END) this.stopLine();
    }
  }
  /** From the character's space to the chest's: a point, or with `dir` a direction. */
  private toChest(v: THREE.Vector3, dir = false) { const c = this.bones[B_CHEST]!; c.updateWorldMatrix(true, false); return dir ? v.transformDirection(this.root.matrixWorld).transformDirection(m1.copy(c.matrixWorld).invert()) : c.worldToLocal(this.root.localToWorld(v)); }
  /** The hand with the cigarette: beside the ashtray, at the mouth, or over the ashtray. */
  private smokeHand(sm: SmokeShow, T: THREE.Vector3, P: THREE.Vector3, F: THREE.Vector3, N: THREE.Vector3, sit: number, much: number) {
    const w = new THREE.Vector3(), f = new THREE.Vector3(), n = new THREE.Vector3(), go = (k: number, px: number, py: number, pz: number) => { if (k <= 0) return; T.lerp(this.toChest(w), k); F.lerp(this.toChest(f, true), k); N.lerp(this.toChest(n, true), k); P.lerp(this.toChest(v5.set(px, py, pz), true).clone(), k); };
    if (sit) { w.set(0.21, this.sit.table + 0.085, 0.3); f.set(-0.2, 0.02, 1); n.set(-1, -0.25, 0); go(sit * much, 1, -0.6, -0.3); }
    const m = sm.mouth * much; if (m > 0) {
      // The palm faces the face, and the cigarette goes from the lips outwards and a little down.
      const lip = this.inRoot(0.004, 0.033, 0.121, new THREE.Vector3()), up = this.inRoot(0.004 + 0.16, 0.033 - 0.22, 1.121, new THREE.Vector3()).sub(lip).normalize(); n.copy(up).negate(); f.set(-0.72, 0.68, 0.1); f.addScaledVector(n, -f.dot(n)).normalize(); const side = new THREE.Vector3().crossVectors(n, f);
      w.copy(lip).addScaledVector(n, -INSET[sm.kind]!).addScaledVector(f, -HOLD.f).addScaledVector(side, -HOLD.s[sm.kind]!); go(m, 0.9, -1, 0.1);
    }
    const a = sm.toTray * much; if (a > 0) { const t = sit > 0.5 && this.tray ? this.tray : { x: 0.36, y: 0.86, z: 0.36 }; w.set(t.x - 0.055, t.y + 0.115 + sm.knock, t.z - 0.1); f.set(-0.02, -0.38, 1); n.set(-0.86, 0.5, 0.1); go(a, 1, -0.4, -0.4); }
  }
  private reachLean() { return this.reachT > 0 ? Math.sin((1 - this.reachT / this.reachD) * Math.PI) * 0.16 : 0; }
}
