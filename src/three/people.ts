import { CLOTH } from './cloth';
import { UNDER, above, comb, onEar, scalp, shaved, type Locks } from './hair';
import * as THREE from 'three';
import { FACE_FROM, LINE_END, LINE_S, LineShow, RED_FROM, grains, powderMat, type Fit, type Spot } from './line.ts';
import { BEHIND } from '../../shared/layout.ts';
import { hips } from './hips.ts';
import type { Wall } from './space.ts';
import { Badge, plates } from './badge.ts';
import { GRIP, HOLD, INSET, SmokeShow, ss, type Tray } from './smoke.ts';
import { DrinkShow } from './drink.ts';
import { grow, shade, type Grown } from './beard.ts';
import { noseOf, reface } from './face.ts';
import { DANCES, step } from './dance.ts';
import { grain, refit, SKIN } from './real.ts';
import { EMOTES, SMOKE_MS, type Emote } from '../../shared/emotes.ts';
import { AGES, COLORS, EYES, HAIR_COLORS, HEIGHTS, SKINS, type Look } from '../../shared/look.ts';

interface Lod { /** on a human head: how open to the light, how much lip, how deep in the mouth and how far with the jaw; where a point goes when the eyes close, in a smile and in old age */ ex?: number; lid?: number; smi?: number; old?: number; oldN?: number; v: number; t: number; pos: number; nor: number; reg: number; bi: number; bw: number; idx: number }
interface Meta { bones: string[]; parent: number[]; rest: Record<'m' | 'f', [number, number, number][]>; scale: number; parts: Record<string, [Lod, Lod]> }
let meta: Meta, data: ArrayBuffer, base = 0;

export async function loadPeople(urls = ['/people.bin?v=8', '/faces.bin?v=2']) {
  const [a, b] = await Promise.all(urls.map(async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('people ' + r.status); return r.arrayBuffer(); })) as [ArrayBuffer, ArrayBuffer];
  const head = (d: ArrayBuffer) => { const n = new DataView(d).getUint32(0, true); return [4 + n, JSON.parse(new TextDecoder().decode(new Uint8Array(d, 4, n))) as Meta] as const; }, [a0, m] = head(a), [b0, f] = head(b);
  // The heads and hands follow the clothes and the hair in one block, and take the place of the drawn ones.
  const at = Math.ceil((a.byteLength - a0) / 4) * 4, all = new Uint8Array(at + b.byteLength - b0); all.set(new Uint8Array(a, a0)); all.set(new Uint8Array(b, b0), at);
  for (const [k, ls] of Object.entries(f.parts)) { for (const l of ls) for (const x of ['pos', 'nor', 'reg', 'bi', 'bw', 'idx', 'ex', 'lid', 'smi', 'old', 'oldN'] as const) if (l[x] !== undefined) l[x] += at; m.parts[k] = ls; }
  meta = m; data = all.buffer; base = 0;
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
function facial(beard: number, stache: number, lod: 0 | 1, age: number): Grown {
  const key = beard + '.' + stache + '.' + lod + '.' + age, old = grown.get(key); if (old) return old; const g = grow(skinOf('m_face', 0, age), beard, stache, lod === 1); grown.set(key, g); if (grown.size > 40) grown.delete(grown.keys().next().value!); return g;
}
/** How old, from 0 (twenty five) to 1 (seventy). Everyone here is grown up. */
const AGE = [0.06, 0.3, 0.62, 1], LIDS = 0.016, OLDS = 0.032;
/** The points of a head in the head's space, at an age, and which of them are bare skin. */
function skinOf(part: string, lod: 0 | 1, age: number) {
  const l = meta.parts[part]![lod], p = new Int16Array(data, base + l.pos, l.v * 3), reg = new Uint8Array(data, base + l.reg, l.v), pos = new Float32Array(l.v * 3), nor = new Int8Array(l.v * 3), n0 = new Int8Array(data, base + l.nor, l.v * 3), ex = l.ex === undefined ? null : new Uint8Array(data, base + l.ex, l.v * 4), o = l.old === undefined ? null : new Int8Array(data, base + l.old, l.v * 3), n1 = o ? new Int8Array(data, base + l.oldN!, l.v * 3) : n0, k = o ? AGE[age]! : 0, C = [0, Y0, Z0];
  for (let i = 0; i < l.v * 3; i++) { pos[i] = (p[i]! * meta.scale + (o ? ((o[i]! * OLDS) / 127) * k : 0) - C[i % 3]!) / HEAD; nor[i] = n0[i]! + (n1[i]! - n0[i]!) * k; }
  return { pos, nor, idx: new Uint16Array(data, base + l.idx, l.t * 3), v: l.v, t: l.t, ok: (i: number) => (reg[i]! & 127) === 0 && !(ex && ex[i * 4 + 2]! > 40) };
}
const fitters = new Map<string, (p: Float32Array) => void>();
/** The hair was made over the drawn head; this moves it onto the human one. */
function fitter(s: string, age: number) { const k = s + age, old = fitters.get(k); if (old) return old; const f = refit(skinOf(s + '_head', 0, 0), skinOf(s + '_face', 0, age)); fitters.set(k, f); return f; }
/** The round hair ends above the ear, and does not cover it. */
function offEar(style: number, q: Float32Array, woman: boolean) { if (style === 7 && !woman) for (let i = 0; i < q.length; i += 3) { const x = q[i]!, k = ss(-0.032, -0.022, q[i + 2]!) * ss(0.014, 0.007, q[i + 2]!) * ss(-0.075, -0.062, q[i + 1]!) * ss(0.03, 0.018, q[i + 1]!); if (Math.abs(x) > 0.057) q[i] = x + k * (Math.sign(x) * 0.057 - x); } if (style === 8) for (let i = 0; i < q.length; i += 3) { const k = ss(0.05, 0.062, Math.abs(q[i]!)) * ss(woman ? -0.034 : -0.045, woman ? -0.02 : -0.026, q[i + 2]!) * ss(0.045, 0.02, q[i + 2]!), low = woman ? 0.012 : 0.017; if (q[i + 1]! < 0.05) q[i + 1]! += k * (low + (0.05 - low) * Math.max(0, (q[i + 1]! + 0.03) / 0.08) - q[i + 1]!); } }
const skins = new Map<string, (x: number, y: number, z: number) => number>();
/** How high a point is over the skin of the head. */
function over(s: string, age: number) {
  const k = s + age, old = skins.get(k); if (old) return old; const h = skinOf(s + '_face', 0, age), C = 0.012, cell = new Map<number, number[]>(), at = (a: number, b: number, c: number) => (a + 64) * 16384 + (b + 64) * 128 + c + 64;
  for (let i = 0; i < h.v; i++) { if (!h.ok(i) || h.pos[i * 3 + 1]! < -0.09) continue; const j = at(Math.floor(h.pos[i * 3]! / C), Math.floor(h.pos[i * 3 + 1]! / C), Math.floor(h.pos[i * 3 + 2]! / C)), l = cell.get(j); if (l) l.push(i); else cell.set(j, [i]); }
  const f = (x: number, y: number, z: number) => { const a = Math.floor(x / C), b = Math.floor(y / C), c = Math.floor(z / C); let best = 9, m = -1; for (let R = 1; R < 4 && m < 0; R++) for (let u = -R; u <= R; u++) for (let v = -R; v <= R; v++) for (let w = -R; w <= R; w++) for (const i of cell.get(at(a + u, b + v, c + w)) ?? []) { const d = (h.pos[i * 3]! - x) ** 2 + (h.pos[i * 3 + 1]! - y) ** 2 + (h.pos[i * 3 + 2]! - z) ** 2; if (d < best) { best = d; m = i; } } if (m < 0) return 9; const n = [h.nor[m * 3]!, h.nor[m * 3 + 1]!, h.nor[m * 3 + 2]!] as const, l = Math.hypot(...n) || 1; return ((x - h.pos[m * 3]!) * n[0] + (y - h.pos[m * 3 + 1]!) * n[1] + (z - h.pos[m * 3 + 2]!) * n[2]) / l; };
  skins.set(k, f); return f;
}
/** Hair that lies on the head starts at the skin: near the hairline it comes down to it, so that no gap shows from below. */
function hug(s: string, age: number, style: number, q: Float32Array) {
  if ([3, 4, 7, 8, 12, 14, 21, 22, 23].includes(style)) return; const f = over(s, age);
  for (let i = 0; i < q.length; i += 3) { const x = q[i]!, y = q[i + 1]!, z = q[i + 2]!; if (y < -0.06) continue; const h = above(style, s === 'f', x, y, z); if (h > 0.07) continue; const e = f(x, y, z), top = 0.0006 + 0.22 * Math.max(0, h - 0.002) + 0.6 * Math.max(0, h - 0.03); if (e > 0.045 || e <= top) continue; const r = Math.hypot(x, y - 0.03, z + 0.01) || 1, k = 1 - (e - top) / r; q[i] = x * k; q[i + 1] = 0.03 + (y - 0.03) * k; q[i + 2] = -0.01 + (z + 0.01) * k; }
}
const combed = new Map<string, Locks>();
/** The hair of a head, combed over the under-layer of its style. */
function locks(style: number, woman: boolean, lod: 0 | 1 | 2, hat: boolean, age: number): Locks {
  const key = `${style}.${woman}.${lod}.${hat}.${age}`, old = combed.get(key); if (old) return old; const s = woman ? 'f' : 'm';
  const shell = (l: Lod) => { const p = new Int16Array(data, base + l.pos, l.v * 3), q = new Float32Array(l.v * 3); for (let i = 0; i < l.v; i++) { q[i * 3] = (p[i * 3]! * meta.scale) / HEAD; q[i * 3 + 1] = (p[i * 3 + 1]! * meta.scale - Y0) / HEAD; q[i * 3 + 2] = (p[i * 3 + 2]! * meta.scale - Z0) / HEAD; } return { pos: q, nor: new Int8Array(data, base + l.nor, l.v * 3), idx: new Uint16Array(data, base + l.idx, l.t * 3), v: l.v, t: l.t }; };
  const low = lod === 1 ? 1 : 0, h = skinOf(s + (lod === 2 ? '_face2' : '_face'), low, age), under = shell(meta.parts[`${s}_hair${UNDER(style)}`]![low]); fitter(s, age)(under.pos); offEar(style, under.pos, woman); hug(s, age, style, under.pos); const g = comb(under, { ...h, ok: (i) => h.ok(i) && Math.abs(h.pos[i * 3]!) < 0.0665 && onEar(h.pos[i * 3]!, h.pos[i * 3 + 1]!, h.pos[i * 3 + 2]! - (woman ? 0.0035 : 0)) < 0.4 }, style, woman, lod, hat); combed.set(key, g); if (combed.size > 60) combed.delete(combed.keys().next().value!); return g;
}
function geometry(look: Look, lod: 0 | 1, half = false): THREE.BufferGeometry {
  const s = look.body ? 'f' : 'm';
  // A hat sits on short hair, whatever the style, so that nothing sticks out of it.
  const hair = look.extra !== 3 ? look.hair : [0, 1, 1, 1, 4, 0, 6, 7, 1, 1, 1, 11, 12, 1, 14, 15, 1, 17, 17, 1, 1, 21, 4, 4, 6, 25, 26, 27][look.hair] ?? 1;
  const age = look.age, names = [s + (half ? '_face2' : '_face'), `${s}_hands`, `${s}_out${look.outfit}`, ...(hair ? [`${s}_hair${UNDER(hair)}`] : []), ...(look.extra ? [`x${look.extra}`] : [])];
  const beard = look.body ? 0 : look.beard, stache = look.body ? 0 : look.stache, hairy = beard + stache > 0; if (beard === 8) names.push('m_braid');
  const key = names.join() + hair + '.' + beard + '.' + stache + lod + half + look.build + look.face + '.' + look.chin + '.' + look.shape + '.' + age;
  const old = cache.get(key);
  if (old) return old;
  const L = names.map((n) => meta.parts[n]![lod]), curly = [3, 8, 21].includes(hair) ? 128 : 255, K = hair ? locks(hair, !!look.body, half ? 2 : lod, look.extra === 3, age) : null, HI = hair ? 3 : -1, from = [0, 0]; // the head comes first, the hair fourth
  const G = hairy ? facial(beard, stache, lod, age) : null, nv = L.reduce((a, l) => a + l.v, 0) + (G?.v ?? 0) + (K?.v ?? 0), nt = L.reduce((a, l, i) => a + l.t * (i === HI ? 2 : 1), 0) + (G?.t ?? 0) + (K?.t ?? 0), tone = new Uint8Array(nv * 4), card = new Uint8Array(nv * 4), dir = new Int8Array(nv * 4), ex = new Uint8Array(nv * 4), lid = new Int8Array(nv * 4), smi = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) ex[i * 4] = 255;
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), reg = new Float32Array(nv), bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(nt * 3) : new Uint16Array(nt * 3);
  let v = 0, t = 0;
  for (const [li, l] of L.entries()) {
    if (li === HI) from[0] = v; // the under-layer lies a little lower than the hair on it
    const p = new Int16Array(data, base + l.pos, l.v * 3), n = new Int8Array(data, base + l.nor, l.v * 3), r = new Uint8Array(data, base + l.reg, l.v), ix = new Uint16Array(data, base + l.idx, l.t * 3);
    for (let i = 0; i < l.v * 3; i++) pos[v * 3 + i] = p[i]! * meta.scale - (li === HI ? (n[i]! / 127) * ([0, 0, 0, 0, 0, 0, 0, 0, 0, 0.0002, 0.0004, 0.0012, 0.0012, 0.0012, 0, 0, 0, 0.0002, 0.0004, 0, 0, 0, 0, 0, 0, 0.0012, 0.0002][hair] || 0.0022) : 0);
    for (let i = 0; i < l.v; i++) { nor[(v + i) * 4] = n[i * 3]!; nor[(v + i) * 4 + 1] = n[i * 3 + 1]!; nor[(v + i) * 4 + 2] = n[i * 3 + 2]!; reg[v + i] = r[i]!; if (r[i] === 129 && li) tone[(v + i) * 4 + 3] = curly; if (li === HI && shaved(hair, (p[i * 3]! * meta.scale) / HEAD, (p[i * 3 + 1]! * meta.scale - Y0) / HEAD, (p[i * 3 + 2]! * meta.scale - Z0) / HEAD)) { reg[v + i] = 128; tone[(v + i) * 4 + 3] = 0; } }
    const gone = li === HI ? new Uint8Array(l.v) : null; /** 1: shaved, 2: the thin rim along the hairline */ if (gone) for (let i = 0; i < l.v; i++) { const x = (p[i * 3]! * meta.scale) / HEAD, y = (p[i * 3 + 1]! * meta.scale - Y0) / HEAD, z = (p[i * 3 + 2]! * meta.scale - Z0) / HEAD; gone[i] = shaved(hair, x, y, z) ? (hair === 9 ? 0 : 1) : y > -0.02 && above(hair, !!look.body, x, y, z) < (z > 0.03 ? 0.0055 : 0.003) && ![3, 4, 7, 8, 9, 12, 14, 15, 21, 22, 23].includes(hair) ? 2 : 0; }
    if (l.ex !== undefined) ex.set(new Uint8Array(data, base + l.ex, l.v * 4), v * 4);
    if (l.old !== undefined) { // the years, the eyelids and the smile
      const o = new Int8Array(data, base + l.old, l.v * 3), m = new Int8Array(data, base + l.oldN!, l.v * 3), e = new Int8Array(data, base + l.lid!, l.v * 3), f = new Int8Array(data, base + l.smi!, l.v * 3), k = AGE[age]!;
      for (let i = 0; i < l.v; i++) for (let j = 0; j < 3; j++) { const a = i * 3 + j, b = (v + i) * 4 + j; pos[(v + i) * 3 + j]! += ((o[a]! * OLDS) / 127) * k; nor[b]! += (m[a]! - nor[b]!) * k; lid[b] = e[a]!; smi[b] = f[a]!; }
    }
    if (look.extra && names[li]![0] === 'x') for (let i = v; i < v + l.v; i++) { // the hat and the glasses were made for a wider head
      if (look.extra === 3) { pos[i * 3]! *= 0.865; pos[i * 3 + 2] = (pos[i * 3 + 2]! - Z0) * 0.875 + Z0 - 0.004; pos[i * 3 + 1]! -= 0.034; } else pos[i * 3]! *= 0.88;
    }
    if (li === HI) { const q = new Float32Array(l.v * 3); for (let i = 0; i < l.v; i++) { q[i * 3] = pos[(v + i) * 3]! / HEAD; q[i * 3 + 1] = (pos[(v + i) * 3 + 1]! - Y0) / HEAD; q[i * 3 + 2] = (pos[(v + i) * 3 + 2]! - Z0) / HEAD; } fitter(s, age)(q); offEar(hair, q, !!look.body); hug(s, age, hair, q); if (look.extra === 3) for (let i = 0; i < l.v; i++) { const k = ss(0.035, 0.065, q[i * 3 + 1]!); q[i * 3]! *= 1 - 0.07 * k; q[i * 3 + 2]! = (q[i * 3 + 2]! + 0.012) * (1 - 0.1 * k) - 0.012; q[i * 3 + 1]! -= 0.3 * k * Math.max(0, q[i * 3 + 1]! - 0.06); } for (let i = 0; i < l.v; i++) { const Y = q[i * 3 + 1]!, Z = q[i * 3 + 2]!; if (Z > 0.035 && Y < 0.095 && hair !== 7 && hair !== 22) { const d = (hair === 3 || hair === 8 || hair === 21 ? 0.005 : 0.0012) * Math.min(1, (Z - 0.035) / 0.02); for (let j = 0; j < 3; j++) q[i * 3 + j]! -= (n[i * 3 + j]! / 127) * d; } // the edge over the forehead is drawn by the hairs alone
      pos[(v + i) * 3] = q[i * 3]! * HEAD; pos[(v + i) * 3 + 1] = q[i * 3 + 1]! * HEAD + Y0; pos[(v + i) * 3 + 2] = q[i * 3 + 2]! * HEAD + Z0; } }
    bi.set(new Uint8Array(data, base + l.bi, l.v * 4), v * 4);
    bw.set(new Uint8Array(data, base + l.bw, l.v * 4), v * 4);
    for (let i = 0; i < l.t * 3; i++) idx[t + i] = ix[i]! + v; if (gone) for (let i = 0; i < l.t * 3; i += 3) if ((gone[ix[i]!]! & gone[ix[i + 1]!]! & gone[ix[i + 2]!]! & 1) || Math.max(gone[ix[i]!]!, gone[ix[i + 1]!]!, gone[ix[i + 2]!]!) > 1) idx[t + i + 1] = idx[t + i + 2] = idx[t + i]!;
    if (li === HI) { for (let i = 0; i < l.t * 3; i += 3) { idx[t + l.t * 3 + i] = idx[t + i]!; idx[t + l.t * 3 + i + 1] = idx[t + i + 2]!; idx[t + l.t * 3 + i + 2] = idx[t + i + 1]!; } t += l.t * 3; } // its inside too, for a look from below
    v += l.v; t += l.t * 3;
  }
  const solid = t;
  if (G) {
    const jaw = jawOf(pos, ex, L[0]!.v);
    for (let i = 0; i < v; i++) if (reg[i] === 128) tone[i * 4 + 1] = Math.round(255 * shade(beard, stache, pos[i * 3]! / HEAD, (pos[i * 3 + 1]! - Y0) / HEAD, (pos[i * 3 + 2]! - Z0) / HEAD)); // the roots darken the skin
    for (let i = 0; i < G.v; i++) { const o = v + i; pos[o * 3] = G.pos[i * 3]! * HEAD; pos[o * 3 + 1] = G.pos[i * 3 + 1]! * HEAD + Y0; pos[o * 3 + 2] = G.pos[i * 3 + 2]! * HEAD + Z0; for (let j = 0; j < 3; j++) { nor[o * 4 + j] = G.nor[i * 3 + j]!; tone[o * 4 + j] = G.tone[i * 3 + j]!; } reg[o] = 129; ex[o * 4 + 3] = G.tone[i * 3 + 2]! > 127 ? 0 : jaw(pos[o * 3]!, pos[o * 3 + 1]!); const w = Math.round(255 * Math.min(1, Math.max(0, (G.low[i]! * HEAD + Y0 - 1.5) / 0.07))); bi[o * 4] = 4; bi[o * 4 + 1] = 3; bw[o * 4] = w; bw[o * 4 + 1] = 255 - w; }
    for (let i = 0; i < G.idx.length; i++) idx[t + i] = G.idx[i]! + v; v += G.v; t += G.idx.length;
  }
  if (K) {
    for (let i = 0; i < v; i++) if (reg[i] === 128) tone[i * 4 + 1] = Math.max(tone[i * 4 + 1]!, Math.round(255 * scalp(hair, !!look.body, pos[i * 3]! / HEAD, (pos[i * 3 + 1]! - Y0) / HEAD, (pos[i * 3 + 2]! - Z0) / HEAD)));
    pos.set(K.pos, v * 3); for (let i = 0; i < K.v; i++) { const o = v + i, from0 = (i >= K.skin ? from[1]! : from[0]!) + K.src[i]!; pos[o * 3] = K.pos[i * 3]! * HEAD; pos[o * 3 + 1] = K.pos[i * 3 + 1]! * HEAD + Y0; pos[o * 3 + 2] = K.pos[i * 3 + 2]! * HEAD + Z0; for (let j = 0; j < 3; j++) nor[o * 4 + j] = K.nor[i * 3 + j]!; for (let j = 0; j < 4; j++) { bi[o * 4 + j] = bi[from0 * 4 + j]!; bw[o * 4 + j] = bw[from0 * 4 + j]!; } reg[o] = 129; }
    tone.set(K.tone, v * 4); card.set(K.card, v * 4); dir.set(K.dir, v * 4); for (let i = 0; i < K.idx.length; i++) idx[t + i] = K.idx[i]! + v; v += K.v; t += K.idx.length;
  }
  if (look.outfit === 3) { // bare arms narrow down to the wrists
    const w0 = meta.rest[s][B_HAND_L]!, f = L[0]!.v + L[1]!.v, D = [REST_L.x, REST_L.y], sm = (a: number, b: number, q: number) => { const k = Math.min(1, Math.max(0, (q - a) / (b - a))); return k * k * (3 - 2 * k); };
    for (let i = f; i < f + L[2]!.v; i++) { if (reg[i] !== 0) continue; const sd = pos[i * 3]! > 0 ? 1 : -1, x = pos[i * 3]! * sd - w0[0], y = pos[i * 3 + 1]! - w0[1], z = pos[i * 3 + 2]! - w0[2], al = x * D[0]! + y * D[1]!; if (al < -0.13 || Math.abs(pos[i * 3]!) < 0.25) continue; const q = (1 - (look.body ? 0.17 : 0.27) * sm(-0.13, -0.02, al)) * (1 - 0.6 * sm(-0.022, 0.012, al)); pos[i * 3] = (w0[0] + al * D[0]! + (x - al * D[0]!) * q) * sd; pos[i * 3 + 1] = w0[1] + al * D[1]! + (y - al * D[1]!) * q; pos[i * 3 + 2] = w0[2] + z * q; }
  }
  if (look.outfit === 3) for (let i = 0; i < L[0]!.v; i++) { const y = pos[i * 3 + 1]!; if (y < 1.53) { const k = (1.53 - y) / 0.08; pos[i * 3]! *= 1 + k * k * 0.75; } } // without a collar the neck runs out into the shoulders
  reface(look.face, look.chin, look.shape, !!look.body, pos, nor, reg, (i) => { let w = 0; for (let j = 0; j < 4; j++) if (bi[i * 4 + j] === 4) w += bw[i * 4 + j]! / 255; return w; }, lid, ex);
  if (look.build) shape(look, pos, bi, bw, reg);
  const H = hips({ pos, nor, reg, bi, bw, tone, ex, lid, smi, card, dir }, idx, solid, look.body === 1 && look.outfit === 3);
  const g = new THREE.BufferGeometry(), at = (n: string, a: Int8Array | Uint8Array | Float32Array, k: number, unit = false) => g.setAttribute(n, new THREE.BufferAttribute(a, k, unit));
  at('position', H.pos, 3); at('normal', H.nor, 4, true); at('reg', H.reg, 1); at('aHair', H.tone, 4, true);
  at('aSk', H.ex, 4, true); at('aLid', H.lid, 4, true); at('aSmi', H.smi, 4, true); at('aCard', H.card, 4, true); at('aDir', H.dir, 4, true);
  at('skinIndex', H.bi, 4); at('skinWeight', H.bw, 4, true);
  g.setIndex(new THREE.BufferAttribute(H.idx, 1));
  g.userData['solid'] = H.solid; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
  if (lod || half) { cache.set(key, g); if (cache.size > 140) cache.delete(cache.keys().next().value!); } // the full one belongs to the player alone and goes when the look changes
  return g;
}

/** How far the skin at a place of the lower face goes with the jaw, for the hair that grows there. */
function jawOf(pos: Float32Array, ex: Uint8Array, n: number) {
  const W = 40, H = 40, S = 0.004, g = new Float32Array(W * H), c = new Uint16Array(W * H), at = (x: number, y: number) => Math.min(H - 1, Math.max(0, Math.floor((1.612 - y) / S))) * W + Math.min(W - 1, Math.max(0, Math.floor(x / S + W / 2)));
  for (let i = 0; i < n; i++) if (pos[i * 3 + 2]! > 0.02 && ex[i * 4 + 2]! < 40 && pos[i * 3 + 1]! < 1.612) { const k = at(pos[i * 3]!, pos[i * 3 + 1]!); g[k]! += ex[i * 4 + 3]!; c[k]!++; }
  return (x: number, y: number) => { if (y > 1.612) return 0; for (let q = Math.max(y, 1.553), d = 0; d < 14; d++) { const k = at(x * (1 - d * 0.05), q); if (c[k]) return g[k]! / c[k]!; } return 255; };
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
    skin, hair, col('#f3efe9'), col(EYES[look.eyes]!), lip,
    main, kind !== 'player' ? col('#f5f3ee') : look.outfit === 2 ? main : col(look.color % 3 === 1 ? '#dfe8f3' : '#f5f3ee'),
    col(kind === 'dealer' ? '#a5182a' : kind === 'guard' ? '#08080a' : accents[look.color % accents.length]!),
    suit ? main : light ? col('#2b3140') : col(look.color % 2 ? '#23262f' : '#3a3f4b'), col(look.color % 3 ? '#17120f' : '#3b2114'),
    hair.clone().lerp(col('#1a120d'), 0.35), look.extra === 2 ? col('#1c1c1f') : col('#8d6b2c'), col('#0b0d12'), main.clone().multiplyScalar(0.55), main.clone().multiplyScalar(light ? 0.8 : 0.62), col('#050505'), skin.clone().lerp(col('#4a1512'), 0.75),
  ];
}

const REST_L = new THREE.Vector3(Math.sin(0.66323), -Math.cos(0.66323), 0), REST_R = new THREE.Vector3(-REST_L.x, REST_L.y, 0);
const PALM_L = new THREE.Vector3(-Math.cos(0.66323), -Math.sin(0.66323), 0), PALM_R = new THREE.Vector3(-PALM_L.x, PALM_L.y, 0);
/** A dance from the chair: how long the way up takes, how far the chair rolls back, the step off it, and how far behind the chair's place the dancer stands. */
const WAY = 1.4, ROLL = 0.34, STEP = 0.42, GONE = BEHIND;
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), FWD = new THREE.Vector3(0, 0, 1);
const [B_HIPS, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_ARM_L, B_FORE_L, B_HAND_L, B_ARM_R, B_FORE_R, B_HAND_R, B_TH_L, B_SH_L, B_FT_L, B_TH_R, B_SH_R, B_FT_R] = Array.from({ length: 17 }, (_, i) => i) as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler();

const ss1 = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const dusts = new Map<number, THREE.Vector3[]>();
/** Points on the skin between the nose and the lip, in the head's space. */
function dustOn(look: Look) {
  const kd = look.age * 10000 + look.body + look.face * 2 + look.chin * 100, old = dusts.get(kd); if (old) return old; const l = meta.parts[look.body ? 'f_face' : 'm_face']![0], sk = skinOf(look.body ? 'f_face' : 'm_face', 0, look.age), p = sk.pos.map((q, i) => q * HEAD + (i % 3 === 1 ? Y0 : i % 3 ? Z0 : 0)), ix = new Uint16Array(data, base + l.idx, l.t * 3), h = meta.rest[look.body ? 'f' : 'm'][B_HEAD]!, k = 1, out: THREE.Vector3[] = [], tri: THREE.Triangle[] = []; reface(look.face, look.chin, 0, !!look.body, p, null, new Uint8Array(data, base + l.reg, l.v), () => 1);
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
  float a = clamp((w - f) / max(px, .03) + .5, 0., 1.); a = mix(a, w * 1.15, smoothstep(.9, 2.2, px)); a *= smoothstep(-.02, .04 + .04 * h, c.y); if (c.y > end || x < 0. || x > n) a = 0.; return vec2(a, mix(h, .5, smoothstep(1., 2.5, px)));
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
/** A thick line: part of somebody, for what must not go through them. */
export interface Solid { a: THREE.Vector3; b: THREE.Vector3; r: number }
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
  private u = { near: { value: true }, fit: { value: 0 }, lid: { value: 0 }, smile: { value: 0 }, gaze: { value: new THREE.Vector2() }, old: { value: 0 }, woman: { value: false }, pal: { value: [] as THREE.Color[] }, noHead: { value: 0 }, jaw: { value: 0 }, puck: { value: 0 }, grip: { value: 0 }, fist: { value: new THREE.Vector4() }, handL: { value: new THREE.Vector3() }, red: { value: 0 } };
  private t = Math.random() * 10;
  private phase = 0;
  private blend = 0; // 0 standing, 1 sitting
  private yaw = 0; private pitch = 0;
  private blink = 2 + Math.random() * 4;
  private look1 = 1; private at = new THREE.Vector2(); // where the eyes go next
  private reachT = 0; private reachD = 0; private reachP = new THREE.Vector3();
  private cheerT = 0;
  drink: DrinkShow | null = null; smoke: SmokeShow | null = null; /** Where the ashtray stands when this character sits. */ tray: Tray | null = null; near = true;
  private em: Emote | null = null; private emT = 0; private onEm: (n: number) => void = () => {}; private emN = 0;
  line: LineShow | null = null; private red = false; private redLeft = 0; private dust: THREE.InstancedMesh | null = null;
  constructor(look: Look, private kind: Uniform = 'player', /** The player's own character has all its hair; others have half, in wider strips. */ private fine = false) {
    this.look = look;
    this.mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0, /** the thinnest hairs cover a part of a pixel instead of all of it or nothing */ alphaToCoverage: true, /** the picture itself stays solid: the hair's alpha is only for the edges */ blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms['uPal'] = this.u.pal; s.uniforms['uNoHead'] = this.u.noHead; s.uniforms['uRed'] = this.u.red; s.uniforms['uJaw'] = this.u.jaw; s.uniforms['uPuck'] = this.u.puck; s.uniforms['uGrip'] = this.u.grip; s.uniforms['uFist'] = this.u.fist; s.uniforms['uHandL'] = this.u.handL; s.uniforms['uFit'] = this.u.fit; s.uniforms['uNear'] = this.u.near; s.uniforms['uWoman'] = this.u.woman; s.uniforms['uLid'] = this.u.lid; s.uniforms['uNoise'] = { value: grain() }; s.uniforms['uSmile'] = this.u.smile; s.uniforms['uGaze'] = this.u.gaze; s.uniforms['uOld'] = this.u.old;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nconst vec3 HC = vec3(0., 1.668, .002); const float HS = 1.13; const vec3 FING = vec3(${REST_L.x}, ${REST_L.y}, 0.), PALM = vec3(${PALM_L.x}, ${PALM_L.y}, 0.);\nattribute float reg; attribute vec4 aHair, aCard, aDir, aSk, aLid, aSmi; varying vec4 vSk; uniform float uLid, uSmile; varying float vReg; varying vec4 vCard; varying vec3 vDir; uniform vec3 uPal[17]; uniform float uNoHead, uJaw, uPuck, uGrip; uniform vec3 uHandL; uniform vec4 uFist; varying vec3 vPal; varying vec4 vLoc; varying float vRo; varying float vSkin; varying vec4 vEye;\nconst float RO[17] = float[17](${ROUGH.map((r) => r.toFixed(2)).join()});
// Closes the hand: the fingers roll in from the knuckles, the thumb comes over them. uFist: the left hand's three fingers and its index, then the right one's.
void fist(vec3 at, inout vec3 v, inout vec3 n) {
 float side = at.x > 0. ? 1. : -1.; vec2 F = side > 0. ? uFist.xy : uFist.zw; if (F.x + F.y < .004 || reg > 127.5) return; vec3 p = vec3(at.x * side, at.yz) - uHandL; float al = dot(p, FING), pa = dot(p, PALM); if (al < .02 || al > .21 || abs(pa) > .06 || abs(p.z) > .09) return;
 vec3 q = p, m = vec3(n.x * side, n.yz); float fi = aLid.x * 10., th = aLid.y;
 if (th > .002) { vec2 d = vec2(al - .034, p.z - .022) * (1. - .22 * F.x * th); float a = 1.2 * F.x * th, s = sin(a), o = cos(a); q = FING * (.034 + d.x * o + d.y * s) + PALM * (pa * (1. - .5 * F.x * th) + .022 * F.x * th); q.z = .022 - d.x * s + d.y * o; float nf = dot(m, FING); m = FING * (nf * o + m.z * s) + PALM * dot(m, PALM) + vec3(0., 0., m.z * o - nf * s); }
 else if (fi > 1.6) { float kn = fi > 4.5 ? .072 : fi > 3.5 ? .080 : .085; if (al > kn) { float c = fi < 2.5 ? F.y : F.x, u = al - kn, k = fi > 4.5 ? .70 : fi > 3.5 ? .95 : fi > 2.5 ? 1.1 : 1., l1 = .0245 * k, l2 = .0205 * k, t1 = 1.42 * c, t2 = t1 + 1.75 * c, t3 = t2 + .85 * c, pb = pa - (.3 * u + 5.5 * u * u) * min(1., c * 1.6), a = t1 * smoothstep(-.001, .009, u) + (t2 - t1) * smoothstep(l1 - .006, l1 + .006, u) + (t3 - t2) * smoothstep(l1 + l2 - .005, l1 + l2 + .005, u);
  float s = sin(a), o = cos(a), u1 = min(u, l1), u2 = clamp(u - l1, 0., l2), u3 = max(0., u - l1 - l2), x = kn + u1 * cos(t1) + u2 * cos(t2) + u3 * cos(t3) - pb * s, y = u1 * sin(t1) + u2 * sin(t2) + u3 * sin(t3) + pb * o; q = FING * x + PALM * y; q.z = p.z * (1. - .06 * c); float nf = dot(m, FING), np = dot(m, PALM); m = FING * (nf * o - np * s) + PALM * (nf * s + np * o) + vec3(0., 0., m.z); } }
 v = q + uHandL; v.x *= side; n = vec3(m.x * side, m.yz);
}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n { vec3 v0 = position; fist(position, v0, objectNormal); }`)
        // The mouth: what is below the line between the lips goes down with the jaw. The thin dark strip on that line is stretched into the opening.
        .replace('#include <begin_vertex>', `#include <begin_vertex>
 { vec3 n0 = normal; fist(position, transformed, n0); }
 // Something thin is held between the index and the middle finger: they open from the knuckles, just as far as it is thick.
 if (uGrip > 0. && reg < 127.5 && position.x > 0.) { vec3 p = position - uHandL; float al = dot(p, FING), k = max(0., al - .080) / .034; if (k > 0. && al < .19 && abs(dot(p, PALM)) < .034 && abs(p.z) < .05) transformed.z += (p.z > .0187 * (1. + .1 * k) ? .55 : -.45) * uGrip * k; }
 // Lips drawn together and forward.
 if (uPuck > 0. && reg > 127.5) { vec3 q = (position - HC) / HS; float w = exp(-pow(q.x / .034, 2.) - pow((q.y + .0605) / .02, 2.)) * smoothstep(.02, .07, q.z) * uPuck; transformed.x -= position.x * .46 * w; transformed.y += (q.y + .0605) * HS * .3 * w; transformed.z += .0095 * w; }
 if (reg > 127.5) { transformed += aLid.xyz * .016 * uLid + aSmi.xyz * .016 * uSmile; transformed.yz -= aSk.w * uJaw * vec2(1., .28); }`)
        .replace('#include <project_vertex>', `float hd = step(127.5, reg); int ri = int(reg - hd * 128. + .5); vPal = mix(uPal[ri], uPal[1] * .5 + uPal[0] * .06, aHair.y) * (aHair.x > 0. ? aHair.x * 1.5 : 1.); vRo = aHair.x > 0. ? .85 : aHair.w > 0. ? .97 : mix(RO[ri], .8, aHair.y); vSkin = ri == 0 ? 1. - aHair.y : 0.; vEye = vec4(normal, ri == 2 ? 1. : 0.); vLoc = vec4(position - HC, aHair.w); vCard = aCard; vReg = reg; vSk = aSk; vDir = vec3(0.);\n#ifdef USE_SKINNING\n if (aCard.w > 0.) vDir = normalMatrix * (bindMatrixInverse * (skinMatrix * (bindMatrix * vec4(aDir.xyz, 0.)))).xyz;\n#endif\n if (hd * uNoHead > .5) transformed = vec3(0., -9., 0.);\n#include <project_vertex>`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec4 vCard, vSk; uniform float uOld; uniform vec2 uGaze; varying vec3 vDir; varying vec3 vPal; varying vec4 vLoc; varying float vRo; varying float vSkin; varying vec4 vEye; uniform float uRed;
${VEINS}
${STRANDS}
${CARD}
#define CLOTHES
varying float vReg; uniform int uFit; uniform bool uWoman, uNear; uniform vec3 uHandL, uPal[17]; vec3 cl; int mi;
${CLOTH}
${SKIN}
float skH = 0., skR = -1., skW = 0., iris = 0., rooty = 0.;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= vPal; vec3 pal = vPal; float hs = .5; cl = vec3(0., 1., 0.); mi = int(vReg + .5); if (mi == 5 || mi == 8 || mi == 14) { diffuseColor.rgb += .02; pal += .055; } if (uNear && mi >= 5 && mi <= 14) { cl = cloth(vLoc.xyz + vec3(0., 1.668, .002), mi, uFit, uHandL, uWoman); if (cl.z > 1.5) diffuseColor.rgb = pal = uPal[6]; else if (cl.z > .5) diffuseColor.rgb = pal = uFit == 2 ? vec3(.75, .72, .66) : mix(uPal[5] * .4 + .035, uPal[6] * .8, mi == 6 ? 1. : 0.); diffuseColor.rgb *= cl.y; pal *= cl.y; } if (vLoc.w > .3) { float k = strands(vLoc.xyz, vLoc.w) * .58; diffuseColor.rgb *= k; pal *= k; } if (vCard.w > 0.) { vec2 k = hairs(vCard); if (k.x < .04) discard; diffuseColor.a = k.x; hs = k.y; float m = (.72 + .34 * k.y) * mix(.62, 1., smoothstep(0., .4, vCard.y)); diffuseColor.rgb *= m; pal *= m; } { vec3 q = vLoc.xyz / 1.13; bool hd = vReg > 127.5; int r = mi - (hd ? 128 : 0); float ao = vSk.x;
  if (r == 0 && vCard.w <= 0. && vLoc.w <= 0.) { float dark = 1. - smoothstep(.10, .45, dot(uPal[0], vec3(.4, .5, .1))); vec3 b0 = mix(vec3(dot(vPal, vec3(.33))), vPal, .80) * vec3(.97, .98, 1.02), c = uNear ? skinTone(b0, q, hd, uWoman, uOld, dark) : b0; float lip = vSk.y; vec3 lc = uWoman ? mix(uPal[4], c * vec3(.80, .50, .52), .3) : mix(uPal[4], c * vec3(.80, .50, .52), .7); if (lip > 0.) c = mix(c, mouthLines(lc, q, 1.), lip * .92); float up = max(smoothstep(-.012, .012, vLoc.y), smoothstep(.024, .006, vLoc.z)); if (hd && up > 0. && vSkin < .985) { float t = 1. - vSkin, px = length(fwidth(q)); rooty = t * up; float  d = mix(sn3(q * 900.), .5, smoothstep(.0006, .0022, px)); vec3 root = uPal[1] * .62 + uPal[0] * .014; c = mix(c, mix(skinTone(mix(vec3(dot(uPal[0], vec3(.33))), uPal[0], .80), q, hd, uWoman, uOld, dark), root, 1. - pow(1. - clamp(t * mix(.84, 1.05, smoothstep(.3, .7, d)), 0., .97), 2.2)), up); }
   c = mix(c, vec3(.17, .022, .022), smoothstep(.2, .8, vSk.z)); float bare = 1. - clamp(1. - vSkin, 0., 1.); skW = 1.; if (uNear) skH = skinHeight(q, hd, uOld, length(fwidth(q))) * (1. - .7 * lip); float oily = hd ? blob(vec3(abs(q.x), q.yz), vec3(0., .02, .095), vec3(.02, .06, .05)) : 0.; skR = mix(.56 - .12 * oily + (uNear ? .10 * (sn3(q * 260.) - .5) : 0.) + .25 * (1. - bare), uWoman ? .26 : .34, lip); if (rooty > .55) { skR = .98; skW = .4; } diffuseColor.rgb = pal = c * pow(vec3(ao), vec3(.85, 1.08, 1.14)); }
  else if (hd && r == 1 && vCard.w <= 0. && vLoc.w <= 0. && ao < .5) { diffuseColor.rgb = pal = uPal[10] * .12; skR = .95; }
  else if (hd && r == 10) { diffuseColor.rgb = pal = uPal[10] * .7; skR = .95; }
  else if (hd && (r == 2 || r == 3 || r == 15)) { if (vLoc.y < -.035) { float g1 = abs(fract(abs(vLoc.x) * 128.) - .5) * 2.; diffuseColor.rgb = pal = vec3(.86, .81, .72) * ao * (uNear ? 1. - .45 * smoothstep(.80, 1., g1) : 1.); skR = .3; skW = 0.; } else { vec4 e = eyeball(normalize(vEye.xyz), uPal[2], uPal[3], uPal[15], uGaze); iris = smoothstep(.40, .46, e.w) * smoothstep(1.02, .90, e.w); diffuseColor.rgb = pal = e.rgb * mix(.30, 1., ao) * mix(.45, 1., smoothstep(.0068, .0015, vLoc.y - .0034)); skR = .06; } } } if (uRed > .5 && vEye.w > .99 && vLoc.y > -.035) { vec4 v = veins(normalize(vEye.xyz)); diffuseColor.rgb = pal = mix(pal, v.rgb, v.a); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = skR > 0. ? skR : cl.z > .5 && cl.z < 1.5 ? .3 : vRo;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (uNear && mi >= 5 && mi <= 14) normal = tilt(-vViewPosition, normal, cl.x); if (vCard.w > 0.) normal = normalize(normal + normalize(vViewPosition) * .55); if (skW > .5 && uNear) normal = tilt(-vViewPosition, normal, skH);')
        // Hair shines in bands across its length: one the colour of the light, one the colour of the hair.
        .replace('#include <opaque_fragment>', `if (vCard.w > 0.) { outgoingLight -= (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * .85; vec3 T = normalize(vDir), V = normalize(vViewPosition), Nn = normalize(vNormal), H = normalize(V + normalize((viewMatrix * vec4(.15, 1., .25, 0.)).xyz)); float a = dot(normalize(T + Nn * (.10 + (hs - .5) * .3)), H), b = dot(normalize(T - Nn * (.12 - (hs - .5) * .3)), H); vec3 li = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(.012)); outgoingLight += min(li, vec3(1.5)) * ((vPal * .9 + .016) * pow(max(0., 1. - a * a), 45.) + (vPal * .55 + .004) * pow(max(0., 1. - b * b), 9.)) * .45 * smoothstep(.0, .35, vCard.y) * smoothstep(1.05, .55, vCard.y); }
if (skW > .5) { vec3 li = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(.02)); float l = dot(li, vec3(.33)); outgoingLight += diffuseColor.rgb * vec3(.14, .038, .022) * smoothstep(0., .12, l) * smoothstep(.75, .15, l); }
#include <opaque_fragment>`)
        // Light passes a little through skin, and cloth is brighter at a grazing angle.
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n float rim = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.);\n totalEmissiveRadiance += pal * mix(vec3(.10), vec3(.16, .055, .035) + .10, vSkin) * (skR > 0. ? (.10 + rim * .45) * vSk.x : .25 + rim * 1.4);
 if (iris > 0.) { vec3 g = uPal[3]; g = max(vec3(0.), mix(vec3(dot(g, vec3(.33))), g, 1.35)); totalEmissiveRadiance += iris * (pal * .75 + g * .19); } // the colour of the eyes shows in any light`);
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
    this.root.add(this.bones[0]!); this.bones[0]!.scale.setScalar(this.tall); this.u.handL.value.fromArray(rest[B_HAND_L]!); this.u.fit.value = this.look.outfit; this.u.old.value = AGE[this.look.age]!; this.u.woman.value = !!this.look.body;
    this.bones[0]!.updateMatrixWorld(true);
    const inv = rest.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    const sk = new THREE.Skeleton(this.bones, inv);
    this.paint();
    const make = (l: 0 | 1) => { const m = new THREE.SkinnedMesh(geometry(this.look, l, !l && !this.fine), this.mat); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = true; m.onBeforeShadow = () => m.geometry.setDrawRange(0, m.geometry.userData['solid']); m.onAfterShadow = () => m.geometry.setDrawRange(0, Infinity); /* the shadow needs no single hairs */ this.root.add(m); return m; };
    this.lo = make(1); this.full = () => { this.hi = make(0); this.hi.receiveShadow = true; this.full = null; }; if (this.far) this.hi = this.lo; else { this.full(); this.lo.visible = false; } // the detailed one is made when somebody comes close
    if (this.line) this.root.add(this.line.root); if (this.smoke) this.holdSmoke(); if (this.drink) this.root.add(this.drink.root); if (this.dust) { this.dust = null; this.powder(true); }
    this.wear();
  }
  /** How tall, beside the regular height. */
  get tall() { return HEIGHTS[this.look.height]!; }
  setLook(l: Look) { this.look = l; const no = this.u.noHead.value; this.build(); this.u.noHead.value = no; }
  setLod(far: boolean) { this.far = far; this.u.near.value = !far; if (!far && this.full) this.full(); if (this.hi !== this.lo) this.hi.visible = !far; this.lo.visible = far || this.hi === this.lo; if (!far) this.wear(); }
  private far = false; private full: (() => void) | null = null;
  /** In first person the camera is inside the head, so the head isn't drawn. */
  hideHead(on: boolean) { this.u.noHead.value = on ? 1 : 0; if (this.dust) this.dust.visible = !on; }
  /** The right hand goes to a point in the world and comes back. */
  reach(p: THREE.Vector3, seconds = 0.9) { this.reachP.copy(p); this.reachD = this.reachT = seconds; }
  cheer() { this.cheerT = 1.8; }
  eyePoint(out: THREE.Vector3) { return out.set(0, 0.108, 0.10).applyMatrix4(this.bones[B_HEAD]!.matrixWorld); }
  /** The name on the clothes. The tag is made when somebody first comes near enough to read it. */
  private label = ''; private badge: Badge | null = null;
  setName(name: string) { if (name === this.label) return; this.label = name; this.badge?.dispose(); this.badge = null; this.wear(); }
  private wear() { if (!this.label || this.far || !this.hi) return; this.badge ??= new Badge(this.label); if (this.badge.mesh?.parent) return; const l = this.look; this.root.add(this.badge.put(plates(this.hi.geometry, [l.body, l.outfit, l.build].join(), !!l.body, l.outfit === 3), this.hi.skeleton)); }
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
    if (seat) base.set(-seat.x, seat.y, seat.z + 0.01); else { base.set(-0.2, 1.06, 0.33); for (const w of this.walls.values()) { const o = w.x * base.x + w.z * base.z - (w.d - 0.13); if (o > 0) { base.x -= w.x * o * w.k; base.z -= w.z * o * w.k; } } }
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
    // The points stay where they are on the body, because the cloth and the skin are drawn by their place on it. The group around them brings the arm into its own space.
    const map = new Map<number, number>(), from: number[] = [], out: number[] = []; for (const i of idx) { let k = map.get(i); if (k === undefined) { k = map.size; map.set(i, k); from.push(i); } out.push(k); }
    const q = new THREE.BufferGeometry(); for (const name of ['position', 'normal', 'reg', 'aHair', 'aCard', 'aDir', 'aSk', 'aLid', 'aSmi']) { const a = g.attributes[name]; if (!a) continue; const n = a.itemSize, d = new Float32Array(from.length * n); from.forEach((i, k) => { for (let c = 0; c < n; c++) d[k * n + c] = a.getComponent(i, c); if (name === 'position') { const far = v1.fromArray(d, k * 3).sub(o).dot(REST_R); if (far < -0.36) v1.addScaledVector(REST_R, (far + 0.36) * 2).add(o).toArray(d, k * 3); } }); q.setAttribute(name, new THREE.BufferAttribute(d, n)); } /* the sleeve goes on out of the picture */
    q.setIndex(out); const m = new THREE.Mesh(q, this.mat), arm = new THREE.Group(); m.frustumCulled = false; m.castShadow = true; m.matrixAutoUpdate = false; m.matrix.makeBasis(REST_R, PALM_R, zz).transpose().multiply(m1.makeTranslation(-o.x, -o.y, -o.z)); arm.add(m); return arm;
  }
  /** How loud this person is in the call now, 0 to 1. */
  talk = 0; private said = 0;
  private folP = new THREE.Vector3(); private folT = 0; private folK = 0;
  /** The right hand goes to a point in the casino, for as long as this is called. */
  follow(p: THREE.Vector3) { this.folP.copy(p); this.folT = 0.06; }
  /** The way from the chair to the place for dancing, in seconds: 0 on the chair, WAY behind it. The chair rolls back and turns round with the player on it, the player gets up on its free side, and the chair goes home while they turn to the table. */
  private way = 0;
  /** The side the player turns to on the chair: 1 or -1. */ side = 1; /** How far to the left of the chair the dancer stands, where the chairs are close together. */ apart = 0;
  /** Where the chair is meanwhile: how far back from its place, and how far round. */
  chair = { back: 0, ry: 0 }; /** The hands are needed at the table: sit down quickly. */ private hurry = false; /** How far from the chair's place a dancer was, and how much of it is left after leaving the table. */ private from = new THREE.Vector2(); private left = 0;
  /** Off the chair, or on the way to or from it. This stays true for one more frame after the way back. */
  get up() { return this.way > 0; }
  /** Getting up to walk away, and whether the way from the chair is done. */
  rising = false; get risen() { return this.way >= WAY; }
  /** Stands on the floor again: the place of the character is now where `floor` was. */
  landed() { this.way = this.left = this.blend = 0; this.rising = false; }
  /** Stands behind a chair and sits down on it. The place of the character is now the chair's. */
  sitDown() { this.way = WAY; this.blend = 1; this.rising = false; this.hurry = true; }
  get away() { const a = this.way > 0 || this.was; this.was = this.way > 0; return a; } private was = false;
  get dancing() { return !!this.em && !!DANCES[this.em]; }
  /** Where this person stands on the floor, also while dancing behind the chair. */
  floor(out: THREE.Vector3) { const r = this.root.rotation.y, k = ss(0, WAY, this.way), d = GONE * k, a = this.apart * k; return out.set(this.root.position.x - Math.sin(r) * d + Math.cos(r) * a, 0, this.root.position.z - Math.cos(r) * d - Math.sin(r) * a); }
  /** A gesture. `beat` is called at each clap or knock. */
  emote(e: Emote, beat: (n: number) => void = () => {}) { if (e === 'cheer') return this.cheer(); this.em = e; this.emT = this.pose === 'sit' && this.drink?.put() ? -0.44 : 0; /* a glass on its way to the lips is put down first */ this.emN = 0; this.onEm = beat; }
  private inRoot(x: number, y: number, z: number, out: THREE.Vector3) { const h = this.bones[B_HEAD]!; h.updateWorldMatrix(true, false); return this.root.worldToLocal(out.set(x, y, z).applyMatrix4(h.matrixWorld)); }
  /** The nostrils, in the character's own space. */
  nose(out: THREE.Vector3) { this.root.updateWorldMatrix(true, false); this.bones[B_HEAD]!.updateWorldMatrix(true, false); return this.root.worldToLocal(out.set(0, 0.052 + noseOf(this.look.face)[0], 0.122 + noseOf(this.look.face)[1]).applyMatrix4(this.bones[B_HEAD]!.matrixWorld)); }
  /** How far to move the hips back, bend the back and bend the neck so that the nostrils reach a point. */
  private fit(to: THREE.Vector3, face: number): Fit {
    const r = meta.rest[this.look.body ? 'f' : 'm'], sit = this.pose === 'sit', H1 = this.tall, y0 = sit ? this.sit.seat + 0.105 : 0.95 * H1, o = (a: number, b: number) => [(r[a]![1] - r[b]![1]) * H1, (r[a]![2] - r[b]![2]) * H1] as const;
    const S = o(B_SPINE, B_HIPS), C = o(B_CHEST, B_SPINE), K = o(B_NECK, B_CHEST), H = o(B_HEAD, B_NECK), rot = (v: readonly [number, number], a: number) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)] as const;
    const cost = (s: number, l: number, n: number) => { let y = y0 + S[0], z = S[1] - s; for (const [v, a] of [[C, l * 0.6], [K, l], [H, l + n * 0.45], [[(0.052 + noseOf(this.look.face)[0]) * H1, (0.122 + noseOf(this.look.face)[1]) * H1] as const, l + n]] as const) { const q = rot(v, a); y += q[0]; z += q[1]; } return (y - to.y) ** 2 + (z - to.z) ** 2 + 0.004 * (l + n - face) ** 2 + 0.02 * s * s; };
    let b: [number, number, number] = [0.05, 0.8, 0.2], c = cost(...b); for (let d = 0.2; d > 0.002; d *= 0.72) for (let k = 0; k < 3; k++) for (const [i, e] of [[0, 0.4], [1, 1], [2, 1]] as const) for (const g of [-1, 1]) { const q = [...b] as [number, number, number]; q[i] += g * d * e; if (q[0] < 0 || q[0] > 0.24 || q[1] > 1.35 || q[2] < -0.5 || q[2] > 0.75) continue; const v = cost(...q); if (v < c) { c = v; b = q; } }
    return { slide: b[0], lean: b[1], neck: b[2] };
  }
  /** Some powder that stays under the nose. */
  private powder(on: boolean) {
    if (on === !!this.dust) return; if (!on) { this.dust!.removeFromParent(); this.dust!.dispose(); this.dust = null; return; }
    const at = dustOn(this.look), d = (this.dust = new THREE.InstancedMesh(grains(), powderMat(), at.length)), m = new THREE.Matrix4(), q = new THREE.Quaternion(); at.forEach((p, i) => d.setMatrixAt(i, m.compose(p, q, new THREE.Vector3().setScalar(0.0008 + ((i * 37) % 11) * 0.00011)))); d.frustumCulled = false; d.visible = !this.u.noHead.value; this.bones[B_HEAD]!.add(d);
  }
  private paint() { const p = palette(this.look, this.kind); this.u.red.value = this.red ? 1 : 0; this.u.pal.value = p; }
  dispose() { this.badge?.dispose(); this.stopLine(); this.smoke?.dispose(); this.smoke = null; this.drink?.dispose(); this.drink = null; this.mat.dispose(); this.hi.skeleton.dispose(); }

  /** The walls of this person's own space, by whom they are between, and the same walls in the chest's space for this moment. */
  walls = new Map<number, Wall>(); /** Has only just come into sight. */ get fresh() { return this.age < 0.6; } private age = 0; private inner: { n: THREE.Vector3; d: number }[] = [];
  private findWalls() {
    this.inner.length = 0; if (!this.walls.size) return; const c = this.bones[B_CHEST]!; c.updateWorldMatrix(true, false); m1.copy(this.root.matrixWorld).invert().multiply(c.matrixWorld); const o = v1.setFromMatrixPosition(m1), k = this.tall; m2.extractRotation(m1).transpose();
    for (const w of this.walls.values()) { const n = new THREE.Vector3(w.x, 0, w.z), d = (w.d + (1 - w.k) * 0.6 - n.dot(o)) / k; if (d < 0.95) this.inner.push({ n: n.applyMatrix4(m2), d }); }
  }
  /** Where the arms, the head, the back and the glass are now, as thick lines in the casino. */
  solids(): Solid[] {
    const L = this.lines, B = this.bones, at = (v: THREE.Vector3, i: number) => v.setFromMatrixPosition(B[i]!.matrixWorld); if (!L.length) for (let i = 0; i < 9; i++) L.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), r: [0.03, 0.036, 0.048, 0.03, 0.036, 0.048, 0.14, 0.1, 0][i]! });
    [B_ARM_L, B_ARM_R].forEach((s, i) => { const h = B[s + 2]!; at(L[i * 3]!.a, s + 2); L[i * 3]!.b.copy(i ? REST_R : REST_L).multiplyScalar(0.16).applyMatrix4(h.matrixWorld); at(L[i * 3 + 1]!.a, s + 1); at(L[i * 3 + 1]!.b, s + 2); at(L[i * 3 + 2]!.a, s); at(L[i * 3 + 2]!.b, s + 1); });
    at(L[6]!.a, B_HIPS); at(L[6]!.b, B_CHEST).y += 0.1; at(L[7]!.a, B_HEAD); L[7]!.b.set(0, 0.14, 0.02).applyMatrix4(B[B_HEAD]!.matrixWorld); const g = this.drink, on = g && g.end < 0 && g.root.scale.x > 0.5; L[8]!.r = on ? g.size.r : 0; if (on) { L[8]!.a.set(0, 0, 0).applyMatrix4(g.root.matrixWorld); L[8]!.b.set(0, g.size.h, 0).applyMatrix4(g.root.matrixWorld); }
    return L;
  }
  private lines: Solid[] = [];
  /** Keeps a hand on this side of the walls: first the fingers turn away, then the hand gives way. `held`: how far a cigarette sticks out behind the hand. */
  private stay(T: THREE.Vector3, F: THREE.Vector3, N: THREE.Vector3, long: number, held: number) {
    F.normalize(); for (let i = 0; i < 2; i++) for (const { n, d } of this.inner) {
      const wrist = n.dot(T) - (d - 0.055); if (wrist > 0) T.addScaledVector(n, -wrist);
      const tip = n.dot(T) + n.dot(F) * long - (d - 0.04); if (tip > 0) { F.addScaledVector(n, -Math.min(tip / long, Math.max(0, n.dot(F)) + 0.25)).normalize(); const more = n.dot(T) + n.dot(F) * long - (d - 0.04); if (more > 0) T.addScaledVector(n, -more); }
      if (held) { const end = n.dot(T) + n.dot(F) * 0.108 - n.dot(N) * held - (d - 0.015); if (end > 0) T.addScaledVector(n, -end); }
    }
  }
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
    const from = v0.set(0, 0, 0); for (let t = 0; t < 3; t++) for (const w of this.inner) { // an elbow that would go through a wall comes down and in, no more than it has to; between several walls it looks for the way that suits them all
      const room = w.d - 0.07 - w.n.dot(S) - w.n.dot(d) * c * l1, out = (q: THREE.Vector3) => w.n.dot(q) * s * l1 - room; if (out(p) <= 0.001) continue;
      from.add(w.n); const low = v5.copy(from).normalize().multiplyScalar(-0.9); low.y -= 0.8; low.addScaledVector(d, -low.dot(d)).normalize(); let a0 = 0, a1 = 1; for (let i = 0; i < 6; i++) { const m = (a0 + a1) / 2; if (out(v4.copy(p).lerp(low, m).normalize()) > 0) a0 = m; else a1 = m; } p.lerp(low, a1).normalize();
    }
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
    this.t += dt; this.age += dt;
    // A gesture: how much of it there is now, and what the back and the head do in it.
    let em = this.em, e = 0, eLean = 0, ePitch = 0, eYaw = 0, eRoll = 0; const et = (this.emT += dt);
    const late = this.pose === 'sit' && em && DANCES[em] ? WAY / 1.1 : 0; /* the time to sit down again */ if (em) { const D = EMOTES[em] + late; if (et >= D || this.pose === 'walk') em = this.em = null; else { e = Math.max(0, Math.min(1, et * 4.5, (D - et) * 4)); e = e * e * (3 - 2 * e); } }
    // A dance is done standing: a seated player gets up, steps behind the chair, and sits down again at the end or when the hands are needed.
    if (em && DANCES[em] && (this.reachT > 0 || this.folT > 0 || this.line || (this.drink && (this.pose === 'sit' && this.tray ? this.drink.busy : true)))) { this.emT = Math.max(this.emT, EMOTES[em] - (late ? 0 : 0.25)); this.hurry = true; } else if (!this.way) this.hurry = false;
    const out = this.pose === 'sit' && (this.rising || (!!em && !!DANCES[em] && et > 0 && et < EMOTES[em])); this.way = out ? Math.min(WAY, this.way + dt * (this.rising ? 1.7 : 1)) : Math.max(0, this.way - dt * (this.hurry ? 1.9 : 1.1)); if (this.pose !== 'sit' && this.way) { this.way = 0; this.left = 1; } /* left the table in the middle of a dance: walks on from there */ const W = this.way, rise = ss(0.66, 1.06, W); if (em && DANCES[em] && this.pose === 'sit') e *= ss(1.1, WAY, W);
    const D = em && DANCES[em] ? step(em, Math.max(0, et)) : null; if (D && this.walls.size) { // with somebody very close the body sways and steps less to the sides
      let k = 1; for (const w of this.walls.values()) { const f = this.floor(v1), r = this.root, x = f.x - r.position.x, z = f.z - r.position.z, c = Math.cos(r.rotation.y), s = Math.sin(r.rotation.y); k = Math.min(k, 1 - w.k * (1 - Math.max(0.15, Math.min(1, (w.d - w.x * (x * c - z * s) - w.z * (x * s + z * c) - 0.3) / 0.12)))); }
      const less = D.x * (1 - k); D.x *= k; D.z *= k; D.roll *= 0.4 + 0.6 * k; if (em === 'dance') for (const f of D.feet) f[0]! -= less;
    }
    if (D) { eLean = D.lean; ePitch = D.pitch; eYaw = D.yaw; eRoll = D.roll; }
    if (em === 'rage') { const h = Math.abs(Math.cos((et - 0.22) * Math.PI / 0.36)); eLean = 0.3 - 0.16 * h; ePitch = 0.2 - 0.3 * h; eYaw = Math.sin(et * 15) * 0.16; }
    if (em === 'laugh') { eLean = 0.1 + Math.abs(Math.sin(et * 9)) * 0.05; ePitch = -0.34 + Math.sin(et * 18) * 0.05; } else if (em === 'facepalm') { ePitch = 0.36; eYaw = Math.sin(et * 5) * 0.16; } else if (em === 'bow') { eLean = 0.62 * ss(0.1, 0.9, et) * (1 - ss(1.4, 2.1, et)); ePitch = 0.25; } else if (em === 'bang') { eLean = 0.12; ePitch = 0.12; } else if (em === 'kiss') { ePitch = -0.1; eLean = et > 0.8 ? 0.06 : 0; }
    // The mouth: laughing and cheering open it, a voice in the call moves it, and a kiss, a puff or a sip draws the lips together.
    this.said += (this.talk * (0.62 + 0.38 * Math.sin(this.t * 17 + Math.sin(this.t * 7.3) * 2)) - this.said) * Math.min(1, dt * 20);
    this.u.jaw.value = Math.max(em === 'laugh' ? e * (0.014 + 0.012 * Math.abs(Math.sin(et * 9))) : 0, em === 'rage' ? e * (0.008 + 0.014 * Math.abs(Math.sin(et * 7))) : 0, this.cheerT > 0 ? 0.017 * Math.min(1, this.cheerT * 3) : 0, this.said > 0.03 ? this.said * 0.015 : 0);
    this.u.puck.value = Math.max(em === 'kiss' ? ss(0.2, 0.5, et) * (1 - ss(1.0, 1.35, et)) : 0, this.smoke && !this.smoke.over ? this.smoke.mouth * 0.55 : 0, this.drink ? this.drink.lift * 0.5 : 0, this.said > 0.03 ? Math.max(0, Math.sin(this.t * 5.1)) * 0.5 : 0);
    const grip = this.smoke && !this.smoke.over && this.smoke.end < 0 ? GRIP[this.smoke.kind]! : 0; this.u.grip.value += (grip - this.u.grip.value) * Math.min(1, dt * 10); if (grip === 0 && this.u.grip.value < 0.0003) this.u.grip.value = 0;
    // Which hand comes down on the table: the right one, or the left while the right one holds a glass; in anger both, but not the one with the cigarette.
    const full = !!this.drink && this.drink.end < 0 && !(this.pose === 'sit' && this.tray), lit = !!this.smoke && !this.smoke.over, hits = (L: boolean) => (L ? full || (em === 'rage' && !lit) : !full);
    // Fists for banging, and in the disco the hand that points has one finger out.
    { const f = this.u.fist.value, blow = em === 'rage' || em === 'bang' ? e : 0, left = hits(true) && !lit ? blow : 0, right = hits(false) ? blow : 0, w = D?.point ? e : 0, k = Math.min(1, dt * 14), to = [Math.max(left, D?.point === 1 ? w : 0), left, Math.max(right, D?.point === -1 ? w : 0), right]; (['x', 'y', 'z', 'w'] as const).forEach((c, i) => { f[c] += (to[i]! - f[c]) * k; if (f[c] < 0.002 && !to[i]) f[c] = 0; }); }
    const sm = this.smoke; if (sm && !sm.over) ePitch -= sm.head * 0.2;
    const dr = this.drink; if (dr) ePitch -= dr.tip * (dr.kind === 2 ? 0.5 : 0.22 + dr.angle * 0.12);
    const B = this.bones, t = this.t, sitting = this.pose === 'sit' ? 1 : 0;
    this.blend += Math.sign(sitting - this.blend) * Math.min(Math.abs(sitting - this.blend), dt * 2.2);
    const s = Math.min(this.blend * this.blend * (3 - 2 * this.blend), 1 - rise), w = this.pose === 'walk' ? Math.min(1, this.speed / 1.2) : 0;
    this.phase += dt * (this.pose === 'walk' ? 2.2 + this.speed * 2.6 : 0);
    const ph = this.phase, br = Math.sin(t * 1.5) * 0.006;
    const T = new THREE.Vector3(), P = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3();

    const H1 = this.tall;
    B[B_HIPS]!.position.set(Math.sin(ph) * 0.014 * w + (w || s ? 0 : Math.sin(t * 0.5) * 0.012), 0.95 * H1 - s * (0.95 * H1 - this.sit.seat - 0.105) - 0.012 * w + Math.abs(Math.sin(ph)) * 0.022 * w, 0);
    B[B_HIPS]!.quaternion.setFromEuler(e1.set(0, Math.sin(ph) * 0.09 * w, 0));
    const lean0 = s * 0.10 + w * 0.045 + (this.pose === 'dealer' ? 0.05 : 0) + this.reachLean(), ln = this.line && this.line.t < LINE_S ? this.line : null, K = ln?.k ?? 0, lean = ln ? lean0 + (ln.fit.lean - lean0) * K : lean0 + eLean * e + 0.34 * ss(0.45, 0.75, W) * (1 - ss(0.78, 1.08, W));
    const dk = D ? e * (1 - s) : 0; if (D) { const c = Math.cos(D.spin), n = Math.sin(D.spin); B[B_HIPS]!.position.x += (D.x * c + D.z * n) * dk; B[B_HIPS]!.position.y += D.y * dk; B[B_HIPS]!.position.z += (D.z * c - D.x * n) * dk; B[B_HIPS]!.quaternion.setFromEuler(e1.set(0, (D.spin > Math.PI && e < 1 ? D.spin - Math.PI * 2 : D.spin) * dk + D.twist * dk, 0)); }
    const round = Math.PI * ss(0.2, 0.74, W), home = ss(0.98, WAY, W), gone = ss(0.94, 1.16, W), fwd = STEP * ss(0.6, 0.98, W); this.chair.back = ROLL * (ss(0, 0.42, W) - gone); this.chair.ry = this.side * (round + Math.PI * gone);
    if (this.left > 0) { this.left = Math.max(0, this.left - dt * 2.5); const h = B[B_HIPS]!.position; h.x += this.from.x * this.left; h.z += this.from.y * this.left; }
    if (W > 0) { const h = B[B_HIPS]!, x0 = h.position.x, z0 = h.position.z; h.position.x += Math.sin(round) * fwd * this.side; h.position.z += Math.cos(round) * fwd - ROLL * ss(0, 0.42, W) + (ROLL + STEP - GONE) * home; h.position.x += this.apart * home; h.quaternion.premultiply(q1.setFromAxisAngle(UP, this.side * (round + Math.PI * home))); this.from.set(h.position.x - x0, h.position.z - z0); }
    if (ln) B[B_HIPS]!.position.z = -ln.fit.slide * K;
    B[B_SPINE]!.quaternion.setFromEuler(e1.set(lean * 0.6 + br, -Math.sin(ph) * 0.05 * w, Math.sin(t * 0.5) * 0.008 - (ln ? (ln.x / 0.52) * K : 0) + eRoll * e));
    B[B_CHEST]!.quaternion.setFromEuler(e1.set(lean * 0.4 + br, -Math.sin(ph) * 0.1 * w + (D ? D.chest * e : 0), 0));
    this.yaw += (THREE.MathUtils.clamp(this.headYaw + (w ? 0 : Math.sin(t * 0.37) * 0.10 * Math.sin(t * 0.11)), -1.25, 1.25) - this.yaw) * Math.min(1, dt * 7);
    this.pitch += (this.headPitch + s * 0.18 + (this.pose === 'dealer' ? 0.22 : 0) - lean0 * 0.8 - this.pitch) * Math.min(1, dt * 7);
    const pit = ln ? this.pitch + (ln.fit.neck - this.pitch) * K - ln.back * 0.42 : this.pitch + ePitch * (em ? e : 1), yw = this.yaw * (1 - K) * (1 - (sm ? sm.mouth * 0.7 : 0)) * (1 - (dr ? dr.lift : 0)) + eYaw * e;
    B[B_NECK]!.quaternion.setFromEuler(e1.set(pit * 0.45, yw * 0.4, 0));
    B[B_HEAD]!.quaternion.setFromEuler(e1.set(pit * 0.55 + Math.sin(t * 0.7) * 0.012 * (1 - K), yw * 0.6, Math.sin(t * 0.43) * 0.014 * (1 - K)));

    // Legs. The thighs of a seated player go down a little to the knees, so that the knees stay under the table's edge.
    const SLOPE = -([0.075, 0.065, 0.085, 0.1][this.look.build]! + 0.02 + (this.look.body && this.look.outfit === 3 ? 0.04 : 0)) / 0.42;
    for (const L of [true, false]) {
      const x = L ? 1 : -1, sw = Math.sin(ph + (L ? 0 : Math.PI)), up = Math.max(0, Math.cos(ph + (L ? 0 : Math.PI)));
      const a = sw * 0.46 * w, k = up * 0.85 * w + 0.05 * w;
      d1.set(x * 0.02, -Math.cos(a), Math.sin(a)); d2.set(0, -Math.cos(a - k), Math.sin(a - k));
      T.set(x * 0.13, SLOPE, 1).normalize(); d1.lerp(T, s).normalize();
      T.set(x * 0.02, -1, L ? 0.12 : -0.02).normalize(); d2.lerp(T, s).normalize();
      const [th, sh, ft] = L ? [B_TH_L, B_SH_L, B_FT_L] : [B_TH_R, B_SH_R, B_FT_R];
      if (D && dk > 0) { // the feet stay on the floor while the hips move over them
        const J = B[th]!.position, K1 = B[sh]!.position, K2 = B[ft]!.position, f = D.feet[L ? 0 : 1], c = Math.cos(-D.twist), n = Math.sin(-D.twist), X = J.x + (f[0]! - D.x) / H1, Z = J.z + (f[2]! - D.z) / H1, l1 = K1.length(), l2 = K2.length();
        v1.set(X * c + Z * n - J.x, -l1 - l2 + (f[1]! - D.y) / H1, Z * c - X * n - J.z); if (s === 0) v1.lerp(v4.set(x * 0.02 * (l1 + l2), -l1 - l2, 0), 1 - dk); const len = Math.min(v1.length(), (l1 + l2) * (1 - 0.002 * dk)), dd = v1.normalize(), q = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), p = v2.set(x * 0.12, 0, 1).addScaledVector(dd, -dd.z - x * 0.12 * dd.x).normalize();
        v3.copy(dd).multiplyScalar(q).addScaledVector(p, Math.sqrt(Math.max(0, 1 - q * q))).normalize(); v4.copy(dd).multiplyScalar(len).addScaledVector(v3, -l1).normalize(); if (s === 0) { d1.copy(v3); d2.copy(v4); } else { d1.lerp(v3, dk).normalize(); d2.lerp(v4, dk).normalize(); }
      }
      if (W > 0 && rise < 1) { // on the way from the chair: the feet come in under the seat, go down to the floor, and stay there while the hips go up over them
        const J = v5.copy(B[th]!.position).multiplyScalar(H1), l1 = B[sh]!.position.length() * H1, l2 = B[ft]!.position.length() * H1, hy = B[B_HIPS]!.position.y, y1 = this.sit.seat + 0.105, low = ss(0.5, 0.82, W), in1 = 0.15 * ss(0, 0.3, W), sl = Math.hypot(0.13, SLOPE, 1), sy = y1 + J.y + (l1 * SLOPE) / sl - l2 * 0.993, sz = J.z + l1 / sl + (L ? 0.12 : -0.02) * l2 - in1;
        v1.set(x * 0.02 * (l1 + l2) * low + x * 0.129 * l1 * (1 - low), sy + (0.95 * H1 + J.y - l1 - l2 - sy) * low - hy - J.y, sz + (STEP + J.z - sz) * low - fwd - J.z);
        const len = Math.min(v1.length(), (l1 + l2) * 0.999), dd = v1.normalize(), q = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), p = v2.set(x * 0.1, 0.25, 1).addScaledVector(dd, -(x * 0.1 * dd.x + 0.25 * dd.y + dd.z)).normalize(), k = ss(0, 0.2, W);
        v3.copy(dd).multiplyScalar(q).addScaledVector(p, Math.sqrt(Math.max(0, 1 - q * q))).normalize(); v4.copy(dd).multiplyScalar(len).addScaledVector(v3, -l1).normalize(); d1.lerp(v3, k).normalize(); d2.lerp(v4, k).normalize();
      }
      this.limb(th, sh, DOWN, d1, d2);
      B[ft]!.quaternion.setFromUnitVectors(FWD, T.set(x * 0.12, sw * 0.12 * w - s * 0.16, 1).normalize()).premultiply(q1.copy(B[th]!.quaternion).multiply(B[sh]!.quaternion).invert());
    }
    // Arms, in the chest's space (its origin is at 1.28 m when standing)
    const wide = (this.look.body ? 0.155 : 0.185) + [0, -0.008, 0.018, 0.05][this.look.build]!, chestY = 1.28 + (B[B_HIPS]!.position.y - 0.95 * H1), /** A place on the table, for a chest that is higher or lower than usual. */ felt = (v: THREE.Vector3) => { v.y += (1 - H1) * 0.33; return v.multiplyScalar(1 / H1); };
    const cheer = this.cheerT > 0 ? Math.min(1, this.cheerT * 3, (1.8 - this.cheerT) * 5) : 0;
    if (this.cheerT > 0) this.cheerT -= dt;
    this.findWalls();
    for (const L of [true, false]) {
      const x = L ? 1 : -1, sw = -Math.sin(ph + (L ? 0 : Math.PI));
      T.set(x * (wide + 0.065), -0.36 + Math.abs(sw) * 0.04 * w, 0.03 + sw * 0.2 * w); P.set(x * 0.35, 0, -1);
      F.set(x * 0.06, -1, 0.12 + sw * 0.35 * w); N.set(-x, -0.1, 0.1);
      if (s > 0) { const on = s * (1 - ss(0, 0.26, W)), over = s * Math.sin(Math.min(1, W / 0.26) * Math.PI); T.x += x * 0.06 * s; // the hands leave the table before the chair does, over the knees
        T.lerp(felt(v1.set(x * (0.15 + (L ? 0.02 : 0)), this.sit.table + 0.035 - chestY + Math.sin(t * 0.9 + x) * 0.003, this.sit.reach - 0.12 - lean * 0.1)), on);
        P.lerp(v1.set(x * 0.9, -0.7, -0.4), on); F.lerp(v1.set(-x * 0.42, -0.05, 1), on); N.lerp(v1.set(0, -1, 0), on); T.y += over * 0.07; T.x += x * over * 0.08;
      } else if (this.pose === 'dealer') {
        T.set(x * 0.2, 0.93 + 0.035 - chestY, 0.32); P.set(x * 1, -0.6, -0.5); F.set(-x * 0.35, -0.1, 1); N.set(0, -1, 0);
      }
      if (this.folded) { T.set(x * (L ? 0.035 : 0.05), -0.4 + (L ? 0.015 : 0), L ? 0.225 : 0.195); P.set(x, -0.3, -0.35); F.set(-x * 0.75, -0.75, 0.12); N.set(0, 0.1, -1); }
      if (cheer) { T.lerp(v1.set(x * 0.3, 0.42 + Math.sin(t * 14 + x) * 0.03, 0.16), cheer); P.lerp(v1.set(x, -0.3, 0), cheer); F.lerp(v1.set(0, 1, 0.1), cheer); N.lerp(v1.set(0, 0, 1), cheer); }
      if (em && !ln) { // where the hands go in each gesture
        const k = e, g = (tx: number, ty: number, tz: number, px: number, py: number, pz: number, fx: number, fy: number, fz: number, nx: number, ny: number, nz: number) => { T.lerp(s && (em === 'rage' || em === 'bang') ? felt(v1.set(tx, ty, tz)) : v1.set(tx, ty, tz), k); P.lerp(v1.set(px, py, pz), k); F.lerp(v1.set(fx, fy, fz), k); N.lerp(v1.set(nx, ny, nz), k); };
        if (em === 'wave' && !L) g(-0.33, 0.4, 0.14, -1, -0.5, 0, Math.sin(et * 11) * 0.5, 1, 0.08, 0, 0, 1);
        else if (em === 'clap') { const c = Math.abs(Math.sin(et * 9)); g(x * (0.035 + 0.1 * c), 0.03, 0.31, x, -0.7, -0.2, -x * 0.12, 0.75, 0.7, -x, 0, 0); }
        else if (em === 'laugh') g(x * 0.1, -0.17, 0.2, x, -0.4, -0.3, -x, 0.05, 0.25, 0, 0, -1);
        else if (em === 'facepalm' && !L) { const h = this.toChest(this.inRoot(-0.012, 0.135, 0.105, v5.clone())); g(h.x - 0.055, h.y - 0.095, h.z + 0.055, -1, -0.7, 0.1, 0.42, 0.85, -0.3, 0, -0.1, -1); }
        else if (em === 'kiss' && !L) { const o = ss(0.75, 1.15, et); g(-0.07 - 0.05 * o, 0.19 + 0.02 * o, 0.21 + 0.24 * o, -1, -0.8, 0, 0.4 * (1 - o), 0.9 - 0.7 * o, -0.25 + 1.25 * o, 0, o, -1 + o); }
        else if (D) { const h = D.hands[L ? 0 : 1] as Parameters<typeof g>; g(...h); T.z += 0.32 * k * (1 - k); } // on the way in and out the hands pass in front of the body
        else if (em === 'rage' && hits(L)) { const h = Math.abs(Math.cos((et - 0.22) * Math.PI / 0.36)) ** 0.7, y0 = s ? this.sit.table + 0.05 - chestY + 0.05 : -0.12; g(x * 0.17, y0 + 0.36 * h, 0.36 - 0.12 * h, x, -0.2, -0.5, -x * 0.1, 0.1 + 0.7 * h, 1, -x, -0.35, 0); } // both fists at once
        else if (em === 'bang' && hits(L)) { const h = Math.abs(Math.cos(((et - 0.25) * Math.PI) / 0.42)) ** 0.8, y0 = s ? this.sit.table + 0.045 - chestY : -0.12; g(x * 0.2, y0 + 0.2 * h, 0.33, x, -0.3, -0.4, -x * 0.15, 0.1, 1, -x * 0.7, -0.7, 0); }
        else if (em === 'bow' && !L) g(-0.03, -0.12, 0.2, -1, -0.4, -0.3, 1, 0.05, 0.2, 0, 0, -1);
      }
      if (!L && this.reachT > 0) {
        this.reachT -= dt;
        const k = Math.sin(Math.min(1, Math.max(0, 1 - this.reachT / this.reachD)) * Math.PI), kk = k * k * (3 - 2 * k) * (1 - ss(0, 0.4, W));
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
      if (!L && dr && !ln) this.drinkHand(dr, T, P, F, N, this.pose === 'sit' && this.blend > 0.5 ? 1 : 0);
      if (L && sm && !sm.over && !ln) this.smokeHand(sm, T, P, F, N, s, em === 'clap' || D || (em === 'rage' && hits(true)) || (em === 'bang' && hits(true)) || em === 'laugh' ? 1 - e : 1);
      if (this.inner.length) this.stay(T, F, N, (L ? this.u.fist.value.x : this.u.fist.value.z) > 0.5 ? 0.1 : 0.175, L && sm && !sm.over ? (sm.kind === 2 ? 0.09 : 0.063) : 0);
      this.arm(L, T, P, F, N);
    }
    if (em && (em === 'clap' || em === 'bang' || em === 'rage' || D)) { const n = em === 'clap' ? Math.floor((et * 9) / Math.PI) : D ? Math.floor((et * DANCES[em]!) / 60) : em === 'rage' ? Math.floor((et - 0.04) / 0.36) : Math.floor((et - 0.04) / 0.42); if (n > this.emN && et < EMOTES[em] - 0.3) { this.emN = n; this.onEm(n); } }
    // Blinking: for a moment the eyeballs take the colour of the lids.
    this.blink -= dt;
    // The lids come down and go up; in a laugh the eyes narrow, and they wander a little by themselves.
    const glad = Math.max(em === 'laugh' ? e : 0, em === 'kiss' ? e * 0.4 : 0, D ? e * 0.6 : 0, this.cheerT > 0 ? Math.min(1, this.cheerT * 3) : 0), k = Math.min(1, dt * 9);
    this.u.lid.value = Math.max(this.blink < 0.16 ? Math.sin((Math.max(0, this.blink) / 0.16) * Math.PI) : 0, em === 'laugh' ? e * 0.42 : 0, em === 'kiss' ? e * 0.8 * (1 - ss(0.9, 1.3, et)) : 0, em === 'facepalm' ? e : 0);
    this.u.smile.value += (glad - (em === 'rage' ? e * 0.35 : 0) - this.u.smile.value) * k;
    if ((this.look1 -= dt) < 0) { this.look1 = 0.7 + Math.random() * 2.6; const far = Math.random() < 0.3 ? 0.2 : 0.07; this.at.set((Math.random() - 0.5) * 2 * far, (Math.random() - 0.5) * far); } this.u.gaze.value.lerp(this.at, Math.min(1, dt * 26));
    if (this.blink < 0) this.blink = 1.8 + Math.random() * 4;
    if (dr) { dr.update(dt, this.near && !(ln && !(this.tray && s > 0.5))); if (dr.over) { dr.dispose(); this.drink = null; } }
    if (sm) {
      this.root.updateWorldMatrix(true, true); const tip = sm.stick.localToWorld(new THREE.Vector3(0, 0.06, 0)), mouth = this.inRoot(0, 0.032, 0.125, new THREE.Vector3()), fwd = v5.set(0, -0.12, 1).transformDirection(B[B_HEAD]!.matrixWorld).clone();
      sm.update(dt, t, this.pose === 'sit' && (s > 0.9 || (W > 0 && !sm.toTray)) ? this.tray : null, tip, this.root.worldToLocal(tip.clone()), this.root.localToWorld(mouth), fwd, this.root.parent, this.near && this.root.visible); if (sm.over) { sm.dispose(); this.smoke = null; }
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
