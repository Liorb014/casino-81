import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../../shared/look.ts';
import { Person } from './people.ts';
import { checker, glow, wall } from './textures.ts';

/** The dressing room: a small room of its own, far from the hall, where a double of the player's character stands while its looks are being chosen. Nothing is ever in the way there, and the character itself stays in its chair or place. */
export class Fitting {
  static readonly AT = new THREE.Vector3(200, 0, 0);
  root = new THREE.Group(); private junk: { dispose(): void }[] = [];
  p: Person;
  constructor(look: Look, name = '') {
    this.root.position.copy(Fitting.AT); this.p = new Person({ ...look }, 'player', true); this.p.near = true; this.p.setLod(false); this.p.setName(name); this.root.add(this.p.root);
    const W = 7, H = 4.2, B = -2.4, F = 6, glowT = this.keep(glow()), gold = this.keep(new THREE.MeshStandardMaterial({ color: '#d9b25f', metalness: 1, roughness: 0.3 })), pool = (c: string, o: number) => this.keep(new THREE.MeshBasicMaterial({ map: glowT, color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false }));
    const plane = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0) => { const q = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(w, h)), m); q.rotation.set(rx, ry, 0, 'YXZ'); q.position.set(x, y, z); this.root.add(q); return q; };
    const tile = (t: THREE.Texture, a: number, b: number) => { const q = this.keep(t.clone()); q.repeat.set(a, b); q.needsUpdate = true; return q; }, wt = this.keep(wall('#5c1322')), ck = this.keep(checker()), D = F - B, mid = (F + B) / 2;
    plane(W, D, this.keep(new THREE.MeshStandardMaterial({ map: tile(ck, W / 2.7, D / 2.7), roughness: 0.22, metalness: 0.05 })), 0, 0, mid, -Math.PI / 2).receiveShadow = true;
    plane(W, D, this.keep(new THREE.MeshStandardMaterial({ color: '#2b1712', roughness: 0.85, emissive: '#3a2412', emissiveIntensity: 0.5 })), 0, H, mid, Math.PI / 2);
    plane(W, H, this.keep(new THREE.MeshStandardMaterial({ map: tile(wt, W / 3.4, 1), roughness: 0.7 })), 0, H / 2, B); const side = this.keep(new THREE.MeshStandardMaterial({ map: tile(wt, D / 3.4, 1), roughness: 0.7 }));
    plane(D, H, side, -W / 2, H / 2, mid, 0, Math.PI / 2); plane(D, H, side, W / 2, H / 2, mid, 0, -Math.PI / 2); plane(3.4, 3.4, pool('#ffd092', 0.3), 0, 0.012, 0, -Math.PI / 2);
    const g: THREE.BufferGeometry[] = [new THREE.BoxGeometry(W, 0.16, 0.06).translate(0, 0.08, B + 0.03), new THREE.BoxGeometry(W, 0.12, 0.1).translate(0, H - 0.06, B + 0.05), new THREE.TorusGeometry(1.5, 0.02, 8, 80).rotateX(Math.PI / 2).translate(0, 0.012, 0)], b: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) for (const x of [1.35, 2.7]) { g.push(new THREE.CylinderGeometry(0.05, 0.02, 0.3, 12).translate(s * x, 1.95, B + 0.12)); b.push(new THREE.SphereGeometry(0.075, 14, 10).translate(s * x, 2.17, B + 0.12)); plane(2.2, 2.6, pool('#ffb765', 0.4), s * x, 2.25, B + 0.03); }
    this.root.add(new THREE.Mesh(this.keep(mergeGeometries(g)!), gold), new THREE.Mesh(this.keep(mergeGeometries(b)!), this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdf9e').multiplyScalar(2.2) }))));
  }
  private keep<T extends { dispose(): void }>(x: T) { this.junk.push(x); return x; }
  update(dt: number) { this.p.headYaw = this.p.headPitch = 0; this.p.update(dt); }
  dispose() { this.root.removeFromParent(); this.p.dispose(); for (const x of this.junk) x.dispose(); }
}
