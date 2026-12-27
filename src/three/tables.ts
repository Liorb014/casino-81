import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { t as tr } from '../i18n.ts';
import { BJ, DEALER, PK, RL, SEATS, SL, bjPoint, pkPoint, ropePosts, slotX, tablePose, toWorld, type Game, type Pose } from '../../shared/layout.ts';
import { randomLook, type Look } from '../../shared/look.ts';
import { RBETS, WHEEL_ORDER, betAt, colorOf } from '../../shared/roulette.ts';
import { PAYS, SLICES, SYMBOLS } from '../../shared/wheel.ts';
import { MAX_X, multAt } from '../../shared/crash.ts';
import { HAND_NAMES } from '../../shared/poker.ts';
import { SPIN_MS, STRIP } from '../../shared/slots.ts';
import { TINTS } from '../../shared/tint.ts';
import { Card, ChipField, columns, share, type Stack } from './pieces.ts';
import { Person } from './people.ts';
import { ARC, FONT, GAME_COLOR, bjTop, crashTop, dropLabel, glow, label, neon, payGlass, pen, pkTop, reelStrip, rlTop, slotArt, tex, topper, rouletteRing, wheelFace, wheelTop, wood, type Top } from './textures.ts';
import { sound } from '../sound.ts';

export const TOP_Y = 0.93, STOOL_Y = 0.66;
export const money = (n: number) => n.toLocaleString('en-US');
type Piece = { g: THREE.BufferGeometry; m: THREE.Material };
interface Kit { pieces: Piece[]; hit: THREE.BufferGeometry }
let chairs: Piece[] | null = null;

let M: ReturnType<typeof makeMats>;
function makeMats() {
  const w = wood();
  return {
    gold: new THREE.MeshStandardMaterial({ color: '#d9b25f', metalness: 1, roughness: 0.28 }),
    wood: new THREE.MeshStandardMaterial({ map: w, roughness: 0.38 }), dark: new THREE.MeshStandardMaterial({ color: '#17110f', roughness: 0.5 }),
    leather: new THREE.MeshStandardMaterial({ color: '#2a1512', roughness: 0.42 }), seat: new THREE.MeshStandardMaterial({ color: '#7a1428', roughness: 0.5 }), chrome: new THREE.MeshStandardMaterial({ color: '#c9ccd4', metalness: 1, roughness: 0.18 }),
    shade: new THREE.MeshBasicMaterial({ map: glow(), color: '#000', transparent: true, opacity: 0.75, depthWrite: false }),
    ivory: new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.15 }),
  };
}
const topMat = (t: Top) => new THREE.MeshStandardMaterial({ map: t.t, roughness: 0.92 });
/** A flat shape in the table's own x and z, with the picture's coordinates. */
function flat(shape: THREE.Shape, y: number, t?: Top, seg = 48) {
  const g = new THREE.ShapeGeometry(shape, seg), p = g.attributes['position'] as THREE.BufferAttribute, uv = g.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = -p.getY(i); p.setXYZ(i, x, y, z); if (t) uv.setXY(i, (x - t.x0) / t.w, 1 - (z - t.z0) / t.h); }
  g.computeVertexNormals(); return g;
}
function wallOf(pts: THREE.Vector2[], y0: number, y1: number, closed = true) {
  const v: number[] = [], uv: number[] = [], ix: number[] = []; let len = 0; const n = pts.length;
  for (let i = 0; i <= (closed ? n : n - 1); i++) { const p = pts[i % n]!; if (i) len += p.distanceTo(pts[(i - 1) % n]!); v.push(p.x, y0, -p.y, p.x, y1, -p.y); uv.push(len, 0, len, 0.6); if (i) { const k = i * 2; ix.push(k - 2, k, k - 1, k, k + 1, k - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function rail(pts: THREE.Vector2[], y: number, r: number, closed: boolean) { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, y, -p.y)), closed, 'centripetal'); return new THREE.TubeGeometry(c, pts.length * 3, r, 10, closed).applyMatrix4(new THREE.Matrix4().makeTranslation(0, y * 0.35, 0).multiply(new THREE.Matrix4().makeScale(1, 0.65, 1))); }
const clean = (g: THREE.BufferGeometry) => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k); return h; };
function join(list: Piece[]): Piece[] {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>(); for (const p of list) by.set(p.m, [...(by.get(p.m) ?? []), clean(p.g)]);
  return [...by].map(([m, g]) => ({ m, g: mergeGeometries(g)! }));
}
/** The low back of a chair: a bent cushion with a front, a back and rounded edges. */
function chairBack() {
  const a0 = Math.PI * 0.72, a1 = Math.PI * 1.28, r0 = 0.205, r1 = 0.225, s = new THREE.Shape(), N = 14, at = (r: number, i: number): [number, number] => { const a = a0 + ((a1 - a0) * i) / N; return [Math.sin(a) * r, -Math.cos(a) * r]; };
  s.moveTo(...at(r1, 0)); for (let i = 1; i <= N; i++) s.lineTo(...at(r1, i)); for (let i = N; i >= 0; i--) s.lineTo(...at(r0, i)); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.144, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, STOOL_Y + 0.098, 0);
}
/** A chair that looks along +z. Each stands on its own, because a player who gets up to dance rolls it back and turns on it. */
export function stool(): Piece[] {
  M ??= makeMats(); const at = (g: THREE.BufferGeometry) => g;
  return (chairs ??= join([
    { m: M.seat, g: at(new THREE.CylinderGeometry(0.2, 0.185, 0.075, 24).translate(0, STOOL_Y - 0.03, 0)) }, { m: M.gold, g: at(new THREE.TorusGeometry(0.19, 0.012, 6, 28).rotateX(Math.PI / 2).translate(0, STOOL_Y - 0.065, 0)) },
    { m: M.chrome, g: at(new THREE.CylinderGeometry(0.026, 0.03, STOOL_Y - 0.08, 12).translate(0, STOOL_Y / 2 - 0.04, 0)) }, { m: M.chrome, g: at(new THREE.CylinderGeometry(0.07, 0.2, 0.035, 24).translate(0, 0.02, 0)) },
    { m: M.chrome, g: at(new THREE.TorusGeometry(0.155, 0.011, 6, 24).rotateX(Math.PI / 2).translate(0, 0.26, 0.03)) },
    // a low back
    { m: M.seat, g: at(chairBack()) }, { m: M.chrome, g: at(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8).translate(0, STOOL_Y + 0.05, -0.2)) },
  ]));
}
const shadow = (w: number, d: number, x: number, z: number): Piece => ({ m: M.shade, g: new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.02, z) });

const kits = new Map<Game, Kit>();
export function kit(game: Game): Kit {
  const old = kits.get(game); if (old) return old;
  M ??= makeMats();
  const P: Piece[] = []; let hit: THREE.BufferGeometry;
  if (game === 'blackjack') {
    const back = 0.18, r = BJ.r, a0 = Math.asin(back / r), pts: THREE.Vector2[] = [];
    const n = 44; for (let i = 0; i <= n; i++) { const a = -a0 + (i / n) * (Math.PI + 2 * a0); pts.push(new THREE.Vector2(Math.cos(a) * r, -BJ.cz - Math.sin(a) * r)); }
    const t = bjTop(), sh = new THREE.Shape(pts), g = flat(sh, TOP_Y, t); hit = g;
    P.push({ m: topMat(t), g }, { m: M.wood, g: wallOf(pts, TOP_Y - 0.17, TOP_Y) }, { m: M.dark, g: flat(sh, TOP_Y - 0.165).scale(1, 1, 1) });
    P.push({ m: M.leather, g: rail(pts.map((p) => new THREE.Vector2(p.x * 0.985, p.y)), TOP_Y + 0.004, 0.062, false) });
    P.push({ m: M.gold, g: rail(pts.map((p) => new THREE.Vector2(p.x * 1.005, p.y - 0.004)), TOP_Y - 0.15, 0.014, false) });
    const L = pts.map((p) => new THREE.Vector2(p.x * 0.5, (p.y + BJ.cz) * 0.5 - BJ.cz - 0.02)); P.push({ m: M.wood, g: wallOf(L, 0.05, TOP_Y - 0.165) }, { m: M.gold, g: wallOf(L.map((p) => p.clone().multiplyScalar(1.02)), 0, 0.06) });
    P.push(shadow(4.3, 3.2, 0, 0.1));
    // chip tray, shoe and the place for used cards
    P.push({ m: M.dark, g: new THREE.BoxGeometry(0.66, 0.03, 0.15).translate(0, TOP_Y + 0.012, -0.70) });
    P.push({ m: M.dark, g: new THREE.BoxGeometry(0.17, 0.13, 0.3).rotateY(-0.5).translate(-0.86, TOP_Y + 0.065, -0.56) }, { m: M.gold, g: new THREE.BoxGeometry(0.175, 0.012, 0.305).rotateY(-0.5).translate(-0.86, TOP_Y + 0.135, -0.56) });
    P.push({ m: M.dark, g: new THREE.BoxGeometry(0.15, 0.05, 0.19).rotateY(0.5).translate(0.86, TOP_Y + 0.025, -0.56) });
    const cc = ['#b3202f', '#1c8a50', '#1c1d24', '#6b2fa8', '#c58b1b', '#f1ede4']; cc.forEach((c, i) => P.push({ m: new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }), g: new THREE.CylinderGeometry(0.037, 0.037, 0.12, 20).rotateX(Math.PI / 2).translate(-0.26 + i * 0.104, TOP_Y + 0.035, -0.70) }));
  } else if (game === 'roulette') {
    const L = RL.halfL, W = RL.halfW, r = 0.28, c = (x: number, z: number, a: number) => Array.from({ length: 8 }, (_, i) => { const q = a + (i / 7) * (Math.PI / 2); return new THREE.Vector2(x + Math.cos(q) * r, z + Math.sin(q) * r); });
    const pts = [...c(L - r, W - r, 0), ...c(-L + r, W - r, Math.PI / 2), ...c(-L + r, -W + r, Math.PI), ...c(L - r, -W + r, Math.PI * 1.5)], sh = new THREE.Shape(pts), t = rlTop();
    const hole = new THREE.Path(); hole.absarc(RL.wheelX, 0, RL.wheelR * 0.97, 0, Math.PI * 2, true); const g = flat(sh, TOP_Y, t); hit = g; const holed = sh.clone(); holed.holes.push(hole);
    P.push({ m: topMat(t), g: flat(holed, TOP_Y, t) }, { m: M.wood, g: wallOf(pts, TOP_Y - 0.2, TOP_Y) }, { m: M.dark, g: flat(sh, TOP_Y - 0.195) }, { m: M.leather, g: rail(pts, TOP_Y + 0.004, 0.06, true) }, { m: M.gold, g: rail(pts.map((p) => p.clone().multiplyScalar(1.004)), TOP_Y - 0.18, 0.014, true) });
    for (const x of [-1.2, 1.15]) P.push({ m: M.wood, g: new THREE.CylinderGeometry(0.2, 0.26, TOP_Y - 0.2, 8).translate(x, (TOP_Y - 0.2) / 2, 0) }, { m: M.gold, g: new THREE.CylinderGeometry(0.34, 0.38, 0.07, 24).translate(x, 0.035, 0) });
    P.push(shadow(5.4, 3.1, 0, 0.1));
    // the wheel's bowl, with a gold rim
    const lathe = (q: [number, number][], m: THREE.Material) => P.push({ m, g: new THREE.LatheGeometry(q.map(([a, b]) => new THREE.Vector2(a, b)), 72).translate(RL.wheelX, TOP_Y, 0) });
    lathe([[0.02, -0.075], [0.40, -0.07], [0.445, -0.045], [0.55, 0.035], [0.56, 0.06]], M.wood); lathe([[0.555, 0.055], [0.565, 0.075], [0.6, 0.078], [0.625, 0.05], [0.635, 0]], M.gold);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; P.push({ m: M.gold, g: new THREE.OctahedronGeometry(0.02).scale(1, 0.5, 1.6).rotateY(-a).translate(RL.wheelX + Math.cos(a) * 0.502, TOP_Y + 0.008, Math.sin(a) * 0.502) }); }
    const cc = ['#b3202f', '#1c8a50', '#1c1d24', '#6b2fa8', '#c58b1b', '#f1ede4']; cc.forEach((k, i) => P.push({ m: new THREE.MeshStandardMaterial({ color: k, roughness: 0.5 }), g: new THREE.CylinderGeometry(0.037, 0.037, 0.13, 20).translate(-0.1 + i * 0.1, TOP_Y + 0.065, -0.68) }));
  } else if (game === 'poker') {
    const n = 84, pts = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector2(Math.cos(a) * PK.a, Math.sin(a) * PK.b); }), t = pkTop(), sh = new THREE.Shape(pts), g = flat(sh, TOP_Y, t); hit = g;
    P.push({ m: topMat(t), g }, { m: M.wood, g: wallOf(pts, TOP_Y - 0.18, TOP_Y) }, { m: M.dark, g: flat(sh, TOP_Y - 0.175) }, { m: M.leather, g: rail(pts, TOP_Y + 0.004, 0.066, true) }, { m: M.gold, g: rail(pts.map((p) => p.clone().multiplyScalar(1.004)), TOP_Y - 0.16, 0.014, true) });
    for (const x of [-0.78, 0.78]) P.push({ m: M.wood, g: new THREE.CylinderGeometry(0.2, 0.27, TOP_Y - 0.18, 8).translate(x, (TOP_Y - 0.18) / 2, 0) }, { m: M.gold, g: new THREE.CylinderGeometry(0.34, 0.38, 0.07, 24).translate(x, 0.035, 0) });
    P.push(shadow(4.7, 3.2, 0, 0), { m: M.dark, g: new THREE.BoxGeometry(0.6, 0.03, 0.13).translate(0, TOP_Y + 0.012, -0.80) });
    const cc = ['#b3202f', '#1c8a50', '#1c1d24', '#6b2fa8', '#c58b1b']; cc.forEach((c, i) => P.push({ m: new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }), g: new THREE.CylinderGeometry(0.037, 0.037, 0.1, 20).rotateX(Math.PI / 2).translate(-0.21 + i * 0.105, TOP_Y + 0.035, -0.80) }));
  } else if (game === 'slots') {
    const body = new THREE.MeshStandardMaterial({ color: '#7a1149', metalness: 0.35, roughness: 0.3 }), glassM = new THREE.MeshBasicMaterial({ map: payGlass(), toneMapped: false, color: '#dddddd' }), topM = new THREE.MeshBasicMaterial({ map: topper(), toneMapped: false, color: '#e6e6e6' }), artM = new THREE.MeshBasicMaterial({ map: slotArt(), toneMapped: false, color: '#dddddd' }), lit = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3d5a').multiplyScalar(1.5) }), hits: THREE.BufferGeometry[] = [], strip = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb0e4').multiplyScalar(1.3) });
    for (let i = 0; i < SL.n; i++) {
      const X = slotX(i), box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => P.push({ m, g: new THREE.BoxGeometry(w, h, d).translate(X + x, y, z) }), y0 = RY - RH / 2, y1 = RY + RH / 2;
      box(body, 0.82, TOP_Y - 0.12, 0.84, 0, (TOP_Y - 0.12) / 2 + 0.05, -0.56); box(M.gold, 0.85, 0.06, 0.88, 0, 0.03, -0.56);
      box(M.wood, 0.86, 0.06, 0.3, 0, TOP_Y - 0.03, SL.ledge - 0.15); box(M.gold, 0.87, 0.016, 0.31, 0, TOP_Y - 0.062, SL.ledge - 0.15); // the ledge in front of the player
      box(body, 0.82, y0 - TOP_Y, 0.84, 0, (y0 + TOP_Y) / 2, -0.56); box(body, 0.82, 2.12 - y1, 0.84, 0, (y1 + 2.12) / 2, -0.56); for (const s of [-1, 1]) box(body, 0.07, RH, 0.84, s * 0.375, RY, -0.56); box(M.dark, 0.7, RH, 0.03, 0, RY, -0.96);
      for (const s of [-1, 1]) { box(M.gold, 0.7, 0.018, 0.03, 0, RY + (s * RH) / 2, -0.135); box(M.gold, 0.018, RH, 0.03, s * 0.343, RY, -0.135); box(M.dark, 0.014, RH, 0.05, s * 0.107, RY, -0.16); box(strip, 0.014, 1.12, 0.014, s * 0.405, 1.55, -0.138); }
      P.push({ m: glassM, g: new THREE.PlaneGeometry(0.56, 0.4).translate(X, 1.875, -0.136) }, { m: topM, g: new THREE.PlaneGeometry(0.74, 0.324).translate(X, 2.31, -0.33) }); box(M.gold, 0.8, 0.37, 0.12, 0, 2.305, -0.395);
      P.push({ m: M.gold, g: new THREE.CylinderGeometry(0.052, 0.056, 0.02, 24).translate(X + 0.25, TOP_Y + 0.01, -0.04) }, { m: lit, g: new THREE.CylinderGeometry(0.041, 0.043, 0.02, 24).translate(X + 0.25, TOP_Y + 0.022, -0.04) }, { m: M.chrome, g: new THREE.CylinderGeometry(0.045, 0.045, 0.06, 20).rotateZ(Math.PI / 2).translate(X + 0.43, 1.2, -0.42) });
      P.push({ m: artM, g: new THREE.PlaneGeometry(0.7, 0.24).translate(X, 1.085, -0.137) });
      hits.push(new THREE.PlaneGeometry(0.86, 1.6).translate(X, 1.5, -0.1));
    }
    P.push(shadow(4.7, 2.2, 0, -0.35)); hit = mergeGeometries(hits)!;
  } else {
    const h = ARC.step * 3.62, pts: THREE.Vector2[] = [], n = 40; for (let i = 0; i <= n; i++) { const a = -h + (2 * h * i) / n; pts.push(new THREE.Vector2(Math.sin(a) * ARC.r1, -ARC.cz - Math.cos(a) * ARC.r1)); } for (let i = n; i >= 0; i--) { const a = -h + (2 * h * i) / n; pts.push(new THREE.Vector2(Math.sin(a) * ARC.r0, -ARC.cz - Math.cos(a) * ARC.r0)); }
    const t = game === 'wheel' ? wheelTop() : crashTop(), sh = new THREE.Shape(pts), g = flat(sh, TOP_Y, t, 1); hit = g;
    const inn = pts.map((p) => { const d = Math.hypot(p.x, p.y + ARC.cz), k = (d > 1.7 ? d - 0.24 : d + 0.08) / d; return new THREE.Vector2(p.x * k * 0.97, (p.y + ARC.cz) * k - ARC.cz); });
    const body = game === 'wheel' ? M.wood : M.dark; P.push({ m: topMat(t), g }, { m: body, g: wallOf(pts, TOP_Y - 0.12, TOP_Y) }, { m: M.dark, g: flat(sh, TOP_Y - 0.115, undefined, 1) }, { m: body, g: wallOf(inn, 0.04, TOP_Y - 0.115) }, { m: M.gold, g: wallOf(inn.map((p) => p.clone().multiplyScalar(1.006)), 0, 0.06) });
    P.push({ m: M.leather, g: rail(pts.slice(0, n + 1), TOP_Y + 0.004, 0.05, false) }, { m: game === 'wheel' ? M.gold : new THREE.MeshBasicMaterial({ color: new THREE.Color('#3cc8ff').multiplyScalar(1.5) }), g: rail(pts.slice(0, n + 1).map((p) => p.clone().multiplyScalar(1.0)), TOP_Y - 0.09, 0.012, false) });
    P.push(shadow(5.4, 3, 0, 0.4));
    if (game === 'wheel') {
      P.push({ m: M.wood, g: new THREE.BoxGeometry(1.5, 0.22, 0.6).translate(0, 0.11, WZ - 0.12) }, { m: M.gold, g: new THREE.BoxGeometry(1.56, 0.05, 0.66).translate(0, 0.24, WZ - 0.12) });
      for (const s of [-1, 1]) P.push({ m: M.wood, g: new THREE.BoxGeometry(0.17, WY + 0.05, 0.12).rotateZ(s * 0.14).translate(s * 0.42, WY / 2 + 0.08, WZ - 0.2) });
      P.push({ m: M.gold, g: new THREE.TorusGeometry(WR + 0.05, 0.055, 12, 96).translate(0, WY, WZ - 0.02) }, { m: M.dark, g: new THREE.CircleGeometry(WR + 0.05, 64).rotateY(Math.PI).translate(0, WY, WZ - 0.07) }, shadow(3, 1.6, 0, WZ));
    } else {
      P.push({ m: M.dark, g: new THREE.CylinderGeometry(0.62, 0.72, 0.16, 40).translate(-1.15, 0.08, -1.72) }, { m: M.chrome, g: new THREE.TorusGeometry(0.6, 0.03, 8, 48).rotateX(Math.PI / 2).translate(-1.15, 0.17, -1.72) }, shadow(2.2, 2.2, -1.15, -1.72));
      const f = SCREEN; P.push({ m: M.chrome, g: new THREE.BoxGeometry(f.w + 0.16, 0.08, 0.1).translate(f.x, f.y + f.h / 2 + 0.04, f.z) }, { m: M.chrome, g: new THREE.BoxGeometry(f.w + 0.16, 0.08, 0.1).translate(f.x, f.y - f.h / 2 - 0.04, f.z) });
      for (const s of [-1, 1]) P.push({ m: M.chrome, g: new THREE.BoxGeometry(0.08, f.h + 0.1, 0.1).translate(f.x + s * (f.w / 2 + 0.04), f.y, f.z) }, { m: M.dark, g: new THREE.BoxGeometry(0.12, f.y - f.h / 2, 0.12).translate(f.x + s * 1.2, (f.y - f.h / 2) / 2, f.z - 0.03) });
    }
  }
  const k = { pieces: join(P), hit: hit! }; kits.set(game, k); return k;
}
/** The reels of a slot machine: middle height, height of the window and radius. */
const RY = 1.4, RH = 0.33, RR = 0.4;
const onFelt = (g: Game) => g === 'blackjack' || g === 'roulette' || g === 'poker';
const WY = 1.92, WZ = -2.35, WR = 1.22;
export const SCREEN = { x: 0, y: 2.55, z: -2.95, w: 4.4, h: 2.35 };

/** The shared cards of a poker table are shown straight ahead of the player, `x` to the right and `z` towards them; in the middle for somebody who only looks. */
export function pokerMid(seat: number, x: number, z: number) { const c = seat >= 0 ? pkPoint(seat, 0.7) : { x: 0, z: 0, a: 0 }, s = Math.sin(c.a), k = Math.cos(c.a); return { x: c.x + x * k + z * s, z: c.z - x * s + z * k }; }

export interface TableMsg { /** The colour of each player's chips, a number into TINTS. */ tints?: [number, number][]; id: number; seats: (number | null)[]; stands: (number | null)[]; s: any }
export interface TableInfo { id: number; game: Game; idx: number; solo: number; people: number; free: number }
export interface Ctx { chips: ChipField; me: () => number; person: (id: number) => Person | undefined; name: (id: number) => string; /** Is somebody sitting on this chair, or dancing behind it? */ sits: (table: number, seat: number) => boolean; hot: boolean }

let shared: { ring: THREE.Material; rotor: THREE.BufferGeometry; rotorGold: THREE.BufferGeometry; face: THREE.Material; neon: Partial<Record<Game, THREE.Material>>; bulbs: THREE.MeshBasicMaterial[]; glow: THREE.Texture; puck: THREE.Texture } | null = null;
function common() {
  if (shared) return shared;
  const fins: THREE.BufferGeometry[] = []; for (let i = 0; i < 37; i++) { const a = ((i + 0.5) / 37) * Math.PI * 2; fins.push(new THREE.BoxGeometry(0.006, 0.018, 0.085).translate(0, -0.028, 0.305).rotateY(a)); }
  const tur = new THREE.LatheGeometry([[0.0, 0.13], [0.018, 0.125], [0.028, 0.1], [0.012, 0.085], [0.016, 0.03], [0.05, 0.005], [0.09, -0.02]].map(([a, b]) => new THREE.Vector2(a!, b!)), 28);
  const arms = [0, 1, 2, 3].map((i) => new THREE.CylinderGeometry(0.007, 0.007, 0.12, 8).rotateZ(Math.PI / 2).translate(0.07, 0.055, 0).rotateY((i * Math.PI) / 2)), knobs = [0, 1, 2, 3].map((i) => new THREE.SphereGeometry(0.015, 10, 8).translate(0.13, 0.055, 0).rotateY((i * Math.PI) / 2));
  shared = {
    ring: new THREE.MeshStandardMaterial({ map: rouletteRing(), roughness: 0.35 }), rotorGold: mergeGeometries([...fins, tur, ...arms, ...knobs, new THREE.TorusGeometry(0.262, 0.006, 6, 60).rotateX(Math.PI / 2).translate(0, -0.028, 0)].map(clean))!, rotor: new THREE.LatheGeometry([[0.0, -0.005], [0.12, -0.018], [0.255, -0.034]].map(([a, b]) => new THREE.Vector2(a!, b!)), 48),
    face: new THREE.MeshStandardMaterial({ map: wheelFace(), roughness: 0.4 }), neon: {}, bulbs: [0, 1].map(() => new THREE.MeshBasicMaterial({ color: '#ffd98a' })), glow: glow(),
    puck: tex(64, 64, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#222'; c.font = `800 40px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('D', 32, 35); }),
  };
  return shared;
}
const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), EU = new THREE.Euler();

/** A table in the hall, with its dealer, cards, chips and moving parts. */
export class TableView {
  root = new THREE.Group();
  pose: Pose;
  hit: THREE.Mesh;
  msg: TableMsg | null = null;
  at = 0; // when msg came, on the page's clock
  dealer: Person;
  private cards = new Map<string, Card>();
  private gone: Card[] = [];
  private extra: { update(now: number, dt: number, near: boolean): void } | null = null;
  private sign: THREE.Sprite | null = null; private signKey = '';
  private tags = new Map<string, { s: THREE.Sprite; k: string; big: number }>();
  private rings: THREE.Mesh[] = [];
  private busyUntil = 0; private nextReach = 0;
  private puck: THREE.Mesh | null = null;
  private neon: THREE.Mesh; private lampParts: THREE.Object3D[] = [];
  private rope: THREE.Mesh | null = null;
  constructor(public info: TableInfo, private ctx: Ctx) {
    const k = kit(info.game), C = common();
    this.pose = tablePose(info.game, info.idx);
    this.root.position.set(this.pose.x, 0, this.pose.z); this.root.rotation.y = this.pose.ry;
    for (const p of k.pieces) { const m = new THREE.Mesh(p.g, p.m); m.receiveShadow = true; m.castShadow = p.m !== M.shade; if (p.m === M.shade) m.renderOrder = 1; this.root.add(m); }
    for (const p of stool()) { const m = new THREE.InstancedMesh(p.g, p.m, SEATS[info.game].length); m.receiveShadow = m.castShadow = true; m.frustumCulled = false; this.chairs.push(m); this.root.add(m); } SEATS[info.game].forEach((_, i) => this.chair(i, 0, 0));
    this.hit = new THREE.Mesh(k.hit, new THREE.MeshBasicMaterial({ visible: false })); this.hit.userData['table'] = this; this.root.add(this.hit);
    const d = DEALER[info.game]; let seed = Math.abs(info.id) * 7919 + 13; const look: Look = randomLook(() => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }); look.outfit = 1; look.extra = 0;
    this.dealer = new Person(look, 'dealer'); this.dealer.pose = onFelt(info.game) ? 'dealer' : 'stand'; this.dealer.root.position.set(d.x, 0, d.z); this.dealer.root.rotation.y = d.ry; this.root.add(this.dealer.root);
    const nm = (C.neon[info.game] ??= new THREE.MeshBasicMaterial({ map: neon({ blackjack: '♠ 21 ♥', poker: 'A♠ K♥', roulette: '● 36 ●', wheel: '★ ♛ ★', crash: '81x', slots: '7 7 7' }[info.game], GAME_COLOR[info.game], 512, 160, 96), transparent: true, depthWrite: false, toneMapped: false }));
    this.neon = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.69), nm); this.neon.position.set(0, onFelt(info.game) ? 2.75 : info.game === 'slots' ? 3.15 : 4.05, info.game === 'slots' ? -2.3 : -3.2); this.root.add(this.neon);
    if (onFelt(info.game)) { // a lamp over the felt
      const l = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.12, 0.62, 0.3, 32, 1, true).translate(0, 2.55, 0), new THREE.CylinderGeometry(0.012, 0.012, 1.9, 6).translate(0, 3.65, 0)].map(clean))!, M.gold); (l.material as THREE.Material).side = THREE.DoubleSide; l.position.z = -0.05; this.root.add(l); this.lampParts.push(l);
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2ae').multiplyScalar(1.6) })); b.position.set(0, 2.45, -0.05); this.root.add(b); this.lampParts.push(b);
    }
    if (info.game === 'blackjack') for (let i = 0; i < BJ.seats; i++) { const p = bjPoint(i, BJ.betR), r = new THREE.Mesh(new THREE.RingGeometry(0.088, 0.108, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0, depthWrite: false })); r.position.set(p.x, TOP_Y + 0.004, p.z); this.root.add(r); this.rings.push(r); }
    if (info.game === 'poker') {
      for (let i = 0; i < 7; i++) { const p = pkPoint(i, 0.27), r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.215, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0, depthWrite: false })); r.position.set(p.x, TOP_Y + 0.004, p.z); this.root.add(r); this.rings.push(r); }
      this.puck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.011, 28), [M.ivory, new THREE.MeshStandardMaterial({ map: C.puck, roughness: 0.3 }), M.ivory]); this.puck.visible = false; this.root.add(this.puck);
    }
    if (info.game === 'slots') this.extra = new SlotParts(this); else if (info.game === 'roulette') this.extra = new RouletteParts(this); else if (info.game === 'wheel') this.extra = new WheelParts(this); else if (info.game === 'crash') this.extra = new CrashParts(this);
    this.setInfo(info);
  }
  /** The chairs, and those that somebody left standing askew. */
  private chairs: THREE.InstancedMesh[] = []; private askew = new Map<number, { back: number; ry: number }>();
  /** How far a chair has rolled back from its place and turned round. */
  chair(seat: number, back: number, ry: number) {
    const s = SEATS[this.info.game][seat]; if (!s) return; const a = Math.abs(ry - Math.round(ry / (Math.PI * 2)) * Math.PI * 2); if (back < 0.001 && a < 0.004) { back = ry = 0; this.askew.delete(seat); } else this.askew.set(seat, { back, ry });
    EU.set(0, s.ry + ry, 0); const m = new THREE.Matrix4().makeRotationFromEuler(EU).setPosition(s.x - Math.sin(s.ry) * back, 0, s.z - Math.cos(s.ry) * back); for (const c of this.chairs) { c.setMatrixAt(seat, m); c.instanceMatrix.needsUpdate = true; }
  }
  setInfo(i: TableInfo) {
    this.info = i;
    if (i.solo && !this.rope) { // a private table has a rope in front of it
      const pts: THREE.BufferGeometry[] = [], n = 5, posts = ropePosts(i.game), at = (k: number) => new THREE.Vector3(posts[k]!.x, 0, posts[k]!.z);
      for (let k = 0; k < n; k++) { const p = at(k); pts.push(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 10).translate(p.x, 0.47, p.z), new THREE.CylinderGeometry(0.15, 0.17, 0.03, 20).translate(p.x, 0.015, p.z), new THREE.SphereGeometry(0.045, 12, 10).translate(p.x, 0.97, p.z)); }
      this.rope = new THREE.Mesh(mergeGeometries(pts.map(clean))!, M.gold); const ro: THREE.BufferGeometry[] = []; for (let k = 0; k < n - 1; k++) { if (k === 1) continue; const a = at(k).setY(0.88), b = at(k + 1).setY(0.88); ro.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY(0.52), b), 14, 0.022, 8)); }
      this.rope.add(new THREE.Mesh(mergeGeometries(ro)!, M.seat)); this.root.add(this.rope);
    }
    const k = [i.solo, i.people].join(); if (k === this.signKey) return; this.signKey = k; dropLabel(this.sign);
    this.sign = label([{ s: tr(i.game === 'slots' ? 'מכונות {0}' : 'שולחן {0}', i.idx + 1), size: 46, color: GAME_COLOR[i.game] }, { s: i.solo ? tr('פרטי') : tr('{0}/{1} שחקנים', i.people, SEATS[i.game].length), size: 34 }], { h: 0.34 }); this.sign.position.set(0, onFelt(i.game) ? 2.12 : i.game === 'slots' ? 2.8 : 1.98, i.game === 'roulette' || i.game === 'poker' ? 0 : 0.25); this.sign.visible = false; this.root.add(this.sign);
  }
  dispose() { for (const c of this.chairs) c.dispose(); this.root.removeFromParent(); if (this.extra instanceof RouletteParts) this.extra.board.dispose(); this.dealer.dispose(); this.ctx.chips.drop(this.info.id); dropLabel(this.sign); for (const t of this.tags.values()) dropLabel(t.s); }
  world(x: number, y: number, z: number) { const p = toWorld(this.pose, x, z); return new THREE.Vector3(p.x, y, p.z); }

  /** Where a tap on the felt means: a seat's circle in blackjack, a bet in the other games. */
  spotAt(p: THREE.Vector3): { seat?: number; spot?: string } | null {
    const l = this.root.worldToLocal(tmp.copy(p)), g = this.info.game;
    if (g === 'blackjack') { let b = -1, bd = 0.27; for (let i = 0; i < BJ.seats; i++) { const q = bjPoint(i, 1.0), d = Math.hypot(q.x - l.x, q.z - l.z) * 0.8; if (d < bd) { bd = d; b = i; } } return b >= 0 ? { seat: b } : null; }
    if (g === 'roulette') { const s = betAt((l.x - RL.gridX) / RL.cell, (l.z - RL.gridZ) / RL.cellH); return s ? { spot: s } : null; }
    if (g === 'wheel') { const i = Math.round(Math.atan2(l.x, l.z - ARC.cz) / ARC.step) + 3; return i >= 0 && i < 7 ? { spot: SYMBOLS[i]! } : null; }
    if (g === 'poker') return null;
    if (g === 'slots') { const i = Math.round(l.x / SL.step + (SL.n - 1) / 2); return i >= 0 && i < SL.n ? { seat: i } : null; }
    return { spot: 'bet' };
  }
  private betPoint(spot: string): [number, number] {
    if (this.info.game === 'roulette') { const b = RBETS[spot]!; return [RL.gridX + b.u * RL.cell, RL.gridZ + b.v * RL.cellH]; }
    const a = (SYMBOLS.indexOf(spot as '1') - 3) * ARC.step; return [Math.sin(a) * ARC.betR, ARC.cz + Math.cos(a) * ARC.betR];
  }
  /** Until when the player's own chips are put down by the dragged hand, and what to do once the table shows them. */
  byHand = 0; onLaid: () => void = () => {};
  /** A player puts chips down: they fly from their place, and the arm goes after them. */
  private lay(pid: number, to: THREE.Vector3, amount: number) { if (pid === this.ctx.me() && performance.now() < this.byHand) { this.byHand = 0; this.ctx.person(pid)?.reach(to); return this.onLaid(); } this.ctx.chips.fly(this.home(pid), to, amount, 0.5, 0, 0.2, this.tint(pid)); this.ctx.person(pid)?.reach(to); sound.chip(this.near()); }
  /** The place in the room of what spotAt() found. */
  spotPos(s: { seat?: number; spot?: string }): THREE.Vector3 {
    const g = this.info.game, y = TOP_Y + 0.002; if (g === 'blackjack') { const x = this.msg?.s.spots[s.seat!], own = !x || x.p === this.ctx.me(), c = bjPoint(s.seat!, BJ.betR, own ? 0 : 0.165); return this.world(c.x, y, c.z); }
    if (g === 'crash') { const a = (Math.max(0, this.msg?.seats.indexOf(this.ctx.me()) ?? 3) - 3) * ARC.step; return this.world(Math.sin(a) * ARC.betR, y, ARC.cz + Math.cos(a) * ARC.betR); }
    if (g === 'slots') return this.world((s.seat! - (SL.n - 1) / 2) * SL.step, 0.94, 0.06);
    const [x, z] = this.betPoint(s.spot!); return this.world(x, y, z);
  }
  /** The colour of this player's chips at this table. */
  tint(pid: number): number | undefined { return this.msg?.tints?.find((x) => x[0] === pid)?.[1]; }
  color(pid: number) { const i = this.tint(pid); return i === undefined ? '' : TINTS[i % TINTS.length]!; }
  /** Where a player's chips come from and go back to. */
  private purse(pid: number) {
    const i = this.msg!.seats.indexOf(pid); if (i >= 0) { const s = SEATS[this.info.game][i]!; return this.world(s.x + Math.sin(s.ry) * 0.42, TOP_Y + 0.03, s.z + Math.cos(s.ry) * 0.42); }
    const p = this.ctx.person(pid); return p ? p.root.position.clone().setY(1.05) : this.world(0, 1, 1.8);
  }
  /** Where the chips that a player has won stand: at the edge of the table, by their right hand. */
  private pileAt(seat: number, across = 0, deep = 0) { const p = this.info.game === 'poker' ? pkPoint(seat, 0.11 + deep, 0.215 + across) : bjPoint(seat, 1.365 - deep, 0.165 + across); return { x: p.x, z: p.z }; }
  /** Where a player's chips come from and go back to: the pile beside them when they have one. */
  private home(pid: number) { const i = this.msg!.seats.indexOf(pid); if (i < 0 || !(this.pile.get(pid) || (this.msg!.s.piles ?? []).some((x: any) => x[0] === pid))) return this.purse(pid); const p = this.pileAt(i, 0.06, 0.03); return this.world(p.x, TOP_Y + 0.02, p.z); }
  /** The piles as they were before the round was paid, and when what was won reaches them. */
  private pile = new Map<number, number>();
  private applyPiles(m: TableMsg, old: TableMsg | null, tag: (...a: any[]) => void, st: Stack[]) {
    // While the results are shown everything stays where it is. With the next round the chips that were won come over, and the piles grow as they arrive.
    const now = new Map<number, number>(m.s.piles ?? []), show = m.s.phase === 'show', next = !show && old?.s.phase === 'show', due = performance.now() + 950; if (!old) this.pile = now;
    m.seats.forEach((p, seat) => {
      if (p === null) return; const n = now.get(p) ?? 0, was = this.pile.get(p) ?? 0, seen = show ? was : n;
      const wide = this.info.game === 'poker' ? 2 : 3, put = (amount: number, on?: number, off?: number) => columns(amount).slice(0, 8).forEach((a, i) => { const q = this.pileAt(seat, (i % wide) * 0.079, Math.floor(i / wide) * 0.079), w = toWorld(this.pose, q.x, q.z); st.push({ x: w.x, y: TOP_Y + 0.002, z: w.z, amount: a, on, off, tint: this.tint(p), glow: 0.75 }); });
      if (next && was !== n) { put(was, undefined, due); put(n, due); } else put(seen);
      if (seen) { const c = columns(seen), q = this.pileAt(seat, Math.min(wide - 1, c.length - 1) * 0.0395, Math.ceil(Math.min(8, c.length) / wide) * 0.079 - 0.012); tag('g' + seat, '+' + money(seen), q.x, TOP_Y + 0.06, q.z, { h: 0.06, color: '#7dffb0' }); }
    });
    if (!show) this.pile = now;
  }
  private tag(key: string, text: string | null, x: number, y: number, z: number, o: { color?: string; bg?: string; h?: number; border?: string } = {}) {
    const old = this.tags.get(key), k = text === null ? '' : text + (o.color ?? '') + (o.bg ?? '') + (o.border ?? '');
    if (old && old.k !== k) { dropLabel(old.s); this.tags.delete(key); }
    if (text !== null && this.tags.get(key)?.k !== k) { const s = label([{ s: text, size: 44, color: o.color }], { h: o.h ?? 0.075, bg: o.bg, border: o.border }); this.root.add(s); this.tags.set(key, { s, k, big: 1 }); }
    this.tags.get(key)?.s.position.set(x, y, z);
  }

  /** When the bets of this round began to be settled. */
  private settled = 0;
  /** Seconds since the result of this round came, or -1. */
  get shown() { return this.settled ? (performance.now() - this.settled) / 1000 : -1; }
  /** Lights up the number that came up, on the layout. */
  private flash: THREE.Mesh | null = null;
  /** The chips that lie on the table while the results are shown, and where each lot goes when the next round begins. */
  private rest: { at: THREE.Vector3; to: () => THREE.Vector3; amount: number; lost: boolean; tint?: number; k: number }[] = [];
  /** Shows how a bet ended. Everything stays on the table until the next round: a lost bet loses its light, a winning one is paid on top of it. */
  private settleBet(st: Stack[], at: THREE.Vector3, bank: THREE.Vector3, pid: number, amt: number, back: number, ended: boolean, wait: number, k = 1) {
    const t = this.settled ? this.settled + wait * 1000 : 0, C = this.ctx.chips, tint = this.tint(pid), s = { x: at.x, y: at.y, z: at.z, amount: amt, tint, k };
    if (back <= 0) { if (t) st.push({ ...s, off: t }); st.push({ ...s, on: t, glow: 0.3 }); this.rest.push({ at, to: () => bank, amount: amt, lost: true, tint, k }); return; }
    const more = back - amt, on = more > 0 && t ? t + 950 : t; if (on) st.push({ ...s, off: on }); st.push({ ...s, on, more: Math.max(0, more), glow: more > 0 ? 1.5 : 1 }); this.rest.push({ at, to: () => this.home(pid), amount: back, lost: false, tint, k });
    if (ended && more > 0) { C.fly(bank, at.clone().setY(at.y + 0.05), more, 0.95, wait, 0.12, tint, k); setTimeout(() => sound.chip(this.near()), wait * 1000 + 900); }
  }
  /** The next round begins: the lost chips are drawn over to the dealer, and the others go to whoever won them. */
  private clear() {
    const L = this.rest; if (!L.length) return; this.rest = []; for (const r of L) this.ctx.chips.fly(r.at, r.to(), r.amount, r.lost ? 1.05 : 0.95, 0, r.lost ? 0.07 : 0.1, r.lost ? undefined : r.tint, r.k);
    if (L.some((r) => r.lost)) this.dealer.reach(this.world(0, TOP_Y, 0).lerp(L.find((r) => r.lost)!.at, 0.55), 0.9); sound.chip(this.near());
  }
  /** New state from the server. */
  apply(m: TableMsg) {
    const old = this.msg; this.msg = m; this.at = performance.now(); if (m.s.phase === 'show' && old && old.s.phase !== 'show') this.settled = this.at; else if (m.s.phase !== 'show') this.settled = 0;
    if (m.s.phase === 'show') this.rest = []; else this.clear();
    const st: Stack[] = [], g = this.info.game, y = TOP_Y + 0.002, used = new Set<string>();
    const add = (x: number, z: number, amount: number, pid = 0, k = 1) => { const w = toWorld(this.pose, x, z); if (amount) st.push({ x: w.x, y, z: w.z, amount, tint: this.tint(pid), k }); return new THREE.Vector3(w.x, y, w.z); };
    const tag = (key: string, ...a: any[]) => { used.add(key); (this.tag as any)(key, ...a); };
    if (g === 'blackjack') { this.applyBlackjack(m, old, add, tag, st); this.applyPiles(m, old, tag, st); }
    else if (g === 'poker') { this.applyPoker(m, old, add, tag, st); this.applyPiles(m, old, tag, st); }
    else if (g === 'slots') this.applySlots(m, old, tag, st);
    else if (g === 'crash') {
      const O = new Map<number, number>((old?.s.bets ?? []).map((b: any) => [b[0], b[1]]));
      for (const [p, amt, out, won] of m.s.bets as [number, number, number, number][]) {
        const i = m.seats.indexOf(p); if (i < 0) continue; const a = (i - 3) * ARC.step, x = Math.sin(a) * ARC.betR, z = ARC.cz + Math.cos(a) * ARC.betR;
        const end = m.s.end !== null, pt = add(x, z, end ? 0 : out ? won : amt, p); if (end) this.settleBet(st, pt, this.world(DEALER[g].x, TOP_Y + 0.03, DEALER[g].z + 0.3), p, out ? won : amt, out ? won : 0, old?.s.end === null, out ? 0.5 : 1.1); if (old && amt > (O.get(p) ?? 0)) { this.lay(p, pt, amt - (O.get(p) ?? 0)); }
        const was = old?.s.bets.find((b: any) => b[0] === p); if (out && was && !was[2]) { this.ctx.chips.fly(this.world(0, 1.2, -0.9), pt, won, 0.5, 0, 0.2, this.tint(p)); if (p === this.ctx.me()) sound.win(); else sound.chip(this.near()); this.ctx.person(p)?.cheer(); }
        tag('b' + p, out ? `${out.toFixed(2)}x  +${money(won - amt)}` : end ? `-${money(amt)}` : money(amt), x, y + 0.2, z, { border: this.color(p), color: out ? '#7dffb0' : end ? '#ff8a8a' : '#fff' });
      }
      if (m.s.phase === 'show' && old?.s.phase === 'fly') sound.boom(this.near());
      if (m.s.phase === 'fly' && old?.s.phase === 'bet') sound.launch(this.near());
    } else {
      const O = new Map<string, number>((old?.s.bets ?? []).map((b: any) => [b[0] + '|' + b[1], b[2]])), at = new Map<string, number>(), all = new Map<string, number>(), show = m.s.phase === 'show', pay = (s: string) => (g === 'roulette' ? RBETS[s]!.pay : PAYS[s as '1']);
      const due = this.settled + (g === 'roulette' ? 7800 : 2400), paid = !this.settled || performance.now() >= due; if (show && old && old.s.phase !== 'show') setTimeout(() => { if (this.msg?.s.phase === 'show' && this.msg.s.round === m.s.round) { const a = this.at; this.apply(this.msg); this.at = a; } }, due - performance.now() + 20); // what was won is told as it is paid
      for (const [, spot] of m.s.bets as [number, string, number][]) all.set(spot, (all.get(spot) ?? 0) + 1);
      for (const [p, spot, amt] of m.s.bets as [number, string, number][]) {
        // Everybody who bet on the same place has a part of it to themselves.
        const [x, z] = this.betPoint(spot), n = at.get(spot) ?? 0, [dx, dz, size] = share(n, all.get(spot)!), f = g === 'roulette' ? 1 : 1.35, k = Math.min(1, size * f), won = show && this.won(spot, m.s.result); at.set(spot, n + 1);
        const was = O.get(p + '|' + spot) ?? 0, pt = add(x + dx * f, z + dz * f, show ? 0 : amt, p, k);
        if (old && old.s.round === m.s.round && amt > was) { this.lay(p, pt, amt - was); }
        if (show) this.settleBet(st, pt, this.world(DEALER[g].x, TOP_Y + 0.02, DEALER[g].z + 0.3), p, amt, won ? amt * (pay(spot) + 1) : 0, old?.s.phase === 'spin', (won ? 1.5 : 0.8) + (g === 'roulette' ? 5.4 : 0), k);
        if (won && paid) tag('w' + p + spot, '+' + money(amt * pay(spot)), x + dx * f, y + 0.17 + n * 0.062, z + dz * f, { h: 0.072, color: '#0c2a17', bg: '#7dffb0', border: this.color(p) });
      }
      if (m.s.phase === 'show' && old?.s.phase === 'spin') for (const [p, stake, back] of m.s.wins as [number, number, number][]) setTimeout(() => { if (p === this.ctx.me()) back > stake ? sound.win() : sound.lose(); if (back > stake) this.ctx.person(p)?.cheer(); }, g === 'roulette' ? 5900 : 0);
      if (m.s.phase === 'spin' && old?.s.phase === 'bet') { this.dealer.reach(g === 'roulette' ? this.world(RL.wheelX + 0.45, TOP_Y + 0.05, -0.3) : this.world(1.0, 1.75, WZ + 0.1), 1.2); sound.spin(this.near()); }
    }
    for (const k of [...this.tags.keys()]) if (!used.has(k)) { dropLabel(this.tags.get(k)!.s); this.tags.delete(k); }
    this.ctx.chips.set(this.info.id, st);
  }
  won(spot: string, r: number) { return this.info.game === 'roulette' ? RBETS[spot]!.nums.includes(r) : SLICES[r] === spot; }
  private near() { return this.ctx.hot && !!this.msg && (this.msg.seats.includes(this.ctx.me()) || this.msg.stands.includes(this.ctx.me())); }

  private applyBlackjack(m: TableMsg, old: TableMsg | null, add: (x: number, z: number, a: number, pid?: number, k?: number) => THREE.Vector3, tag: (...a: any[]) => void, st: Stack[]) {
    const S = m.s, now = performance.now(), y = TOP_Y + 0.003, want = new Map<string, { code: number; p: THREE.Vector3; q: THREE.Quaternion; order: number; at: THREE.Vector3 }>(), me = this.ctx.me();
    const live = S.spots.filter(Boolean).length, deal = S.phase === 'deal' && old?.s.phase === 'bet';
    let k = 0;
    S.spots.forEach((s: any, seat: number) => {
      if (!s) return; const order = k++, own = s.p === me, a = bjPoint(seat, 0).a;
      s.hands.forEach((h: any, hi: number) => {
        const off = s.hands.length > 1 ? (hi - (s.hands.length - 1) / 2) * (own ? 0.24 : 0.2) : 0;
        for (let i = 0; i < h.n; i++) {
          const p = bjPoint(seat, BJ.cardR + (own ? 0.05 : 0) - i * (own ? 0.004 : 0.012), off + (i - (h.n - 1) / 2) * (own ? 0.074 : 0.03));
          // The player's own cards stand up a little towards them. Everyone else's lie face down.
          const q = new THREE.Quaternion().setFromEuler(EU.set(0, a, 0)); if (own) q.multiply(Q.setFromAxisAngle(tmp.set(1, 0, 0), 0.42)); else q.multiply(Q.setFromAxisAngle(tmp.set(0, 0, 1), Math.PI));
          if (h.dbl && i === h.n - 1 && i === 2) q.multiply(Q2.setFromAxisAngle(up, Math.PI / 2));
          want.set(`${seat}.${hi}.${i}`, { code: own && h.cards ? h.cards[i] : -1, p: new THREE.Vector3(p.x, y + 0.0022 * i + (own ? 0.036 : 0), p.z), q, order: i * (live + 1) + order, at: new THREE.Vector3(p.x, y, p.z) });
        }
        // chips: the player's own in the circle, other people's beside it
        const o = s.hands.length > 1 ? off * 1.1 : 0, c = bjPoint(seat, BJ.betR, o), oh = old?.s.spots[seat]?.hands[hi], same = old && old.s.round === S.round, show = S.phase === 'show';
        const pt = add(c.x, c.z, show ? 0 : h.bet, s.p); if (same && h.bet > (oh?.bet ?? 0)) { this.lay(s.p, pt, h.bet - (oh?.bet ?? 0)); }
        const bank = this.world(0, TOP_Y + 0.05, -0.7), ended = show && old?.s.phase !== 'show', mult = { win: 2, blackjack: 2.5, push: 1 }[h.res as 'win'] ?? 0;
        if (show) this.settleBet(st, pt, bank, s.p, h.bet, Math.floor(h.bet * mult), ended, mult ? 1.1 : 0.6);
        { const w = Math.floor(h.bet * mult) - h.bet; tag(`b${seat}.${hi}`, !show ? money(h.bet) : w > 0 ? '+' + money(w) : w < 0 ? '-' + money(-w) : money(h.bet), c.x, y + 0.1 + Math.min(0.12, h.bet / 9000), c.z, show ? { h: 0.09, color: w > 0 ? '#7dffb0' : w < 0 ? '#ff9a9a' : '#fff' } : {}); }
        (h.backs as [number, number][]).forEach(([bp, amt], i) => {
          const side = i % 2 ? -1 : 1, far = Math.floor(i / 2), b = bjPoint(seat, BJ.betR + (far ? 0.02 * far : 0), side * (0.165 + far * 0.075) + o), w = oh?.backs.find((x: any) => x[0] === bp)?.[1] ?? 0, q = add(b.x, b.z, show ? 0 : amt, bp);
          if (same && amt > w) { this.lay(bp, q, amt - w); }
          if (show) this.settleBet(st, q, bank, bp, amt, Math.floor(amt * mult), ended, mult ? 1.2 : 0.7);
          tag(`k${seat}.${i}`, `${this.ctx.name(bp)} ${money(amt)}`, b.x, y + 0.085, b.z, { h: 0.055, color: '#ffe7a8', border: this.color(bp) });
        });
        if (show && h.res) { const r = bjPoint(seat, BJ.cardR, off); tag(`r${seat}.${hi}`, tr({ win: 'ניצחון', blackjack: "בלאק ג'ק!", push: 'תיקו', lose: 'הפסד', bust: 'נשרף' }[h.res as 'win']), r.x, y + 0.2, r.z, { h: 0.095, color: mult > 1 ? '#0c2a17' : '#fff', bg: mult > 1 ? '#7dffb0' : mult === 1 ? '#5a6a80' : '#a02236' }); }
      });
    });
    S.dealer.forEach((c: number, i: number) => {
      const n = S.dealer.length, x = (i - (n - 1) / 2) * 0.142, q = new THREE.Quaternion(); if (c < 0) q.setFromAxisAngle(tmp.set(0, 0, 1), Math.PI);
      want.set('d.' + i, { code: c, p: new THREE.Vector3(x, y + i * 0.0012, -0.42), q, order: (i < 2 ? i : 0) * (live + 1) + live, at: new THREE.Vector3(x, y, -0.42) });
    });
    const shoe = new THREE.Vector3(-0.80, TOP_Y + 0.06, -0.45), sq = new THREE.Quaternion().setFromEuler(EU.set(0, -0.5, Math.PI)); let last = 0;
    for (const [key, w] of want) {
      let c = this.cards.get(key);
      if (!c) {
        c = new Card(w.code, this.root); this.cards.set(key, c); c.mesh.scale.setScalar(key[0] === 'd' ? 1.34 : w.code >= 0 ? 1.42 : 1);
        if (old && old.s.round === S.round) { const wait = deal ? w.order * 0.26 : 0.05; c.place(shoe, sq); c.mesh.visible = false; c.moveTo(w.p, w.q, 0.42, wait); last = Math.max(last, wait + 0.45); setTimeout(() => sound.card(this.near()), wait * 1000); if (now + wait * 1000 > this.nextReach) { this.nextReach = now + wait * 1000 + 520; const t = this.world(w.at.x, TOP_Y, w.at.z); setTimeout(() => this.dealer.reach(t.lerp(this.world(0, TOP_Y, -0.5), 0.35), 0.5), wait * 1000); } }
        else c.place(w.p, w.q);
      } else { if (c.code !== w.code) { c.setCode(w.code); sound.card(this.near()); } if (!c.waiting) c.moveTo(w.p, w.q, 0.4, 0, 0.12); }
    }
    for (const [key, c] of this.cards) if (!want.has(key)) { this.cards.delete(key); c.dead = true; if (!c.moveTo(new THREE.Vector3(0.86, TOP_Y + 0.055, -0.56), new THREE.Quaternion().setFromEuler(EU.set(0, 0.5, Math.PI)), 0.55)) c.remove(); else this.gone.push(c); }
    this.busyUntil = Math.max(this.busyUntil, now + last * 1000);
    if (S.dealer.length && S.phase !== 'deal') tag('dt', String(S.dealerTotal), 0, y + 0.16, -0.46, { h: 0.085, bg: 'rgba(20,12,14,.85)', border: '#d8b25c' });
    if (S.phase === 'show' && old?.s.phase !== 'show') for (const [p, stake, back] of S.wins as [number, number, number][]) { if (p === me) back > stake ? sound.win() : back < stake ? sound.lose() : sound.chip(true); if (back > stake) this.ctx.person(p)?.cheer(); }
    // whose turn it is, and in the betting time where chips can go
    this.rings.forEach((r, i) => { r.userData['on'] = S.turn?.seat === i ? 2 : S.phase === 'bet' && (m.seats[i] === me || (S.spots[i] ? this.near() : this.near() && m.seats[i] === null && m.seats.includes(me))) ? 1 : 0; });
    if (S.turn) { const s = SEATS.blackjack[S.turn.seat]!; this.dealer.headYaw = Math.atan2(s.x, s.z + 1.12); } else this.dealer.headYaw = 0;
  }

  private applyPoker(m: TableMsg, old: TableMsg | null, add: (x: number, z: number, a: number, pid?: number, k?: number) => THREE.Vector3, tag: (...a: any[]) => void, st: Stack[]) {
    const S = m.s, now = performance.now(), y = TOP_Y + 0.003, me = this.ctx.me(), mySeat = m.seats.indexOf(me), A = mySeat >= 0 ? pkPoint(mySeat, 0).a : 0, cos = Math.cos(A), sin = Math.sin(A);
    /** The middle of the table is laid out for whoever is looking, so the shared cards are never upside down. */
    const mid = (x: number, z: number) => pokerMid(mySeat, x, z);
    const want = new Map<string, { code: number; p: THREE.Vector3; q: THREE.Quaternion; order: number; big: number; at: THREE.Vector3 }>(), same = !!old && old.s.round === S.round, deal = S.phase === 'pre' && old?.s.phase === 'wait', live = S.seats.filter(Boolean).length;
    let k = 0, bets = 0, oldBets = 0; const purse = (seat: number, pid: number) => (seat === 6 ? this.world(0, TOP_Y + 0.05, -0.8) : this.home(pid));
    const pot = mid(0, -0.2), potW = this.world(pot.x, y, pot.z), over = S.phase === 'show', ended = over && old?.s.phase !== 'show';
    S.seats.forEach((s: any, seat: number) => {
      const o = same ? old!.s.seats[seat] : null; if (o) oldBets += o.bet; if (!s) return; const order = k++, own = s.p === me, a = pkPoint(seat, 0).a, open = !own && s.cards?.length === 2; bets += s.bet;
      for (let i = 0; i < s.n; i++) {
        const w = own ? 0.066 : open ? 0.055 : 0.03, base = pkPoint(seat, 0.27), r = open ? A : a, p = open ? { x: base.x + (i - 0.5) * 2 * w * cos, z: base.z - (i - 0.5) * 2 * w * sin } : pkPoint(seat, 0.27, (i - 0.5) * (own ? 0.158 : 0.062));
        const q = new THREE.Quaternion().setFromEuler(EU.set(0, r, 0)); if (own) q.multiply(Q.setFromAxisAngle(tmp.set(1, 0, 0), 0.42)); else if (!open) q.multiply(Q.setFromAxisAngle(tmp.set(0, 0, 1), Math.PI));
        want.set(`${seat}.${i}`, { code: s.cards?.[i] ?? -1, p: new THREE.Vector3(p.x, y + 0.0022 * i + (own ? 0.046 : 0), p.z), q, order: i * live + order, big: own ? 1.6 : 1, at: new THREE.Vector3(p.x, y, p.z) });
      }
      const c = pkPoint(seat, own ? 0.47 : 0.5, own ? 0.24 : 0), was = o?.bet ?? 0, pt = add(c.x, c.z, s.bet, s.p);
      if (old && s.bet > was) { this.ctx.chips.fly(purse(seat, s.p), pt, s.bet - was, 0.5, 0, 0.2, this.tint(s.p)); if (seat === 6) this.dealer.reach(pt, 0.8); else this.ctx.person(s.p)?.reach(pt); sound.chip(this.near()); } else if (was > s.bet) { this.ctx.chips.fly(pt, potW, was, 0.5, 0, 0.2, this.tint(s.p)); sound.chip(this.near()); }
      if (o && s.last === 'check' && o.last !== 'check') sound.tick(this.near());
      if (s.bet) tag('b' + seat, money(s.bet), c.x, y + 0.1 + Math.min(0.12, s.bet / 9000), c.z);
      const e = pkPoint(seat, own ? 0.1 : 0.04), nm = seat === 6 ? tr('הדילר') : own ? '' : this.ctx.name(s.p), lx = LAST[s.last as string];
      tag('n' + seat, `${nm} ${money(s.stack)}`.trim(), e.x, y + (own ? 0.05 : 0.17), e.z, { border: this.color(s.p) || undefined, h: own ? 0.045 : 0.075, color: S.turn === seat ? '#241306' : s.fold ? '#a99' : '#ffe7a8', bg: S.turn === seat ? '#f3d48a' : undefined });
      const h = pkPoint(seat, 0.27);
      if (over && s.won) tag('w' + seat, `${S.seats[seat].rank !== undefined ? tr(HAND_NAMES[s.rank]!) + '  ' : ''}+${money(s.won)}`, h.x, y + 0.2, h.z, { h: 0.095, color: '#0c2a17', bg: '#7dffb0' });
      else if (over && s.rank !== undefined) tag('w' + seat, tr(HAND_NAMES[s.rank]!), h.x, y + 0.19, h.z, { h: 0.075 });
      else if (lx && !own) tag('w' + seat, tr(lx), h.x, y + 0.1, h.z, { h: 0.065, color: s.fold ? '#c9b9a3' : '#fff', bg: s.last === 'allin' ? '#a02236' : undefined });
      if (over && s.won) this.rest.push({ at: potW, to: () => (seat === 6 ? this.world(0, TOP_Y + 0.05, -0.8) : this.home(s.p)), amount: s.won, lost: false, tint: this.tint(s.p), k: 1 }); if (ended && s.won && seat < 6) this.ctx.person(s.p)?.cheer(); // the pot stays in the middle until the next hand
    });
    const left = S.pot - bets; if (left > 0) add(pot.x, pot.z, left); if (S.pot) { const q = mid(0, -0.23); tag('pot', tr('קופה {0}', money(S.pot)), q.x, y + 0.13, q.z, { h: 0.07, bg: 'rgba(20,12,14,.85)', border: '#d8b25c' }); }
    if (ended) { const w = S.wins.find((x: any) => x[0] === me); if (w) w[2] > w[1] ? sound.win() : w[2] < w[1] ? sound.lose() : sound.chip(true); }
    S.board.forEach((c: number, i: number) => { const p = mid((i - 2) * 0.136, 0); want.set('c.' + i, { code: c, p: new THREE.Vector3(p.x, y, p.z), q: new THREE.Quaternion().setFromEuler(EU.set(0, A, 0)), order: i < 3 ? i : 0, big: 1.36, at: new THREE.Vector3(p.x, y, p.z) }); });
    const deck = new THREE.Vector3(0.24, TOP_Y + 0.05, -0.62), dq = new THREE.Quaternion().setFromEuler(EU.set(0, 0.3, Math.PI));
    for (const [key, w] of want) {
      let c = this.cards.get(key);
      if (!c) {
        c = new Card(w.code, this.root); this.cards.set(key, c); c.mesh.scale.setScalar(w.big);
        if (old && same) { const wait = deal ? w.order * 0.2 : key[0] === 'c' ? w.order * 0.25 : 0; c.place(deck, dq); c.mesh.visible = false; c.moveTo(w.p, w.q, 0.45, wait + 0.01); setTimeout(() => sound.card(this.near()), wait * 1000); if (now + wait * 1000 > this.nextReach) { this.nextReach = now + wait * 1000 + 450; const g = this.world(w.at.x * 0.55, TOP_Y, w.at.z * 0.55); setTimeout(() => this.dealer.reach(g, 0.45), wait * 1000); } }
        else c.place(w.p, w.q);
      } else { if (c.code !== w.code) { c.setCode(w.code); sound.card(this.near()); } if (!c.waiting) c.moveTo(w.p, w.q, 0.4, 0, 0.12); }
    }
    for (const [key, c] of this.cards) if (!want.has(key)) { this.cards.delete(key); c.dead = true; if (!c.moveTo(new THREE.Vector3(-0.3, TOP_Y + 0.02, -0.62), dq, 0.5)) c.remove(); else this.gone.push(c); }
    if (this.puck) { this.puck.visible = S.button >= 0; if (S.button >= 0) { const p = pkPoint(S.button, 0.42, -0.26); this.puck.position.set(p.x, TOP_Y + 0.008, p.z); this.puck.rotation.y = A + Math.PI / 2; } }
    this.rings.forEach((r, i) => { r.userData['on'] = S.turn === i ? 2 : 0; });
    const f = S.turn >= 0 && S.turn < 6 ? SEATS.poker[S.turn]! : null; this.dealer.headYaw = f ? THREE.MathUtils.clamp(Math.atan2(f.x, f.z + 1.42), -1.1, 1.1) : 0;
  }
  /** What a machine has paid out lies on its ledge until the next spin. */
  private tray = new Map<number, { on: number; back: number }>();
  private applySlots(m: TableMsg, old: TableMsg | null, tag: (...a: any[]) => void, st: Stack[]) {
    const me = this.ctx.me();
    (m.s.m as any[]).forEach((x, i) => {
      if (!x || m.seats[i] !== x.p) { this.tray.delete(i); return; } const o = old?.s.m[i], own = x.p === me, X = slotX(i), lap = this.world(X, TOP_Y + 0.002, 0.05), tint = this.tint(x.p);
      if (x.back === null) { const q = this.tray.get(i); if (q) { this.tray.delete(i); this.ctx.chips.fly(lap, this.purse(x.p), q.back, 0.8, 0, 0.1, tint); } }
      if (old && x.back === null && o?.n !== x.n) { this.ctx.person(x.p)?.reach(this.world(X + 0.44, 1.5, -0.38), 0.8); if (own) { sound.lever(); sound.spin(true); } this.ctx.chips.fly(this.purse(x.p), this.world(X + 0.2, 0.99, -0.14), x.bet, 0.7, 0, 0.12, tint); }
      if (x.back === null) return; const d = x.back - x.bet;
      if (o && o.n === x.n && o.back === null) { if (own) x.back >= x.bet * 35 ? sound.jackpot() : d > 0 ? sound.win() : d < 0 ? sound.lose() : sound.chip(true); if (d > 0) this.ctx.person(x.p)?.cheer(); if (x.back) { this.ctx.chips.fly(this.world(X, 1.0, -0.12), lap, x.back, 0.6, 0, 0.2, tint); this.tray.set(i, { on: performance.now() + 590, back: x.back }); } }
      const q = this.tray.get(i); if (q) st.push({ x: lap.x, y: lap.y, z: lap.z, amount: q.back, on: q.on, tint });
      if (x.back) tag('s' + i, d > 0 ? `+${money(x.back)}` : money(x.back), X, 1.635, -0.1, { h: 0.1, color: d > 0 ? '#0c2a17' : '#fff', bg: d > 0 ? '#7dffb0' : '#5a6a80' });
    });
  }

  private hopAt = 0; private hopK = 0;
  /** Somebody hit the table: the cards and the chips on it jump. */
  knock(k: number) { this.hopAt = performance.now(); this.hopK = k; this.ctx.chips.hop(this.info.id, k); }
  update(now: number, dt: number, cam: THREE.Vector3, close = false) {
    const d = Math.hypot(cam.x - this.pose.x, cam.z - this.pose.z), near = d < 15; this.root.visible = d < 40; if (!this.root.visible) return;
    for (const [i, c] of this.askew) if (!this.ctx.sits(this.info.id, i)) { const k = Math.exp(-dt * 7), q = Math.round(c.ry / (Math.PI * 2)) * Math.PI * 2; this.chair(i, c.back * k, q + (c.ry - q) * k); } // nobody is on it any more: it goes home
    for (const c of this.cards.values()) c.update(dt); if (this.hopAt) { const a = Math.min(1, (now - this.hopAt) / 380); let i = 0; for (const c of this.cards.values()) c.hop(this.hopK * 0.014 * Math.abs(Math.sin(a * Math.PI * 2 + (i++ % 3) * 0.3)) * (1 - a)); if (a >= 1) this.hopAt = 0; } for (const c of this.gone) c.update(dt); if (this.gone.length) this.gone = this.gone.filter((c) => !c.dead || c.mesh.parent);
    for (const l of this.lampParts) l.visible = !close && !(d < 4.2 && cam.y > 2.55);
    if (near) this.dealer.update(dt); this.dealer.setLod(d > 7.5);
    this.dealer.root.visible = d < 45;
    if (this.sign) { this.sign.visible = !close && d < 24 && !this.msg?.seats.includes(this.ctx.me()); /* at the player's own table the top of the screen says it */ const z = this.sign.material.map!.image as HTMLCanvasElement, h = 0.34 * Math.min(1, Math.max(0.4, d / 5)); this.sign.scale.set((h * z.width) / z.height, h, 1); } // near by it stays as big on the screen as from a little further
    for (const t of this.tags.values()) { t.s.visible = d < 5 || close; const k = close || d < 1.2 ? 1 : 1.55; if (t.big !== k) { t.s.scale.multiplyScalar(k / t.big); t.big = k; } }
    for (const r of this.rings) { const on = r.userData['on'] as number; (r.material as THREE.MeshBasicMaterial).opacity = on === 2 ? 0.75 + Math.sin(now / 140) * 0.25 : on ? 0.4 + Math.sin(now / 300) * 0.2 : 0; }
    this.extra?.update(now, dt, near); if (this.info.game === 'roulette') { this.light(now); (this.extra as RouletteParts).board.update(this.msg, this.shown, this.root.worldToLocal(tmp.copy(cam))); }
  }
  /** The number that came up blinks on the layout, once the ball has been seen in its pocket. */
  private light(now: number) {
    const s = this.shown, r = this.msg?.s.result as number | null, on = this.msg?.s.phase === 'show' && r !== null && s > 2.8; if (!on) { if (this.flash) this.flash.visible = false; return; }
    if (!this.flash) {
      const w = RL.cell * 0.98, h = RL.cellH * 0.98, sh = new THREE.Shape([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new THREE.Vector2(x, y))), f = 0.02; sh.holes.push(new THREE.Path([[-w / 2 + f, -h / 2 + f], [-w / 2 + f, h / 2 - f], [w / 2 - f, h / 2 - f], [w / 2 - f, -h / 2 + f]].map(([x, y]) => new THREE.Vector2(x, y))));
      const M1 = () => new THREE.MeshBasicMaterial({ color: '#ffe36a', transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }); this.flash = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), M1()); const fr = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), M1()), gl = new THREE.Mesh(new THREE.PlaneGeometry(w * 3.4, h * 3.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: common().glow, color: '#ffc93c', transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); fr.position.y = 0.0015; this.flash.add(fr, gl); this.flash.renderOrder = 2; fr.renderOrder = gl.renderOrder = 3; this.root.add(this.flash);
    }
    const [x, z] = this.betPoint('n' + r), k = 0.5 + 0.5 * Math.cos((s - 2.8) * Math.PI * 2 * 1.35), m = (i: THREE.Object3D) => (i as THREE.Mesh).material as THREE.MeshBasicMaterial; void now; this.flash.visible = true; this.flash.position.set(x, TOP_Y + 0.0045, z); this.flash.scale.set(1, 1, r === 0 ? 3 : 1); m(this.flash).opacity = 0.04 + 0.3 * k; m(this.flash.children[0]!).opacity = 0.55 + 0.45 * k; m(this.flash.children[1]!).opacity = 0.5 * k;
  }
  meId() { return this.ctx.me(); }
  /** Milliseconds left in the phase that the last message told about. */
  left(now = performance.now()) { return this.msg ? Math.max(0, this.msg.s.left - (now - this.at)) : 0; }
}

export const LAST: Record<string, string> = { fold: 'ויתור', check: "צ'ק", call: 'השוואה', bet: 'הימור', raise: 'העלאה', allin: 'הכול פנימה', sb: 'קטן', bb: 'גדול' };

let reelG: THREE.BufferGeometry, reelM: THREE.Material, shadeM: THREE.Material;
/** A reel: the strip goes all the way around it. At angle 0 the first picture is in front. */
function reelGeometry(w: number) {
  const n = STRIP.length * 3, p: number[] = [], u: number[] = [], ix: number[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; for (const s of [0, 1]) { p.push((s - 0.5) * w, Math.sin(a) * RR, Math.cos(a) * RR); u.push(s, 1 - 0.5 / STRIP.length + i / n); } if (i) { const k = i * 2; ix.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
class SlotParts {
  private reels: THREE.Mesh[][] = []; private levers: THREE.Group[] = []; private from: number[][] = []; private seen: number[] = []; private done: number[] = []; private pull: number[] = []; private bulbs: THREE.InstancedMesh; private heat: number[] = [];
  constructor(private t: TableView) {
    reelG ??= reelGeometry(0.2); reelM ??= new THREE.MeshBasicMaterial({ map: reelStrip(), color: '#f2f2f2', toneMapped: false });
    shadeM ??= new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: tex(16, 256, (c) => { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(0,0,0,.72)'); g.addColorStop(0.3, 'rgba(0,0,0,.08)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,.08)'); g.addColorStop(1, 'rgba(0,0,0,.72)'); c.fillStyle = g; c.fillRect(0, 0, 16, 256); c.fillStyle = 'rgba(230,30,60,.75)'; c.fillRect(0, 126, 16, 3); }) });
    for (let i = 0; i < SL.n; i++) {
      const X = slotX(i), R: THREE.Mesh[] = []; for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(reelG, reelM); r.position.set(X + (k - 1) * 0.214, RY, -0.17 - RR); r.rotation.x = -this.idle(i, k) * STEP; t.root.add(r); R.push(r); } this.reels.push(R);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.68, RH), shadeM); s.position.set(X, RY, -0.145); t.root.add(s);
      const L = new THREE.Group(); L.position.set(X + 0.465, 1.2, -0.42); const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.4, 10).translate(0, 0.2, 0), M.chrome), ball = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 14).translate(0, 0.42, 0), M.seat); rod.castShadow = ball.castShadow = true; L.add(rod, ball); L.rotation.x = 0.18; t.root.add(L); this.levers.push(L);
      this.from.push([0, 0, 0]); this.seen.push(-1); this.done.push(3); this.pull.push(9); this.heat.push(0);
    }
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial(), SL.n * 16); const m = new THREE.Matrix4(); for (let i = 0; i < SL.n; i++) for (let k = 0; k < 16; k++) { const top = k < 8; this.bulbs.setMatrixAt(i * 16 + k, m.makeTranslation(slotX(i) - 0.35 + (k % 8) * 0.1, top ? 2.482 : 2.132, -0.325)); this.bulbs.setColorAt(i * 16 + k, new THREE.Color('#fff')); } t.root.add(this.bulbs);
  }
  private idle(i: number, k: number) { return (i * 7 + k * 5 + 3) % STRIP.length; }
  update(now: number, dt: number, near: boolean) {
    if (!near) return; const m = this.t.msg, on = new THREE.Color('#ffd0f0').multiplyScalar(1.7), off = new THREE.Color('#5a1240');
    for (let i = 0; i < SL.n; i++) {
      const x = m?.s.m[i], R = this.reels[i]!, own = !!x && m!.seats[i] === x.p && x.p === this.t.meId();
      if (x && x.n !== this.seen[i]) { this.seen[i] = x.n; this.from[i] = R.map((r) => r.rotation.x); this.done[i] = x.back === null ? 0 : 3; if (x.back === null) this.pull[i] = 0; }
      const e = x && x.back === null ? SPIN_MS - Math.max(0, x.left - (now - this.t.at)) : SPIN_MS;
      R.forEach((r, k) => {
        const T = 1700 + k * 720, end = -(x ? x.stops[k] : this.idle(i, k)) * STEP; if (e >= T) { r.rotation.x = end; if (this.done[i] === k) { this.done[i] = k + 1; if (own) sound.reel(); } return; }
        // Turns downwards at a steady speed and slows down just before its place, with a small bounce.
        const F = this.from[i]![k]!, gap = (((end - F) % TAU) + TAU) % TAU + TAU * (5 + k * 2.0), u = e / T, f = u < 0.75 ? u * 1.143 : 0.857 + (1 - (1 - (u - 0.75) / 0.25) ** 2) * 0.143; r.rotation.x = F + gap * f + (u > 0.93 ? Math.sin(((u - 0.93) / 0.07) * Math.PI) * 0.035 : 0);
      });
      this.pull[i]! += dt; const q = this.pull[i]!, a = q < 0.25 ? q / 0.25 : q < 0.9 ? 1 - (q - 0.25) / 0.65 : 0; this.levers[i]!.rotation.x = 0.18 + a * a * (3 - 2 * a) * 1.35;
      const hot = x && x.back !== null && x.back > x.bet && m!.seats[i] === x.p; const sp = hot ? 70 : x && x.back === null ? 120 : 500; for (let k = 0; k < 16; k++) this.bulbs.setColorAt(i * 16 + k, (k + Math.floor(now / sp)) % (hot ? 2 : 4) === 0 ? on : off);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }
}
const TAU = Math.PI * 2, STEP = TAU / STRIP.length;

/** A square board on a stand over the roulette wheel: it shows the number that came up, in its own colour. */
class NumberBoard {
  private c = document.createElement('canvas'); private tex: THREE.CanvasTexture; private head = new THREE.Group(); private key = ''; private frame: THREE.MeshStandardMaterial; private face: THREE.MeshBasicMaterial;
  constructor(root: THREE.Object3D) {
    this.c.width = this.c.height = 384; this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; this.frame = new THREE.MeshStandardMaterial({ color: '#d8b25c', metalness: 1, roughness: 0.28, emissive: '#ffcf60', emissiveIntensity: 0 }); this.face = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false });
    const S = 0.5, box = new THREE.Mesh(new THREE.BoxGeometry(S + 0.06, S + 0.06, 0.05), this.frame), f = new THREE.Mesh(new THREE.PlaneGeometry(S, S), this.face); f.position.z = 0.0262; box.castShadow = true; this.head.add(box, f); this.head.position.set(RL.wheelX, TOP_Y + 0.66, -0.74);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.66, 14).translate(RL.wheelX, TOP_Y + 0.33, -0.775), M.gold), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.018, 28).translate(RL.wheelX, TOP_Y + 0.012, -0.775), M.gold); post.castShadow = true; root.add(this.head, post, foot);
  }
  private paint(n: number | null, mode: string) {
    const c = pen(this.c), w = 384, col = n === null ? '#1a1015' : { red: '#c5162d', black: '#141217', green: '#0f7d45' }[colorOf(n)]; c.fillStyle = col; c.fillRect(0, 0, w, w); const g = c.createRadialGradient(w / 2, w * 0.42, 20, w / 2, w / 2, w * 0.75); g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(0,0,0,.35)'); c.fillStyle = g; c.fillRect(0, 0, w, w);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = mode === 'last' ? 'rgba(255,255,255,.72)' : '#fff'; c.font = `800 ${n === null ? 210 : 236}px ${FONT}`; c.fillText(n === null ? '?' : String(n), w / 2, w * 0.47); c.font = `700 46px ${FONT}`; c.fillStyle = '#ffe2a0'; c.direction = document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
    c.fillText(mode === 'spin' ? tr('מסתובב…') : n === null ? tr('רולטה') : mode === 'last' ? tr('המספר האחרון') : tr({ red: 'אדום', black: 'שחור', green: 'אפס' }[colorOf(n)]), w / 2, w * 0.86); this.tex.needsUpdate = true;
  }
  /** `cam` in the table's own space: the board leans towards whoever looks at it. */
  update(m: TableMsg | null, shown: number, cam: THREE.Vector3) {
    const s = m?.s, mode = s?.phase === 'show' ? 'won' : s?.phase === 'spin' ? 'spin' : 'last', n: number | null = mode === 'spin' ? null : mode === 'won' ? s!.result : s?.history?.[0] ?? null, k = mode + n; if (k !== this.key) { this.key = k; this.paint(n, mode); }
    const p = this.head.position, dx = cam.x - p.x, dz = Math.max(0.05, cam.z - p.z), yaw = THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.75, 0.75), pit = THREE.MathUtils.clamp(Math.atan2(cam.y - p.y, Math.hypot(dx, dz)), 0, 1.05); this.head.rotation.set(-pit, yaw, 0, 'YXZ');
    const b = mode === 'won' ? 0.5 + 0.5 * Math.cos(shown * Math.PI * 2 * 1.35) : 0; this.frame.emissiveIntensity = b * 1.5; const z = mode === 'won' ? 1 + 0.14 * Math.exp(-shown * 3) * Math.cos(shown * 14) : 1; this.head.scale.setScalar(z);
  }
  dispose() { this.tex.dispose(); this.frame.dispose(); this.face.dispose(); }
}
class RouletteParts {
  board: NumberBoard;
  private rotor = new THREE.Group(); private ball: THREE.Mesh; private a = Math.random() * 6; private lastHit = 0;
  constructor(private t: TableView) {
    const C = common(); this.rotor.position.set(RL.wheelX, TOP_Y, 0);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.258, 0.445, 111, 1).rotateX(-Math.PI / 2), C.ring); // the picture's outer edge is at 0.445
    const uv = ring.geometry.attributes['uv'] as THREE.BufferAttribute, p = ring.geometry.attributes['position'] as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / 0.89, 0.5 - p.getZ(i) / 0.89); ring.position.y = -0.036; ring.receiveShadow = true;
    this.rotor.add(ring, new THREE.Mesh(C.rotor, M.wood), new THREE.Mesh(C.rotorGold, M.gold)); this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 16, 12), M.ivory); this.ball.castShadow = true; t.root.add(this.rotor, this.ball); this.board = new NumberBoard(t.root);
  }
  update(now: number, dt: number, near: boolean) {
    if (!near) return;
    const m = this.t.msg, spin = m?.s.phase === 'spin'; this.a += dt * (spin ? 1.1 : 0.35); this.rotor.rotation.y = this.a;
    if (!m || m.s.result === null) { this.ball.visible = m?.s.history.length > 0; if (this.ball.visible) this.put(m!.s.history[0], 0, 0.305, -0.024); return; }
    this.ball.visible = true;
    if (!spin) return this.put(m.s.result, 0, 0.305, -0.024);
    const T = m.s.total - 250, e = Math.min(1, (m.s.total - this.t.left(now)) / T), f = (1 - e) ** 2.1; // how far the ball still has to go, in turns against the wheel
    const drop = THREE.MathUtils.smoothstep(e, 0.62, 0.93), hop = e > 0.66 && e < 0.97 ? Math.abs(Math.sin((e - 0.66) * 46)) * 0.05 * (1 - (e - 0.66) / 0.31) : 0;
    if (hop < 0.004 && e > 0.66 && e < 0.97 && now - this.lastHit > 110) { this.lastHit = now; sound.tick(this.t.msg!.seats.length > 0 && (this.t as any).near()); }
    this.put(m.s.result, -f * Math.PI * 2 * 15, THREE.MathUtils.lerp(0.528, 0.305, drop), THREE.MathUtils.lerp(0.03, -0.024, drop) + hop);
  }
  private put(n: number, off: number, r: number, y: number) { const a = this.a - (WHEEL_ORDER.indexOf(n) / 37) * Math.PI * 2 + Math.PI / 2 + off; this.ball.position.set(RL.wheelX + Math.cos(a) * r, TOP_Y + y, -Math.sin(a) * r); }
}
class WheelParts {
  private w = new THREE.Group(); private flap: THREE.Mesh; private bulbs: THREE.InstancedMesh; private a = 0; private lastPeg = 0; private f = 0;
  constructor(private t: TableView) {
    const C = common(); this.w.position.set(0, WY, WZ); const face = new THREE.Mesh(new THREE.CircleGeometry(WR, 108), C.face); face.receiveShadow = true;
    const pegs: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.15, 24, 16).scale(1, 1, 0.5).translate(0, 0, 0.02)]; for (let i = 0; i < 54; i++) { const a = ((i + 0.5) / 54) * Math.PI * 2; pegs.push(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 8).rotateX(Math.PI / 2).translate(Math.sin(a) * WR * 0.965, Math.cos(a) * WR * 0.965, 0.035)); }
    this.w.add(face, new THREE.Mesh(mergeGeometries(pegs)!, M.gold));
    this.flap = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 4).rotateX(Math.PI).scale(1, 1, 0.35).translate(0, -0.12, 0), M.seat); this.flap.position.set(0, WY + WR + 0.17, WZ + 0.05);
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 10, 8), new THREE.MeshBasicMaterial(), 36); for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; this.bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.sin(a) * (WR + 0.05), WY + Math.cos(a) * (WR + 0.05), WZ + 0.045)); this.bulbs.setColorAt(i, new THREE.Color('#fff')); }
    t.root.add(this.w, this.flap, this.bulbs);
  }
  update(now: number, dt: number, near: boolean) {
    if (!near) return; const m = this.t.msg, on = new THREE.Color('#ffdf9a').multiplyScalar(1.8), off = new THREE.Color('#6b4a1c'), sp = m?.s.phase === 'spin' ? 90 : m?.s.phase === 'show' ? 160 : 420;
    for (let i = 0; i < 36; i++) this.bulbs.setColorAt(i, (i + Math.floor(now / sp)) % 3 === 0 ? off : on); this.bulbs.instanceColor!.needsUpdate = true;
    const r = m ? (m.s.result ?? m.s.history[0] ?? 0) : 0, stop = (r / 54) * Math.PI * 2;
    if (m?.s.phase === 'spin') { const e = Math.min(1, (m.s.total - this.t.left(now)) / (m.s.total - 200)), f = (1 - e) ** 2.15; /* it comes to rest a moment before the countdown ends */ this.a = stop - f * Math.PI * 2 * 6; } else this.a += (((stop - this.a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6);
    this.w.rotation.z = this.a; const peg = Math.floor((this.a / (Math.PI * 2)) * 54 + 0.5); if (peg !== this.lastPeg) { this.lastPeg = peg; this.f = 0.5; if (m?.s.phase === 'spin') sound.tick((this.t as any).near()); } this.f *= Math.exp(-dt * 12); this.flap.rotation.z = -this.f;
  }
}
/** What the rocket leaves behind: a glowing line that draws the climb like a graph, the area under it, and a mark at each round multiplier it has passed. */
class Trail {
  root = new THREE.Group(); private N = 72; private line: THREE.Mesh; private area: THREE.Mesh; private marks: { x: number; o: THREE.Group }[]; private was = '';
  constructor(private at: (k: number, out: THREE.Vector3) => THREE.Vector3) {
    const strip = (rows: number) => { const g = new THREE.BufferGeometry(), n = this.N + 1, ix: number[] = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * rows * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * rows * 4), 4)); for (let j = 0; j < this.N; j++) for (let r = 0; r < rows - 1; r++) { const a = j * rows + r, b = a + rows; ix.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(ix); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })); m.frustumCulled = false; return m; };
    this.area = strip(2); this.line = strip(4); this.area.renderOrder = 1; this.line.renderOrder = 2; this.root.add(this.area, this.line);
    this.marks = [1.5, 2, 3, 5, 10, 20, 40].map((x) => { const o = new THREE.Group(), c = document.createElement('canvas'), q = pen(c); c.width = 160; c.height = 72; q.beginPath(); q.roundRect(6, 6, 148, 60, 20); q.fillStyle = 'rgba(4,14,34,.82)'; q.fill(); q.font = `800 42px ${FONT}`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = x >= 10 ? '#ffd76a' : '#d6f4ff'; q.fillText(x + 'x', 80, 39); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, toneMapped: false })); s.scale.set(0.36, 0.162, 1); s.position.set(0.17, -0.17, 0.08); s.renderOrder = 4; dot.renderOrder = 3; o.add(dot, s); this.at(1 - x ** -0.62, o.position); this.root.add(o); return { x, o }; });
  }
  update(k: number, x: number, bad: boolean) {
    this.root.visible = k > 0.002; const key = k.toFixed(5) + bad; if (!this.root.visible || key === this.was) return; this.was = key;
    const lp = this.line.geometry.attributes['position'] as THREE.BufferAttribute, lc = this.line.geometry.attributes['color'] as THREE.BufferAttribute, ap = this.area.geometry.attributes['position'] as THREE.BufferAttribute, ac = this.area.geometry.attributes['color'] as THREE.BufferAttribute;
    const p = new THREE.Vector3(), q = new THREE.Vector3(), cold = new THREE.Color(bad ? '#ff4458' : '#2fc4ff'), hot = new THREE.Color(bad ? '#ff8a94' : '#ffe3a0'), c = new THREE.Color(), low = this.at(0, new THREE.Vector3()).y - 0.12;
    for (let j = 0; j <= this.N; j++) {
      const f = j / this.N; this.at(k * f, p); this.at(k * f + 0.004, q).sub(p); const l = Math.hypot(q.x, q.y) || 1, nx = -q.y / l, ny = q.x / l, w = 0.022 + 0.026 * f, W = w + 0.05 + 0.06 * f; c.copy(cold).lerp(hot, Math.max(0, f - 0.72) / 0.28);
      [-W, -w, w, W].forEach((d, r) => { const i = j * 4 + r; lp.setXYZ(i, p.x + nx * d, p.y + ny * d, p.z); lc.setXYZW(i, c.r, c.g, c.b, r === 0 || r === 3 ? 0 : 0.55 + 0.45 * f); });
      ap.setXYZ(j * 2, p.x, p.y, p.z - 0.01); ap.setXYZ(j * 2 + 1, p.x, Math.min(low, p.y), p.z - 0.01); ac.setXYZW(j * 2, cold.r, cold.g, cold.b, 0.34); ac.setXYZW(j * 2 + 1, cold.r, cold.g, cold.b, 0.03);
    }
    for (const a of [lp, lc, ap, ac]) a.needsUpdate = true; for (const m of this.marks) m.o.visible = x >= m.x;
  }
}
class CrashParts {
  private c = document.createElement('canvas'); private x = pen(this.c); private tx = new THREE.CanvasTexture(this.c); private rocket = new THREE.Group(); private flame: THREE.Mesh; private boom: THREE.Points; private bv: THREE.Vector3[] = []; private bt = 9; private last = 0; private shown = 1;
  private stars = Array.from({ length: 90 }, () => [Math.random(), Math.random(), Math.random()] as const);
  private trail = new Trail((k, out) => this.curve(k, out));
  constructor(private t: TableView) {
    this.c.width = 16; this.c.height = 9; this.tx.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: this.tx, toneMapped: false })); s.position.set(SCREEN.x, SCREEN.y, SCREEN.z + 0.01);
    const body = new THREE.LatheGeometry([[0, 0.5], [0.05, 0.42], [0.095, 0.28], [0.105, 0.1], [0.09, -0.12], [0.06, -0.18], [0, -0.18]].map(([a, b]) => new THREE.Vector2(a!, b!)), 24), white = new THREE.MeshStandardMaterial({ color: '#f1f3f8', roughness: 0.25, metalness: 0.2 }), red = new THREE.MeshStandardMaterial({ color: '#d3213a', roughness: 0.3 });
    const nose = new THREE.LatheGeometry([[0, 0.505], [0.052, 0.42], [0.08, 0.335]].map(([a, b]) => new THREE.Vector2(a!, b!)), 24), fin = new THREE.Shape([new THREE.Vector2(0.07, 0.04), new THREE.Vector2(0.2, -0.16), new THREE.Vector2(0.2, -0.26), new THREE.Vector2(0.07, -0.13)]); const fins = [0, 1, 2, 3].map((i) => new THREE.ExtrudeGeometry(fin, { depth: 0.016, bevelEnabled: false }).translate(0, 0, -0.008).rotateY((i * Math.PI) / 2 + 0.6));
    const win = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshStandardMaterial({ color: '#2fb7ef', emissive: '#1b7fb5', roughness: 0.05 })); win.position.set(0, 0.2, 0.078); this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 16, 1, true).rotateX(Math.PI).translate(0, -0.39, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a2f').multiplyScalar(2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: common().glow, color: '#ff8a30', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gl.scale.setScalar(0.9); gl.position.y = -0.35; this.flame.add(gl);
    this.rocket.add(new THREE.Mesh(body, white), new THREE.Mesh(nose.scale(1.02, 1.002, 1.02), red), new THREE.Mesh(mergeGeometries(fins)!, red), win, this.flame); this.rocket.scale.setScalar(1.35); this.rocket.traverse((o) => (o.castShadow = true));
    const n = 120, bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); for (let i = 0; i < n; i++) this.bv.push(new THREE.Vector3().randomDirection().multiplyScalar(0.6 + Math.random() * 1.8)); this.boom = new THREE.Points(bg, new THREE.PointsMaterial({ color: new THREE.Color('#ffb04a').multiplyScalar(1.7), size: 0.13, map: common().glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.boom.frustumCulled = false; this.boom.visible = false;
    t.root.add(s, this.trail.root, this.rocket, this.boom);
  }
  /** The multiplier on the screen now. */
  mult(now: number) { const m = this.t.msg; return !m ? 1 : m.s.phase === 'fly' ? multAt(m.s.air + now - this.t.at) : m.s.end ?? 1; }
  private curve(k: number, out: THREE.Vector3) { return out.set(-1.15 + k * 2.55, 0.55 + (k ** 2.1) * 2.45 + (1 - Math.exp(-k * 7)) * 0.5, -1.72 - Math.min(1, k * 4) * 0.8); }
  update(now: number, dt: number, near: boolean) {
    if (!near) return; const m = this.t.msg, S = m?.s, x = this.mult(now), fly = S?.phase === 'fly', k = fly || S?.phase === 'show' ? 1 - Math.exp(-Math.log(x) * 0.62) : 0;
    const p = this.curve(k, tmp).clone(), q = this.curve(k + 0.01, new THREE.Vector3()); this.rocket.position.copy(p); if (fly) { this.rocket.position.x += Math.sin(now / 37) * 0.006; this.rocket.position.y += Math.sin(now / 29) * 0.006; }
    this.rocket.quaternion.setFromUnitVectors(up, k > 0.004 ? q.sub(p).normalize() : up); this.rocket.visible = S?.phase !== 'show' || x >= MAX_X; this.flame.visible = !!fly; this.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    this.trail.update(k, x, S?.phase === 'show' && x < MAX_X);
    if (S?.phase === 'show' && this.shown !== S.round && now - this.t.at < 400 && x < MAX_X) { this.shown = S.round; this.bt = 0; this.boom.position.copy(p); }
    this.bt += dt; this.boom.visible = this.bt < 1.4; if (this.boom.visible) { const a = this.boom.geometry.attributes['position'] as THREE.BufferAttribute, e = 1 - Math.exp(-this.bt * 3); this.bv.forEach((v, i) => a.setXYZ(i, v.x * e, v.y * e - this.bt * this.bt * 0.4, v.z * e)); a.needsUpdate = true; (this.boom.material as THREE.PointsMaterial).opacity = 1 - this.bt / 1.4; }
    if (now - this.last < (fly ? 50 : 200)) return; this.last = now; if (this.c.width < 1024) { this.c.width = 1024; this.c.height = 546; this.tx.dispose(); } this.draw(now, x, k);
  }
  private draw(now: number, x: number, k: number) {
    const c = this.x, S = this.t.msg?.s, W = 1024, H = 546, end = S?.phase === 'show', top = end && x >= MAX_X; c.direction = 'rtl';
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, end && !top ? '#2a0710' : '#050a1c'); g.addColorStop(1, end && !top ? '#5c1020' : '#123a66'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (const [a, b, s] of this.stars) { c.fillStyle = `rgba(255,255,255,${0.25 + s * 0.6})`; const o = S?.phase === 'fly' ? now * 0.00006 * (1 + s * 3) * (1 + k * 3) : now * 0.000004; c.fillRect(((a - o * 0.6) % 1 + 1) % 1 * W, ((b + o) % 1) * H, 1.5 + s * 2.5, 1.5 + s * 2.5); }
    c.strokeStyle = 'rgba(120,200,255,.13)'; c.lineWidth = 1; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(0, (i * H) / 8); c.lineTo(W, (i * H) / 8); c.moveTo((i * W) / 8, 0); c.lineTo((i * W) / 8, H); c.stroke(); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; const t = (s: string, y: number, z: number, col: string, X = W * 0.4) => { c.font = `800 ${z}px ${FONT}`; c.fillStyle = 'rgba(0,0,0,.45)'; c.fillText(s, X + 3, y + 5); c.fillStyle = col; c.fillText(s, X, y); };
    if (!S || S.phase === 'bet') { const l = Math.ceil(this.t.left(now) / 1000); t('81x on crash', H * 0.26, 74, '#7fe0ff', W / 2); if (S?.left) t(String(l), H * 0.55, 190, '#fff', W / 2); else t(tr('שימו הימור כדי לשגר'), H * 0.55, 62, '#fff', W / 2); }
    else { t(x.toFixed(2) + 'x', H * 0.36, x >= 10 ? 158 : 190, top ? '#ffd76a' : end ? '#ff7585' : '#fff', x >= 10 ? W * 0.33 : W * 0.4); if (end) t(tr(top ? 'הגיע לפסגה!' : 'התרסק'), H * 0.63, 68, '#fff'); }
    (S?.history ?? []).slice(0, 8).forEach((h: number, i: number) => { const X = W - 70 - i * 122; c.beginPath(); c.roundRect(X - 54, H - 58, 108, 42, 12); c.fillStyle = 'rgba(0,0,0,.55)'; c.fill(); c.font = `700 27px ${FONT}`; c.fillStyle = h >= 10 ? '#ffd76a' : h >= 2 ? '#7dffb0' : '#ff8a96'; c.fillText(h.toFixed(2) + 'x', X, H - 35); }); this.tx.needsUpdate = true;
  }
}
export function multiplier(t: TableView, now = performance.now()) { return ((t as any).extra as CrashParts).mult(now); }
