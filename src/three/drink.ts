import * as THREE from 'three';
import { SIPS } from '../../shared/emotes.ts';
import { ss } from './smoke.ts';
/** A mug of beer or a shot in the right hand: from the table to the lips and back. */
const S = [{ r: 0, h: 0 }, { r: 0.037, h: 0.145 }, { r: 0.021, h: 0.058 }];
let mats: { glass: THREE.MeshStandardMaterial; beer: THREE.MeshStandardMaterial; foam: THREE.MeshStandardMaterial; shot: THREE.MeshStandardMaterial } | null = null;
const M = () => (mats ??= { glass: new THREE.MeshStandardMaterial({ color: '#dff0f5', transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }), beer: new THREE.MeshStandardMaterial({ color: '#d07a06', emissive: '#a04a00', emissiveIntensity: 0.5, roughness: 0.15 }), foam: new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.95, emissive: '#6b6250', emissiveIntensity: 0.35 }), shot: new THREE.MeshStandardMaterial({ color: '#c9711a', emissive: '#7a3305', emissiveIntensity: 0.6, roughness: 0.1 }) });
export class DrinkShow {
  root = new THREE.Group(); end = -1; private liquid: THREE.Mesh; private foam: THREE.Mesh | null = null; private beats = 0; private level = 1;
  /** `sipAt`: when the last sip began, on the same clock as `t`; `sips`: how many there were. */
  constructor(public kind: number, public t: number, public sips: number, public sipAt: number, private beat: (n: 'gulp' | 'slam' | 'clink') => void) {
    const s = S[kind]!, m = M(), beer = kind === 1; this.level = this.fill;
    const glass = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.002], [s.r * 0.9, 0.002], [s.r * (beer ? 0.98 : 0.86), s.h * 0.1], [s.r, s.h], [s.r * 0.92, s.h], [s.r * (beer ? 0.9 : 0.74), s.h * 0.16], [0, s.h * 0.15]].map(([a, b]) => new THREE.Vector2(a!, b!)), 28), m.glass); glass.renderOrder = 4; this.liquid = new THREE.Mesh(new THREE.CylinderGeometry(s.r * 0.9, s.r * (beer ? 0.88 : 0.74), 1, 24).translate(0, 0.5, 0), beer ? m.beer : m.shot); this.liquid.position.y = s.h * 0.16; this.root.add(this.liquid, glass);
    if (beer) { this.foam = new THREE.Mesh(mergeFoam(s.r), m.foam); this.root.add(this.foam); const h = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0065, 10, 24, Math.PI).rotateZ(-Math.PI / 2).rotateY(Math.PI / 2), m.glass); h.position.set(0, s.h * 0.52, s.r * 0.97); this.root.add(h); }
    this.root.traverse((o) => (o.castShadow = (o as THREE.Mesh).material !== m.glass));
  }
  /** When the glass was put down before the end of a sip, because the hand has something else to do. */
  private cut = -99; private kept(a: number, b: number) { return this.cut > this.sipAt ? 1 - ss(a, b, this.t - this.cut) : 1; }
  /** Is the hand on its way to the lips or back, for somebody at a table? */
  get busy() { return this.end < 0 && this.cut <= this.sipAt && this.t > this.sipAt && this.hold(false) > 0; }
  /** Back on the table with it. False when it stands there already. */
  put() { if (!this.busy) return false; this.cut = this.t; return true; }
  get size() { return S[this.kind]!; }
  private get D() { return this.kind === 1 ? 2.15 : 1.45; }
  private get fill() { return this.kind === 1 ? Math.max(0, 1 - this.sips / SIPS) : this.t > 1.2 ? 0 : 1; }
  /** 0 to 1: on its way to the lips; tipped; held by the hand. */
  get lift() { const u = this.t - this.sipAt; return this.kept(0, 0.34) * ss(0.35, 0.9, u) * (1 - ss(this.D, this.D + 0.55, u)); }
  get tip() { const u = this.t - this.sipAt; return this.kept(0, 0.2) * ss(0.8, 1.1, u) * (1 - ss(this.D - 0.15, this.D + 0.12, u)); }
  hold(stand: boolean) { const u = this.t - this.sipAt; return this.end >= 0 ? 1 - ss(0, 0.4, this.end) : stand ? ss(0, 0.35, this.t) * (this.kind === 2 ? 1 - ss(2.6, 3, this.t) : 1) : this.kept(0.32, 0.46) * ss(0, 0.35, u) * (1 - ss(this.D + 0.6, this.D + 0.95, u)); }
  get over() { return this.end > 0.45 || (this.kind === 2 && this.t > 3.3); }
  get angle() { return this.tip * (this.kind === 2 ? 1.75 : 0.75 + (1 - this.fill) * 0.75); }
  update(dt: number, visible: boolean) {
    this.t += dt; if (this.end >= 0) this.end += dt; const u = this.t - this.sipAt, s = this.size; this.root.visible = visible;
    const want = this.kind === 1 && u < 1.2 ? Math.min(1, this.fill + 1 / SIPS) : this.fill; this.level += (want - this.level) * Math.min(1, dt * 4);
    const L = Math.max(0.001, this.level * s.h * (this.kind === 1 ? 0.68 : 0.7)); this.liquid.scale.y = L; this.liquid.visible = this.level > 0.02; if (this.foam) { this.foam.position.y = s.h * 0.16 + L; this.foam.scale.y = 0.45 + this.level * 0.55; }
    const k = this.sipAt + 1; if (u > 1 && u < 1.4 && this.beats !== k) { this.beats = k; this.beat('gulp'); } if (u > this.D + 0.5 && u < this.D + 0.8 && this.beats === k) { this.beats = -k; this.beat(this.kind === 2 ? 'slam' : 'clink'); }
    this.root.scale.setScalar(this.end >= 0 ? 1 - ss(0.1, 0.4, this.end) + 0.001 : ss(0, 0.2, this.t) * (this.kind === 2 ? 1 - ss(2.95, 3.25, this.t) : 1) + 0.001);
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
function mergeFoam(r: number) { const g = new THREE.SphereGeometry(r * 0.93, 22, 12, 0, 6.2832, 0, Math.PI / 2), p = g.attributes['position'] as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 0.62 * (1 + 0.16 * Math.sin(p.getX(i) * 260) * Math.cos(p.getZ(i) * 240))); g.computeVertexNormals(); return g; }
