import * as THREE from 'three';
import { tex } from './textures.ts';
const made = new Map<string, THREE.Texture>();
const picture = (e: string) => { let t = made.get(e); if (!t) made.set(e, (t = tex(160, 160, (c) => { c.font = '118px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 10; c.fillText(e, 80, 88); }))); return t; };
/** An emoji that pops up over a head, floats and fades. */
export class FloatEmoji {
  t = 0; up = 0; at = new THREE.Vector3(); private s: THREE.Sprite; private y = 0;
  constructor(public id: number, public e: string, parent: THREE.Object3D) { this.s = new THREE.Sprite(new THREE.SpriteMaterial({ map: picture(e), transparent: true, depthWrite: false, toneMapped: false })); this.s.renderOrder = 6; this.s.visible = false; parent.add(this.s); }
  update(dt: number, cam: THREE.Vector3) {
    this.t += dt; const t = this.t, d = cam.distanceTo(this.at), pop = t < 0.28 ? 1.25 * Math.sin((t / 0.28) * 1.9) : 1 + 0.18 * Math.exp(-(t - 0.28) * 9); this.y += (this.up - this.y) * Math.min(1, dt * 8);
    this.s.visible = d > 0.45; this.s.position.copy(this.at); this.s.position.y += 0.2 + this.y + t * 0.05 + Math.sin(t * 3) * 0.012; this.s.position.x += Math.sin(t * 2.2) * 0.012; this.s.scale.setScalar(Math.max(0.24, Math.min(0.55, d * 0.062)) * pop); (this.s.material as THREE.SpriteMaterial).opacity = t > 2.9 ? Math.max(0, 1 - (t - 2.9) / 0.7) : 1;
  }
  dispose() { this.s.removeFromParent(); this.s.material.dispose(); }
}
