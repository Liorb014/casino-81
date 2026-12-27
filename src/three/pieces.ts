import * as THREE from 'three';
import { TINTS } from '../../shared/tint.ts';
import { CARD_H, CARD_W, cardSheet, cardUv, chipEdge, chipFace, halo } from './textures.ts';

// ---- cards
let cardMat: THREE.MeshStandardMaterial;
const cardGeo = new Map<number, THREE.BufferGeometry>();
function geo(code: number) {
  const old = cardGeo.get(code); if (old) return old;
  const w = CARD_W / 2, h = CARD_H / 2, t = 0.0009, f = cardUv(code), b = cardUv(-1), g = new THREE.BufferGeometry();
  // Lying on the table: the face looks up, the back looks down, the top of the card is towards -z.
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w, t, -h, w, t, -h, w, t, h, -w, t, h, w, -t, -h, -w, -t, -h, -w, -t, h, w, -t, h], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([f.u0, f.v1, f.u1, f.v1, f.u1, f.v0, f.u0, f.v0, b.u0, b.v1, b.u1, b.v1, b.u1, b.v0, b.u0, b.v0], 2));
  g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
  cardGeo.set(code, g); return g;
}
/** One card. `code` is -1 while this player isn't allowed to know it. */
export class Card {
  mesh: THREE.Mesh;
  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private q0 = new THREE.Quaternion(); private q1 = new THREE.Quaternion();
  private t = 1; private d = 1; private wait = 0; private lift = 0; dead = false;
  constructor(public code: number, parent: THREE.Object3D) {
    cardMat ??= new THREE.MeshStandardMaterial({ map: cardSheet(), roughness: 0.42, alphaTest: 0.5 });
    this.mesh = new THREE.Mesh(geo(code), cardMat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; parent.add(this.mesh);
  }
  setCode(c: number) { this.code = c; this.mesh.geometry = geo(c); }
  place(p: THREE.Vector3, q: THREE.Quaternion) { this.mesh.position.copy(p); this.mesh.quaternion.copy(q); this.to.copy(p); this.q1.copy(q); this.t = 1; }
  moveTo(p: THREE.Vector3, q: THREE.Quaternion, dur = 0.45, wait = 0, lift = 0.09) {
    if (this.to.distanceToSquared(p) < 1e-8 && Math.abs(this.q1.dot(q)) > 0.99999) return false;
    this.from.copy(this.mesh.position); this.q0.copy(this.mesh.quaternion); this.to.copy(p); this.q1.copy(q); this.t = 0; this.d = dur; this.wait = wait; this.lift = lift; return true;
  }
  /** The table shook: a card that lies still jumps a little. */
  hop(y: number) { if (this.t >= 1 && !this.dead) this.mesh.position.y = this.to.y + y; }
  get waiting() { return this.wait > 0; }
  update(dt: number) {
    if (this.t >= 1) return;
    if (this.wait > 0) { this.wait -= dt; this.mesh.visible = false; return; }
    this.mesh.visible = true;
    this.t = Math.min(1, this.t + dt / this.d); const e = 1 - (1 - this.t) ** 3;
    this.mesh.position.lerpVectors(this.from, this.to, e); this.mesh.position.y += Math.sin(this.t * Math.PI) * this.lift;
    this.mesh.quaternion.slerpQuaternions(this.q0, this.q1, e);
    if (this.t >= 1 && this.dead) this.remove();
  }
  remove() { this.mesh.removeFromParent(); this.dead = true; }
}

// ---- chips: every chip in the casino is drawn by seven instanced meshes, one per value
export const CHIPS: [number, string][] = [[5, '#b3202f'], [25, '#1c8a50'], [100, '#1c1d24'], [500, '#6b2fa8'], [1000, '#c58b1b'], [5000, '#0f7f94'], [10000, '#d0521b']];
export const chipName = (v: number) => (v >= 1000 ? v / 1000 + 'K' : String(v));
const R = 0.037, H = 0.0088;
export function split(amount: number, max = 14): number[] {
  const out: number[] = [];
  for (let i = CHIPS.length - 1; i >= 0; i--) while (amount >= CHIPS[i]![0] && out.length < max) { out.push(i); amount -= CHIPS[i]![0]; }
  return out;
}
/** A player's own chips in columns, one for each value, the dearest first. Each column is an amount that splits into its own value only. */
export function columns(amount: number): number[] {
  const out: number[] = []; for (let i = CHIPS.length - 1; i >= 0; i--) { const v = CHIPS[i]![0], top = i === CHIPS.length - 1; let n = Math.floor(amount / v); amount -= n * v; if (top) n = Math.min(n, 36); for (; n > 0; n -= 12) out.push(v * Math.min(12, n)); }
  return out;
}
/** `on` and `off` are the times between which the stack is there, for chips that are about to go or to come. `tint` is the colour of the player they belong to, `glow` how strongly they show it, `k` their size where several players share a place, and `more` what was paid on top of them. */
export interface Stack { x: number; y: number; z: number; amount: number; on?: number; off?: number; tint?: number; glow?: number; k?: number; more?: number }
interface Flight { from: THREE.Vector3; to: THREE.Vector3; chips: number[]; t: number; d: number; low: number; tint?: number; k: number }
/** Where the chips of the i-th of n players stand on one place, so that none stands in another: x, z and size. */
export function share(i: number, n: number): [number, number, number] {
  const at = (r: number, a: number, k: number): [number, number, number] => [Math.cos(a) * r, Math.sin(a) * r, k], T = Math.PI * 2;
  if (n < 2) return [0, 0, 1]; if (n === 2) return at(0.035, Math.PI * (1 - i), 0.86); if (n === 3) return at(0.036, T * (i / 3) - Math.PI / 2, 0.78); if (n === 4) return at(0.041, T * (i / 4) + Math.PI / 4, 0.74);
  if (n < 8) return i ? at(0.05, T * ((i - 1) / (n - 1)), 0.62) : [0, 0, 0.62]; return i ? (i < 7 ? at(0.036, T * ((i - 1) / 6), 0.45) : at(0.071, T * ((i - 7) / (n - 7)), 0.45)) : [0, 0, 0.45];
}
export class ChipField {
  root = new THREE.Group();
  private mesh: THREE.InstancedMesh[] = [];
  private cap = 900;
  private stacks = new Map<number, Stack[]>();
  private flights: Flight[] = [];
  private dirty = true;
  private m = new THREE.Matrix4(); private e = new THREE.Euler(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  /** What shows whose chips they are: light on the felt around them, a bright rim on top, and a shine on their side. */
  private halo: THREE.InstancedMesh; private rim: THREE.InstancedMesh; private side: THREE.InstancedMesh; private tints = TINTS.map((c) => new THREE.Color(c)); private col = new THREE.Color();
  constructor() {
    const lit = (g: THREE.BufferGeometry, o: THREE.MeshBasicMaterialParameters, order: number) => { const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, ...o }), 600); m.count = 0; m.frustumCulled = false; m.renderOrder = order; m.setColorAt(0, this.col); this.root.add(m); return m; };
    this.halo = lit(new THREE.PlaneGeometry(R * 4.6, R * 4.6).rotateX(-Math.PI / 2), { map: halo(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, 2);
    this.rim = lit(new THREE.RingGeometry(R * 0.86, R * 1.09, 36).rotateX(-Math.PI / 2), {}, 0);
    this.side = lit(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 1, 28, 1, true).translate(0, 0.5, 0), { transparent: true, opacity: 0.5, depthWrite: false }, 3);
    const g = new THREE.CylinderGeometry(R, R, H, 24);
    for (const [v, c] of CHIPS) {
      const face = new THREE.MeshStandardMaterial({ map: chipFace(c, chipName(v)), roughness: 0.5 }), edge = new THREE.MeshStandardMaterial({ map: chipEdge(c), roughness: 0.55 });
      const m = new THREE.InstancedMesh(g, [edge, face, face], this.cap); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m); this.mesh.push(m);
    }
  }
  /** Chips on their way are drawn larger when the table is seen from further off. */
  big = 1; private sc = new THREE.Vector3(1, 1, 1); private sc2 = new THREE.Vector3();
  private timed = 0;
  set(table: number, s: Stack[]) { this.stacks.set(table, s); this.dirty = true; for (const x of s) this.timed = Math.max(this.timed, x.on ?? 0, x.off ?? 0); }
  private hops = new Map<number, [number, number]>();
  /** The table shook: its chips jump, the higher ones more. */
  hop(table: number, k: number) { this.hops.set(table, [performance.now(), k]); this.dirty = true; }
  drop(table: number) { if (this.stacks.delete(table)) this.dirty = true; }
  fly(from: THREE.Vector3, to: THREE.Vector3, amount: number, d = 0.5, delay = 0, low = 0.2, tint?: number, k = 1) { if (this.flights.length < 60) this.flights.push({ from: from.clone(), to: to.clone(), chips: split(amount, 8), t: -delay / d, d, low, tint, k }); }
  update(dt: number) {
    const now = performance.now(); if (this.timed) { this.dirty = true; if (now > this.timed + 50) this.timed = 0; }
    if (!this.dirty && !this.flights.length) return;
    const n = this.mesh.map(() => 0);
    const put = (i: number, x: number, y: number, z: number, r: number, tilt = 0, by = this.one) => {
      if (n[i]! >= this.cap) return;
      this.q.setFromEuler(this.e.set(tilt, r, 0)); this.m.compose(this.p.set(x, y, z), this.q, by); this.mesh[i]!.setMatrixAt(n[i]!++, this.m);
    };
    let lit = 0; const own = (tint: number | undefined, x: number, y: number, z: number, h: number, k: number, glow: number, onFelt = true) => {
      if (tint === undefined || lit >= 600) return; const c = this.tints[tint % this.tints.length]!, i = lit++, set = (m: THREE.InstancedMesh, yy: number, s: number, sy: number, f: number) => { this.m.compose(this.p.set(x, yy, z), this.q.identity(), this.sc2.set(s, sy, s)); m.setMatrixAt(i, this.m); m.setColorAt(i, this.col.copy(c).multiplyScalar(f)); };
      set(this.halo, y + 0.0012, onFelt ? k * (0.9 + 0.22 * glow) : 0, 1, Math.min(1, glow)); set(this.rim, y + h + 0.0009, k, 1, 0.25 + 0.75 * Math.min(1, glow)); set(this.side, y, k, h + 0.0006, 0.3 + 0.7 * Math.min(1, glow));
    };
    for (const [id, [at]] of this.hops) if (now - at > 420) this.hops.delete(id);
    for (const [id, list] of this.stacks) { const hp = this.hops.get(id), a = hp ? (now - hp[0]) / 420 : 1, up = hp ? hp[1] * 0.011 * Math.abs(Math.sin(a * Math.PI * 2)) * (1 - a) : 0; for (const s of list) if (now >= (s.on ?? 0) && now < (s.off ?? Infinity) && s.amount > 0) {
      const z = s.k ?? 1, L = split(s.amount); if (s.more) L.push(...split(s.more, 10)); this.sc.setScalar(z);
      L.forEach((c, k) => { const j = Math.sin(k * 12.9 + s.x * 78) * 0.0022 * z; put(c, s.x + j * (1 + up * 160), s.y + H * z * (k + 0.5) + up * (1 + k * 0.45), s.z - j * 0.7 * (1 + up * 160), k * 1.7 + s.x * 9 + up * 20, up * Math.sin(k * 7 + s.z * 90) * 9, this.sc); });
      own(s.tint, s.x, s.y + up, s.z, H * z * L.length + up * L.length * 0.45, z, s.glow ?? 1);
    } }
    for (const f of this.flights) {
      f.t += dt / f.d; if (f.t < 0 || f.t >= 1) continue;
      const e = f.t * f.t * (3 - 2 * f.t), b = f.k * (1 + (this.big - 1) * Math.min(1, f.t * 5, (1 - f.t) * 5)); this.sc.setScalar(b);
      f.chips.forEach((c, k) => put(c, f.from.x + (f.to.x - f.from.x) * e, f.from.y + (f.to.y - f.from.y) * e + Math.sin(f.t * Math.PI) * f.low + H * b * (k + 0.5), f.from.z + (f.to.z - f.from.z) * e, k + f.t * 5, Math.sin(f.t * Math.PI) * f.low * 2.5, this.sc));
      own(f.tint, f.from.x + (f.to.x - f.from.x) * e, f.from.y + (f.to.y - f.from.y) * e + Math.sin(f.t * Math.PI) * f.low, f.from.z + (f.to.z - f.from.z) * e, H * b * f.chips.length, b, 1, false);
    }
    const had = this.flights.length; this.flights = this.flights.filter((f) => f.t < 1);
    this.mesh.forEach((m, i) => { m.count = n[i]!; m.instanceMatrix.needsUpdate = true; m.visible = n[i]! > 0; });
    for (const m of [this.halo, this.rim, this.side]) { m.count = lit; m.visible = lit > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    this.dirty = had !== this.flights.length || this.hops.size > 0;
  }
}
