import * as THREE from 'three';
import { CARD_H, CARD_W, cardSheet, cardUv, chipEdge, chipFace } from './textures.ts';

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
export interface Stack { x: number; y: number; z: number; amount: number }
interface Flight { from: THREE.Vector3; to: THREE.Vector3; chips: number[]; t: number; d: number }
export class ChipField {
  root = new THREE.Group();
  private mesh: THREE.InstancedMesh[] = [];
  private cap = 900;
  private stacks = new Map<number, Stack[]>();
  private flights: Flight[] = [];
  private dirty = true;
  private m = new THREE.Matrix4(); private e = new THREE.Euler(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  constructor() {
    const g = new THREE.CylinderGeometry(R, R, H, 24);
    for (const [v, c] of CHIPS) {
      const face = new THREE.MeshStandardMaterial({ map: chipFace(c, chipName(v)), roughness: 0.5 }), edge = new THREE.MeshStandardMaterial({ map: chipEdge(c), roughness: 0.55 });
      const m = new THREE.InstancedMesh(g, [edge, face, face], this.cap); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m); this.mesh.push(m);
    }
  }
  set(table: number, s: Stack[]) { this.stacks.set(table, s); this.dirty = true; }
  drop(table: number) { if (this.stacks.delete(table)) this.dirty = true; }
  fly(from: THREE.Vector3, to: THREE.Vector3, amount: number, d = 0.5, delay = 0) { if (this.flights.length < 60) this.flights.push({ from: from.clone(), to: to.clone(), chips: split(amount, 8), t: -delay / d, d }); }
  update(dt: number) {
    if (!this.dirty && !this.flights.length) return;
    const n = this.mesh.map(() => 0);
    const put = (i: number, x: number, y: number, z: number, r: number, tilt = 0) => {
      if (n[i]! >= this.cap) return;
      this.q.setFromEuler(this.e.set(tilt, r, 0)); this.m.compose(this.p.set(x, y, z), this.q, this.one); this.mesh[i]!.setMatrixAt(n[i]!++, this.m);
    };
    for (const list of this.stacks.values()) for (const s of list) split(s.amount).forEach((c, k) => { const j = Math.sin(k * 12.9 + s.x * 78) * 0.0022; put(c, s.x + j, s.y + H * (k + 0.5), s.z - j * 0.7, k * 1.7 + s.x * 9); });
    for (const f of this.flights) {
      f.t += dt / f.d; if (f.t < 0 || f.t >= 1) continue;
      const e = f.t * f.t * (3 - 2 * f.t);
      f.chips.forEach((c, k) => put(c, f.from.x + (f.to.x - f.from.x) * e, f.from.y + (f.to.y - f.from.y) * e + Math.sin(f.t * Math.PI) * 0.2 + H * (k + 0.5), f.from.z + (f.to.z - f.from.z) * e, k + f.t * 5, Math.sin(f.t * Math.PI) * 0.5));
    }
    const had = this.flights.length; this.flights = this.flights.filter((f) => f.t < 1);
    this.mesh.forEach((m, i) => { m.count = n[i]!; m.instanceMatrix.needsUpdate = true; m.visible = n[i]! > 0; });
    this.dirty = had !== this.flights.length;
  }
}
