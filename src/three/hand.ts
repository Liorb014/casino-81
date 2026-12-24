import * as THREE from 'three';
import type { Person, Solid } from './people.ts';
import { TOP_Y } from './tables.ts';
import { chipEdge, chipFace, glow } from './textures.ts';
import { CHIPS, chipName } from './pieces.ts';
import { ss } from './smoke.ts';

const R = 0.037, H = 0.0088;
/** The player's own hand with a chip in it: it follows the finger over the table, puts the chip down and goes back. */
export class HandChip {
  root = new THREE.Group(); private arm: THREE.Group; private chip: THREE.Mesh; private ring: THREE.Mesh; private shade: THREE.Mesh; private t = 0; private end = -1; private at = new THREE.Vector3(); private to = new THREE.Vector3(); private set = false; private spot: THREE.Vector3 | null = null; private back = new THREE.Vector3(0, 0, 1); private put = false; private down = 1; private gone = false; private from = new THREE.Vector3();
  /** Seen from outside, the character's own arm carries the chip. */ own: Person | null = null;
  /** Everybody else near the table: the hand goes over their hands, never through them. */ others: Person[] = []; private eye = new THREE.Vector3(); private up = 0; private tilt = 0; private last = new WeakMap<Solid, number>(); private lift = new THREE.Vector3();
  done = false; /** Called once when the chip touches the table. */ onDown: () => void = () => {};
  constructor(p: Person, value: number, scene: THREE.Object3D) {
    const c = CHIPS.find(([v]) => v === value)?.[1] ?? '#1c8a50', face = new THREE.MeshStandardMaterial({ map: chipFace(c, chipName(value)), roughness: 0.5 }), edge = new THREE.MeshStandardMaterial({ map: chipEdge(c), roughness: 0.55 });
    this.chip = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 32), [edge, face, face]); this.arm = p.armMesh(); this.chip.castShadow = true;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 1.75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.9, depthWrite: false })); this.ring.renderOrder = 3; this.ring.visible = false;
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow(), color: '#000', transparent: true, opacity: 0.55, depthWrite: false })); this.shade.renderOrder = 2;
    this.root.add(this.chip, this.arm, this.ring, this.shade); scene.add(this.root);
  }
  /** Where the finger points to, and the place on the table it would go to. */
  move(p: THREE.Vector3, spot: THREE.Vector3 | null, cam: THREE.Camera) {
    this.to.copy(p); this.spot = spot; if (!this.set) { this.set = true; this.at.copy(p); }
    // The arm comes from the player's side: from the bottom of the picture, a little from the right.
    this.eye.setFromMatrixPosition(cam.matrixWorld); const e = cam.matrixWorld.elements, up = new THREE.Vector3(e[4], 0, e[6]), fw = new THREE.Vector3(-e[8]!, 0, -e[10]!), rt = new THREE.Vector3(e[0], 0, e[2]); this.back.copy(up).add(fw).normalize().negate().addScaledVector(rt.normalize(), 0.16 + 0.26 * ss(0.05, 0.6, e[9]!)).normalize(); this.down = ss(0.05, 0.6, e[9]!); // looking along the table, the arm lies low
  }
  /** Lets go: onto `spot`, or back to the player when there is none. */
  drop(spot: THREE.Vector3 | null) { if (this.end >= 0) return; this.end = 0; this.spot = spot; this.from.copy(this.at); if (!spot) this.put = true; }
  /** The table shows the bet now, so this chip can go. */
  taken() { this.gone = true; }
  /** How far the hand must rise, and how much steeper the arm must stand, to pass over everybody whose hand, arm or head is under it. */
  private over(p: THREE.Vector3, slope: number, dt: number) {
    let up = 0, tilt = 0; const l = Math.hypot(this.back.x, this.back.z) || 1, bx = this.back.x / l, bz = this.back.z / l, see = (s: Solid) => {
      if (!s.r) return; const mid = (s.a.y + s.b.y) / 2, was = this.last.get(s) ?? mid; this.last.set(s, mid); const soon = Math.min(0.2, (Math.max(0, mid - was) / Math.max(dt, 0.008)) * 0.09); /* a fist on its way up: where it will be in a moment */ for (let i = 0; i < 10; i++) {
        const k = (i % 5) / 4, h = i > 4 ? 1 : 0, /* where the chip is, and where it is when it has risen */ x = s.a.x + (s.b.x - s.a.x) * k - p.x - this.lift.x * h, y = s.a.y + (s.b.y - s.a.y) * k + soon, z = s.a.z + (s.b.z - s.a.z) * k - p.z - this.lift.z * h, along = x * bx + z * bz, thick = ss(0.05, 0.45, along) * 0.055, /* the sleeve is wider than the hand */ wide = s.r + 0.065 + thick, high = y + s.r + 0.075 + thick * (1.4 + this.tilt) - (p.y + slope * Math.max(0, along)); if (high <= 0) continue;
        const soft = 0.1 + high * 0.5, /* the higher it is, the sooner the hand begins to rise */ need = high * ss(wide + soft, wide, Math.abs(x * bz - z * bx)) * ss(-wide - soft, -wide, along) * ss(1.4, 1.1, along); if (need <= 0) continue; const far = ss(0.2, 0.6, along); up = Math.max(up, need * (1 - far)); tilt = Math.max(tilt, (need * far) / Math.max(0.2, along));
      }
    };
    for (const o of this.others) if (o.root.visible && Math.hypot(o.root.position.x - p.x, o.root.position.z - p.z) < 2.1) o.solids().forEach(see);
    this.up += (Math.min(0.8, up) - this.up) * (1 - Math.exp(-dt * (up > this.up ? 70 : 9))); this.tilt += (Math.min(2.5, tilt) - this.tilt) * (1 - Math.exp(-dt * (tilt > this.tilt ? 70 : 9)));
    // It rises towards the eye, so in the picture the chip stays right above the finger.
    this.lift.copy(this.eye).sub(p).normalize(); this.lift.multiplyScalar(this.up / Math.max(0.5, this.lift.y));
  }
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
    const slope = (-0.02 + 0.62 * this.down) / 0.8, touch = this.end < 0 ? 0 : this.spot ? ss(0, 0.13, this.end) : 0; if (!this.own) this.over(chip, slope, dt); else this.lift.setScalar(0);
    this.shade.position.set(chip.x, TOP_Y + 0.003, chip.z); (this.shade.material as THREE.MeshBasicMaterial).opacity = this.chip.visible ? 0.5 * (this.put ? 0.4 : 1) : 0;
    // Fingertips on the chip, the forearm rising towards the player.
    const E = this.back.clone().multiplyScalar(0.8).setY(0.8 * (slope + this.tilt)).normalize(), f = E.clone().negate(), n = new THREE.Vector3(0, -1, 0); n.addScaledVector(f, -n.dot(f)).normalize(); const x = new THREE.Vector3().crossVectors(f, n), m = new THREE.Matrix4().makeBasis(f, n, x); this.arm.quaternion.setFromRotationMatrix(m);
    this.arm.position.copy(chip).add(this.lift).addScaledVector(E, away * 0.55); this.arm.position.y += H / 2 + away * 0.12; chip.addScaledVector(this.lift, 1 - touch); /* let go, the chip drops the last bit */ this.arm.visible = away < 0.99 && !this.own; if (this.own && (this.end < 0 || this.end < 0.2 && this.spot)) this.own.follow(this.chip.position);
  }
  dispose() { this.root.removeFromParent(); (this.arm.children[0] as THREE.Mesh).geometry.dispose(); for (const m of [this.chip, this.ring, this.shade]) { m.geometry.dispose(); for (const q of [m.material].flat()) { const t = (q as THREE.MeshStandardMaterial).map; if (t && m === this.chip) t.dispose(); q.dispose(); } } }
}
