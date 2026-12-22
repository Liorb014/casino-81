import * as THREE from 'three';
import type { Person } from './people.ts';
import { TOP_Y } from './tables.ts';
import { chipEdge, chipFace, glow } from './textures.ts';
import { CHIPS, chipName } from './pieces.ts';
import { ss } from './smoke.ts';

const R = 0.037, H = 0.0088;
/** The player's own hand with a chip in it: it follows the finger over the table, puts the chip down and goes back. */
export class HandChip {
  root = new THREE.Group(); private arm: THREE.Mesh; private chip: THREE.Mesh; private ring: THREE.Mesh; private shade: THREE.Mesh; private t = 0; private end = -1; private at = new THREE.Vector3(); private to = new THREE.Vector3(); private set = false; private spot: THREE.Vector3 | null = null; private back = new THREE.Vector3(0, 0, 1); private put = false; private down = 1; private gone = false; private from = new THREE.Vector3();
  /** Seen from outside, the character's own arm carries the chip. */ own: Person | null = null;
  done = false; /** Called once when the chip touches the table. */ onDown: () => void = () => {};
  constructor(p: Person, value: number, scene: THREE.Object3D) {
    const c = CHIPS.find(([v]) => v === value)?.[1] ?? '#1c8a50', face = new THREE.MeshStandardMaterial({ map: chipFace(c, chipName(value)), roughness: 0.5 }), edge = new THREE.MeshStandardMaterial({ map: chipEdge(c), roughness: 0.55 });
    this.chip = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 32), [edge, face, face]); this.arm = p.armMesh(); this.arm.castShadow = this.chip.castShadow = true;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 1.75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.9, depthWrite: false })); this.ring.renderOrder = 3; this.ring.visible = false;
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow(), color: '#000', transparent: true, opacity: 0.55, depthWrite: false })); this.shade.renderOrder = 2;
    this.root.add(this.chip, this.arm, this.ring, this.shade); scene.add(this.root);
  }
  /** Where the finger points to, and the place on the table it would go to. */
  move(p: THREE.Vector3, spot: THREE.Vector3 | null, cam: THREE.Camera) {
    this.to.copy(p); this.spot = spot; if (!this.set) { this.set = true; this.at.copy(p); }
    // The arm comes from the player's side: from the bottom of the picture, a little from the right.
    const e = cam.matrixWorld.elements, up = new THREE.Vector3(e[4], 0, e[6]), fw = new THREE.Vector3(-e[8]!, 0, -e[10]!), rt = new THREE.Vector3(e[0], 0, e[2]); this.back.copy(up).add(fw).normalize().negate().addScaledVector(rt.normalize(), 0.16 + 0.26 * ss(0.05, 0.6, e[9]!)).normalize(); this.down = ss(0.05, 0.6, e[9]!); // looking along the table, the arm lies low
  }
  /** Lets go: onto `spot`, or back to the player when there is none. */
  drop(spot: THREE.Vector3 | null) { if (this.end >= 0) return; this.end = 0; this.spot = spot; this.from.copy(this.at); if (!spot) this.put = true; }
  /** The table shows the bet now, so this chip can go. */
  taken() { this.gone = true; }
  update(dt: number, now: number) {
    this.t += dt; const over = this.spot && this.end < 0; this.ring.visible = !!over; if (over) { this.ring.position.copy(this.spot!).y += 0.004; this.ring.scale.setScalar(1 + Math.sin(now / 130) * 0.07); }
    if (this.gone && this.put && this.end > 0.17) this.chip.visible = false;
    let away = 1 - ss(0, 0.2, this.t); const chip = this.chip.position;
    if (this.end < 0) { this.at.lerp(this.to, 1 - Math.exp(-dt * 22)); chip.copy(this.at); chip.y += 0.035; }
    else {
      this.end += dt; const s = this.spot;
      if (s) { const k = ss(0, 0.15, this.end); chip.lerpVectors(this.from, s, k); chip.y = THREE.MathUtils.lerp(this.from.y + 0.035, s.y + H / 2, k); if (this.end > 0.15 && !this.put) { this.put = true; this.onDown(); } away = ss(0.22, 0.6, this.end); if (this.end > 1.6) this.done = true; }
      else { away = ss(0, 0.3, this.end); chip.copy(this.from).addScaledVector(this.back, away * 0.4); chip.y += 0.035 + away * 0.15; this.chip.scale.setScalar(1 - away * 0.7); if (this.end > 0.3) this.done = true; }
    }
    this.shade.position.set(chip.x, TOP_Y + 0.003, chip.z); (this.shade.material as THREE.MeshBasicMaterial).opacity = this.chip.visible ? 0.5 * (this.put ? 0.4 : 1) : 0;
    // Fingertips on the chip, the forearm rising towards the player.
    const E = this.back.clone().multiplyScalar(0.8).setY(-0.02 + 0.62 * this.down).normalize(), f = E.clone().negate(), n = new THREE.Vector3(0, -1, 0); n.addScaledVector(f, -n.dot(f)).normalize(); const x = new THREE.Vector3().crossVectors(f, n), m = new THREE.Matrix4().makeBasis(f, n, x); this.arm.quaternion.setFromRotationMatrix(m);
    this.arm.position.copy(chip).addScaledVector(E, away * 0.55); this.arm.position.y += H / 2 + away * 0.12; this.arm.visible = away < 0.99 && !this.own; if (this.own && (this.end < 0 || this.end < 0.2 && this.spot)) this.own.follow(this.chip.position);
  }
  dispose() { this.root.removeFromParent(); this.arm.geometry.dispose(); for (const m of [this.chip, this.ring, this.shade]) { m.geometry.dispose(); for (const q of [m.material].flat()) { const t = (q as THREE.MeshStandardMaterial).map; if (t && m === this.chip) t.dispose(); q.dispose(); } } }
}
