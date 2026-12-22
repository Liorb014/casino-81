import * as THREE from 'three';
/** The scene of a line on the edge of the table: heap, chopping with a card, the sniff, and what stays on the face after it. */
export const LINE_S = 7, FACE_FROM = 5.2, RED_FROM = 7, LINE_END = 15;
const ss = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const HALF = 0.075, N = 190;
/** Where the line lies, in the character's own space: height and distance in front of it. `table` puts up a small round table. */
export interface Spot { y: number; z: number; table: boolean }
export interface Fit { slide: number; lean: number; neck: number }
let mats: { powder: THREE.Material; card: THREE.Material; note: THREE.Material; top: THREE.Material; gold: THREE.Material } | null = null; let grain: THREE.BufferGeometry;
const M = () => (mats ??= {
  powder: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#8f8f96', emissiveIntensity: 0.55, roughness: 1 }), card: new THREE.MeshStandardMaterial({ color: '#d7b15c', metalness: 0.7, roughness: 0.3 }), note: new THREE.MeshStandardMaterial({ color: '#7fae8c', roughness: 0.8 }),
  top: new THREE.MeshStandardMaterial({ color: '#17110f', roughness: 0.2 }), gold: new THREE.MeshStandardMaterial({ color: '#d9b25f', metalness: 1, roughness: 0.28 }),
});
export const grains = () => (grain ??= new THREE.IcosahedronGeometry(1, 0));
export const powderMat = () => M().powder;
export class LineShow {
  root = new THREE.Group();
  t: number; fit: Fit;
  private g: THREE.InstancedMesh; private card: THREE.Mesh; private note: THREE.Mesh; private stand: THREE.Group | null = null; private beats = 0;
  private a: { h: THREE.Vector3; l: THREE.Vector3; s: number; d: number }[] = [];
  /** `bare`: without a straw, the nose goes right down to the table. */
  constructor(start: number, public spot: Spot, public bare: boolean, fit: (nose: THREE.Vector3, face: number) => Fit, private beat: (name: 'chop' | 'sniff') => void) {
    this.t = start; const m = M(); this.fit = bare ? fit(new THREE.Vector3(0, spot.y + 0.011, spot.z), 1.24) : fit(new THREE.Vector3(0, spot.y + 0.078, spot.z - 0.012), 1.05);
    this.g = new THREE.InstancedMesh(grains(), m.powder, N); this.g.frustumCulled = false; let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 0.021, h = (1 - q / 0.021) * 0.013 * r(); this.a.push({ h: new THREE.Vector3(Math.cos(a) * q, h, Math.sin(a) * q * 0.8), l: new THREE.Vector3((r() * 2 - 1) * HALF, r() * 0.0035, (r() + r() - 1) * 0.0052), s: 0.0011 + r() * 0.0021, d: r() }); }
    this.card = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.054, 0.0012), m.card); this.note = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 1, 12, 1, true).translate(0, -0.5, 0), m.note); (m.note as THREE.MeshStandardMaterial).side = THREE.DoubleSide; this.card.castShadow = this.note.castShadow = true;
    this.root.add(this.g, this.card, this.note);
    if (spot.table) { const s = (this.stand = new THREE.Group()); s.position.z = spot.z + 0.02; const y = spot.y; const add = (geo: THREE.BufferGeometry, k: THREE.Material, yy: number) => { const o = new THREE.Mesh(geo, k); o.position.y = yy; o.castShadow = true; s.add(o); }; add(new THREE.CylinderGeometry(0.17, 0.17, 0.022, 40), m.top, y - 0.012); add(new THREE.TorusGeometry(0.17, 0.011, 10, 48).rotateX(Math.PI / 2), m.gold, y - 0.012); add(new THREE.CylinderGeometry(0.018, 0.022, y - 0.04, 14), m.gold, y / 2 - 0.01); add(new THREE.CylinderGeometry(0.12, 0.14, 0.02, 32), m.gold, 0.01); this.root.add(s); }
  }
  /** How far the body is bent towards the line, 0 to 1. */
  get k() { const t = this.t; return Math.max(0.24 * ss(0.25, 0.9, t), ss(3.0, 3.8, t)) * (1 - ss(5.3, 6.1, t)); }
  get back() { return ss(5.5, 6.0, this.t) * (1 - ss(6.3, 6.95, this.t)); }
  /** Where along the line the nose is. */
  get x() { return -HALF + 2 * HALF * ss(3.9, 5.2, this.t); }
  get arms() { return ss(0, 0.35, this.t) * (1 - ss(5.35, 6.0, this.t)); }
  /** Right wrist, fingers and palm, in the character's space. `nose` is where the nostrils are now. */
  hand(nose: THREE.Vector3, w: THREE.Vector3, f: THREE.Vector3, n: THREE.Vector3) {
    const t = this.t, { y, z } = this.spot, c = this.chop();
    w.set(-0.05 + c.x * 0.9, y + 0.075 + c.hop, z - 0.125); f.set(0.28, -0.42, 1); n.set(0.5, -0.8, -0.1);
    const s = ss(2.75, 3.3, t); if (s && this.bare) { w.lerp(new THREE.Vector3(-0.25, y + 0.03, z - 0.1), s); f.lerp(new THREE.Vector3(0.45, -0.1, 1), s); n.lerp(new THREE.Vector3(0, -1, 0), s); } else if (s) { w.lerp(new THREE.Vector3(nose.x - 0.115, nose.y - 0.035, nose.z - 0.045), s); f.lerp(new THREE.Vector3(1, 0.02, 0.42), s); n.lerp(new THREE.Vector3(0.1, -1, -0.2), s); }
  }
  private chop() { const t = this.t, on = t > 0.85 && t < 2.75; return { x: on ? Math.sin((t - 0.85) * 3.3) * HALF * 0.8 : 0, hop: on ? Math.max(0, Math.sin(t * 27)) * 0.02 : 0.004, on }; }
  update(dt: number, nose: THREE.Vector3) {
    this.t += dt; const t = this.t, { y, z } = this.spot, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = this.chop();
    const out = ss(0.35, 0.75, t), mix = ss(0.95, 2.7, t), x = t > 3.9 ? this.x : -9;
    this.root.visible = t < LINE_S; if (this.root.visible) {
      this.a.forEach((a, i) => { const k = ss(a.d * 0.5, a.d * 0.5 + 0.5, mix), gone = t > 3.9 && a.l.x < x + 0.012 * a.d - 0.004; p.lerpVectors(a.h, a.l, k); p.y += (1 - out) * 0.06 + a.s * 0.5; p.x += c.on && k > 0.05 && k < 0.95 ? Math.sin(t * 40 + i) * 0.0015 : 0; m.compose(p.set(p.x, p.y + y, p.z + z), q, s.setScalar(gone || t > 5.25 || out < a.d * 0.8 ? 0 : a.s)); this.g.setMatrixAt(i, m); }); this.g.instanceMatrix.needsUpdate = true;
      this.card.visible = t > 0.7 && t < 2.95; this.card.position.set(c.x, y + 0.028 + c.hop + ss(2.75, 2.95, t) * 0.05, z); this.card.rotation.set(-0.2, Math.sin(t * 5) * 0.35, 0);
      this.note.visible = !this.bare && t > 3.05 && t < 5.6; if (this.note.visible) { this.note.position.copy(nose); const to = p.set(nose.x + 0.004, Math.max(y + 0.003, nose.y - 0.085), nose.z + 0.012).sub(nose), L = to.length(); this.note.scale.set(1, L, 1); this.note.quaternion.setFromUnitVectors(s.set(0, -1, 0), to.divideScalar(L)); }
      if (this.stand) this.stand.scale.setScalar(Math.max(0.001, ss(0, 0.3, t) * (1 - ss(6.5, 6.95, t))));
    }
    const b = t < 0.85 ? 0 : t < 2.75 ? Math.floor((t * 27) / (Math.PI * 2)) : t < 3.9 ? 1000 : 2000; if (b !== this.beats) { this.beats = b; if (b && b < 1000) this.beat('chop'); else if (b === 2000 && t < 4.4) this.beat('sniff'); }
  }
  dispose() { this.root.removeFromParent(); this.g.dispose(); for (const o of [this.card, this.note]) o.geometry.dispose(); this.stand?.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
