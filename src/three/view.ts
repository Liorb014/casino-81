import * as THREE from 'three';
import { settings } from '../settings.ts';
import { BJ, DOOR_W, GAMES, LOBBY_X, LOBBY_Z, PLAZA_X, PLAZA_Z, RL, WINGS, WING_HALF, bjPoint, byPillar, inWing, nearWalk, pkPoint, slotX, tablePose, toLocal, walkable, wingLength, type Game } from '../../shared/layout.ts';
import { PLAZA_H, WING_H } from './hall.ts';
import type { Body } from './crowd.ts';
import type { Person } from './people.ts';
import { SCREEN, TOP_Y, pokerMid, type TableView } from './tables.ts';
import { ARC } from './textures.ts';

export type Mode = 'eyes' | 'close' | 'float';
/** The camera: through the character's eyes, close to the game, or eyes that float around while the character stays. */
export class View {
  cam = new THREE.PerspectiveCamera(66, 1, 0.04, 120);
  mode: Mode = 'eyes';
  yaw = Math.PI; pitch = 0; // where the eyes look
  fly = new THREE.Vector3(); fyaw = 0; fpitch = -0.2;
  stick = { x: 0, y: 0, up: 0 };
  /** Part of the screen's height that the buttons cover at the bottom, and at the top. */
  pad = { bottom: 0.25, top: 0.1, right: 0, side: 0 };
  private lift = 0; private slide = 0;
  private pan = { x: 0, y: 0, z: 1 };
  private pos = new THREE.Vector3(); private q = new THREE.Quaternion(); private fov = 66;
  private k = 1; private p0 = new THREE.Vector3(); private q0 = new THREE.Quaternion(); private f0 = 66;
  private want = new THREE.PerspectiveCamera(); private bob = 0; private eyeY = 1.6;
  /** Whether the camera may leave the game to show the player's own line. */
  cine = true; private shot = -1;
  /** Seconds left of looking at the player's own character from the front, for a gesture. */
  self = 0;
  showMe(s: number) { if (this.mode === 'float' || this.third) return; this.self = s; this.blend(); }
  get facing() { return this.self > 0 && this.mode !== 'float'; }
  moving = false; seatPitch = -0.4;
  /** How far behind the character the camera is; brought all the way in, it looks through the eyes. */
  orbit = 2.7;
  /** The player sees the character from outside, and can turn around it. */
  get third() { return this.mode === 'eyes' && this.orbit > 0.55 && !this.mirror && !this.drift; }
  private pull = 0; private over = 0; private watch: TableView | undefined;
  private turn = 0; /** Behind a seated player the camera turns around a point this far in front of them, at this height, so that they don't hide the game. */ seatAt: [number, number] = [0, 1.36];
  /** While choosing how the character looks, the camera stands in front of its double in the dressing room. */
  mirror = false; model: Person | null = null; /** The next picture is somewhere else altogether: no smooth move there, it would go through walls. */ cut = false;
  /** Coming in from the street: the character walks through the lobby by itself until a finger takes over. `door` is how far the doors are open. */
  intro = 0; door: () => number = () => 1; onIntro: (what: 'greet' | 'in') => void = () => {};
  walkIn() { this.intro = 1; this.mode = 'eyes'; this.yaw = Math.PI; this.pitch = 0.02; this.blend(); }
  /** Before signing in, the camera drifts through the casino. */
  drift = false; private dt = 0;
  places: Record<Game, number> = { blackjack: 4, poker: 2, roulette: 2, wheel: 2, crash: 2, slots: 4 };
  setMode(m: Mode, me?: Body) {
    if (m === this.mode && !(m === 'eyes' && !this.third)) return; this.intro = 0; if (m === 'eyes') this.orbit = 2.7;
    if (m === 'float') { this.fly.copy(this.cam.position); this.fly.y = Math.min(3.1, this.fly.y + 0.9); const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); this.fyaw = Math.atan2(f.x, f.z); this.fpitch = -0.3; this.fly.x -= Math.sin(this.fyaw) * 1.2; this.fly.z -= Math.cos(this.fyaw) * 1.2; this.clampFly(); }
    if (m === 'eyes' && me) { this.yaw = me.pub.table ? me.try : this.yaw; this.pitch = me.pub.table ? this.seatPitch : -0.05; }
    this.mode = m; this.pan = { x: 0, y: 0, z: 1 }; this.blend();
  }
  /** Start a smooth move from the present picture to the next one. */
  blend() { this.k = 0; this.p0.copy(this.cam.position); this.q0.copy(this.cam.quaternion); this.f0 = this.cam.fov; }
  /** The view goes on turning for a moment after a quick swipe: pixels a second, sideways and up. */
  private glide = { x: 0, y: 0 };
  flick(x: number, y: number) { const on = this.mode !== 'close' && Math.hypot(x, y) > 260, k = on ? Math.min(1, 1900 / Math.hypot(x, y)) : 0; this.glide.x = x * k; this.glide.y = y * k; }
  drag(dx: number, dy: number, h: number) {
    if (this.mirror) { this.spin += dx * 0.011; return; }
    if (this.facing) { this.self = 0; this.blend(); } const near = this.mode === 'close', u = Math.min(innerWidth, h), s = (near ? 2.3 / h : 2.75 / Math.max(u, 340)) * settings.look; if (!near) dy *= 0.72; // a swipe across the phone turns the view by about 160 degrees
    if (this.mode === 'close') { this.pan.x = THREE.MathUtils.clamp(this.pan.x - dx * s * 0.6, -0.9, 0.9); this.pan.y = THREE.MathUtils.clamp(this.pan.y - dy * s * 0.6, -0.7, 0.7); } // the table moves along with the finger
    else if (this.mode === 'float') { this.fyaw += dx * s; this.fpitch = THREE.MathUtils.clamp(this.fpitch + dy * s, -1.45, 1.2); }
    else if (this.third) { this.yaw -= dx * s; this.pitch = THREE.MathUtils.clamp(this.pitch - dy * s, -1.18, 0.2); } // around the character: the picture turns to where the finger goes, and down lifts the camera
    else { this.yaw += dx * s; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * s, -1.25, 1.2); }
  }
  zoom(f: number) {
    if (this.mirror) { if (f < 0.985) this.faceUp = true; else if (f > 1.015) this.faceUp = false; return; }
    if (this.mode === 'close') this.pan.z = THREE.MathUtils.clamp(this.pan.z * f, 0.45, 1.5);
    else if (this.mode === 'float') { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion).multiplyScalar((1 - f) * 5); this.fly.add(d); this.clampFly(); }
    else { const was = this.third; if (was || f > 1) this.orbit = THREE.MathUtils.clamp((was ? this.orbit : this.fov >= 66 ? 0.56 : 0.3) * f, 0.3, 4.6); if (!this.third && !was) this.fov = THREE.MathUtils.clamp(this.fov * f, 36, 66); if (was !== this.third) this.blend(); }
  }
  /** How high the room is here, `m` away from any wall; 0 inside a wall and beyond it. */
  private inside(x: number, z: number, m = 0.4) {
    if (Math.abs(x) < PLAZA_X - m && Math.abs(z) < PLAZA_Z - m) return byPillar(x, z, 0.42 + m) ? 0 : PLAZA_H - 0.6;
    if (Math.abs(x) < LOBBY_X && z > PLAZA_Z - m - 0.1 && z < LOBBY_Z - m) { if (z < PLAZA_Z + m) return Math.abs(x) < DOOR_W - 0.05 - m / 2 && this.door() > 0.5 ? 2.9 : 0; return Math.abs(x) < LOBBY_X - m ? 4.1 : 0; }
    for (const g of GAMES) { const a = inWing(g, x, z); if (a.along > -m - 0.1 && a.along < wingLength(g, this.places[g]) - m && Math.abs(a.lat) < WING_HALF - m) return WING_H - 0.5; }
    return 0;
  }
  /** Is this in a row of slot machines, or in the big wheel or screen behind a table? */
  private solid(x: number, z: number, m: number) {
    for (const g of ['slots', 'wheel', 'crash'] as const) { const w = WINGS[g], { along, lat } = inWing(g, x, z); if (along < 0 || Math.abs(lat) > WING_HALF) continue; const i = Math.round((along - w.first) / w.pitch); if (i < 0 || i * 2 >= this.places[g]) return false; const p = toLocal(tablePose(g, i * 2 + (lat > 0 ? 1 : 0)), x, z); return g === 'slots' ? Math.abs(p.x) < 1.87 + m && p.z < -0.1 + m && p.z > -1 - m : Math.abs(p.x) < (g === 'crash' ? 2.3 : 1.5) + m && p.z < -2.15 + m; }
    return false;
  }
  /** How far one can go from here in this direction, up to `max`, before a wall, a pillar or a machine. */
  private free(x: number, z: number, dx: number, dz: number, max: number) { const see = this.solid(x, z, 0.12); for (let d = 0; d < max; d += 0.05) if (!this.inside(x + dx * d, z + dz * d, 0.16) || (!see && this.solid(x + dx * d, z + dz * d, 0.12))) return Math.max(0, d - 0.05); return max; }
  private clampFly() { if (!this.inside(this.fly.x, this.fly.z)) { if (this.fly.z > PLAZA_Z && Math.abs(this.fly.x) < LOBBY_X) { this.fly.x = THREE.MathUtils.clamp(this.fly.x, -LOBBY_X + 0.6, LOBBY_X - 0.6); this.fly.z = THREE.MathUtils.clamp(this.fly.z, PLAZA_Z + 0.5, LOBBY_Z - 0.6); return void (this.fly.y = THREE.MathUtils.clamp(this.fly.y, 0.35, 4.1)); } this.fly.x = THREE.MathUtils.clamp(this.fly.x, -PLAZA_X + 1, PLAZA_X - 1); this.fly.z = THREE.MathUtils.clamp(this.fly.z, -PLAZA_Z + 1, PLAZA_Z - 1); } this.fly.y = THREE.MathUtils.clamp(this.fly.y, 0.35, this.inside(this.fly.x, this.fly.z)); }

  /** Backs away along `dir` until all the points are inside the free part of the screen. */
  private frame(points: THREE.Vector3[], dir: THREE.Vector3, up: THREE.Vector3, min: number, max: number) {
    const c = this.want, mid = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3()); c.fov = 50; c.aspect = this.cam.aspect; c.near = 0.05; c.far = 60; c.up.copy(up); c.updateProjectionMatrix();
    const lo = -1 + this.pad.bottom * 2 + 0.03, hi = 1 - this.pad.top * 2 - 0.03, L = -0.95, R = 0.95 - this.pad.right * 2, v = new THREE.Vector3(), right = new THREE.Vector3(), u2 = new THREE.Vector3(), aim = mid.clone();
    let d = min;
    for (; d < max; d *= 1.045) {
      // Shift the aim so that the points' middle sits in the middle of the free area.
      aim.copy(mid);
      for (let k = 0; k < 3; k++) {
        c.position.copy(aim).addScaledVector(dir, d); c.lookAt(aim); c.updateMatrixWorld(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of points) { v.copy(p).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
        const t = Math.tan((c.fov * Math.PI) / 360) * d; right.setFromMatrixColumn(c.matrixWorld, 0); u2.setFromMatrixColumn(c.matrixWorld, 1); aim.addScaledVector(right, ((x0 + x1) / 2 - (L + R) / 2) * t * c.aspect).addScaledVector(u2, ((y0 + y1) / 2 - (lo + hi) / 2) * t);
        if (k === 2 && x0 >= L && x1 <= R && y0 >= lo && y1 <= hi) return aim;
      }
    }
    return aim;
  }
  private close(t: TableView, seat: number) {
    const g = t.info.game, W = (x: number, y: number, z: number) => t.world(x, y, z), out = new THREE.Vector3(Math.sin(t.pose.ry), 0, Math.cos(t.pose.ry)), side = new THREE.Vector3(Math.cos(t.pose.ry), 0, -Math.sin(t.pose.ry)), P: THREE.Vector3[] = [], S = t.msg?.s, tall = this.cam.aspect < 0.95; let up = new THREE.Vector3(0, 1, 0), dir: THREE.Vector3, min = 0.7;
    if (g === 'blackjack') {
      const own = (S?.spots ?? []).map((q: any, i: number) => (q && q.p === t.meId() ? i : -1)).filter((i: number) => i >= 0) as number[], play = S?.turn && own.includes(S.turn.seat), s = play ? S.turn.seat : seat >= 0 ? seat : 2, a = tall ? 0 : bjPoint(s, 1).a * 0.45; // Upright, only this hand and its neighbours fit at a size that can be read; the rest is a drag away.
      for (let i = 0; i < BJ.seats; i++) if (!tall || Math.abs(i - s) <= 1 || (!play && own.includes(i))) { const q = bjPoint(i, tall && i !== s ? 1.1 : 1.22); P.push(W(q.x, TOP_Y, q.z)); } P.push(W(-0.2, TOP_Y, -0.55), W(0.2, TOP_Y, -0.55), W(0, TOP_Y + 0.1, -0.5));
      dir = new THREE.Vector3(0, tall ? 1.5 : 1.12, 0).addScaledVector(out, Math.cos(a)).addScaledVector(side, Math.sin(a));
    } else if (g === 'roulette') {
      if (S && S.phase !== 'bet' && !(t.shown > 2.5)) { for (const [x, z] of [[-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.6]]) P.push(W(RL.wheelX + x!, TOP_Y, z!)); P.push(W(RL.wheelX, TOP_Y + 0.98, -0.8)); dir = new THREE.Vector3(0, 1.15, 0).add(out); }
      else {
        const x0 = RL.gridX - RL.cell * 1.05, x1 = RL.gridX + RL.cell * 13.1, z0 = RL.gridZ - 0.03, z1 = RL.gridZ + RL.cellH * 5 + 0.03; for (const x of [x0, x1]) for (const z of [z0, z1]) P.push(W(x, TOP_Y, z));
        // On an upright phone the long table is turned to run along the screen.
        if (tall) { up = side.clone().negate(); dir = new THREE.Vector3(0, 1, 0).addScaledVector(side, 0.12); } else dir = new THREE.Vector3(0, 1.7, 0).add(out);
      }
    } else if (g === 'wheel') {
      const spin = S && (S.phase === 'spin' || (S.phase === 'show' && t.shown >= 0 && t.shown < 2.6)); /* then back to the counter, where the chips lie until the next round */ const low = !spin && !tall && this.pad.bottom > 0.3; // on its side, a phone shows the lower half of the wheel over the fields
      for (const a of low ? [1.6, 2, 3, 4, 4.4] : [0, 1, 2, 3, 4, 5]) P.push(W(Math.sin(a * 1.047) * 1.3, 1.92 + Math.cos(a * 1.047) * 1.4, -2.35)); if (!spin) for (const i of [0, 3, 6]) for (const r of [1.5, 2.05]) { const a = (i - 3) * ARC.step * 1.12; P.push(W(Math.sin(a) * r, TOP_Y, ARC.cz + Math.cos(a) * r)); }
      dir = new THREE.Vector3(0, spin ? 0.05 : 0.62, 0).add(out); min = 1.6;
    } else if (g === 'poker') {
      // The player's own cards and the shared ones fill the picture. Everybody else is in the strip at the top, and a drag away.
      const s = seat >= 0 ? seat : 2, me = pkPoint(s, 0.06), a = seat >= 0 ? me.a : 0, mid = (x: number, z: number) => { const p = pokerMid(seat, x, z); return W(p.x, TOP_Y, p.z); }; if (seat >= 0) P.push(W(me.x, TOP_Y, me.z)); P.push(mid(-0.37, -0.1), mid(0.37, -0.1), mid(0, tall ? -0.36 : -0.14));
      if (seat < 0) for (const x of [-1.3, 1.3]) P.push(W(x, TOP_Y, 0));
      dir = new THREE.Vector3(0, tall ? 1.75 : 1.5, 0).addScaledVector(out, Math.cos(a)).addScaledVector(side, Math.sin(a));
    } else if (g === 'slots') { const x = slotX(Math.max(0, seat)); for (const a of [-0.36, 0.44]) for (const y of [0.86, 2.02]) P.push(W(x + a, y, y < 1 ? 0.1 : -0.3)); dir = new THREE.Vector3(0, 0.16, 0).add(out); min = 1.0; }
    else { const s = SCREEN; for (const x of [-1, 1]) for (const y of [-1, 1]) P.push(W(s.x + (x * s.w) / 2, s.y + (y * s.h) / 2, s.z)); P.push(W(-1.15, 0.35, -1.6), W(s.x, s.y + s.h / 2 + 0.25, s.z)); dir = new THREE.Vector3(0, 0.05, 0).add(out); min = 1.6; }
    dir.normalize(); const aim = this.frame(P, dir, up, min, 9), c = this.want, d = c.position.distanceTo(aim) || 1;
    // The player can still look around a little and come closer.
    const r = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), u = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1), mv = new THREE.Vector3().addScaledVector(r, this.pan.x * d * 0.9).addScaledVector(u, -this.pan.y * d * 0.9); const f = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 2).negate();
    this.pos.copy(c.position).add(mv).addScaledVector(f, d * (1 - this.pan.z)); this.q.copy(c.quaternion);
    if (this.pos.y < 1.05) this.pos.y = 1.05;
    return 50;
  }

  /** Behind the character, or wherever around it the finger has turned the camera to. It never goes through a wall. */
  /** In the mirror: come close to the face, while something on it is being chosen. */
  faceUp = false; private nearFace = 0; /** How far the character in the mirror is turned, by the finger or the buttons. */ spin = 0; private spun = 0;
  /** Turns the character back to the front, the short way round. */
  front() { if (Math.cos(this.spin) < 0.4) this.spin = Math.round(this.spin / 6.28319) * 6.28319; }
  /** Starts or ends the mirror. */
  look(model: Person | null) { if (!model && !this.mirror) return; this.model = model; this.mirror = !!model; this.spin = this.spun = 0; this.faceUp = false; this.nearFace = 0; this.cut = true; }
  private far = 0; private feet = new THREE.Vector3(); private dancer = new THREE.Vector3(); private jolt = 0;
  /** The table the player sits at was hit. */
  shake(k: number) { this.jolt = Math.max(this.jolt, k); }
  private behind(me: Body, dt: number) {
    const r = me.p.floor(this.feet), sit = me.p.pose === 'sit'; this.far += ((me.p.dancing ? 1 : 0) - this.far) * Math.min(1, dt * 3); let cp = THREE.MathUtils.clamp(this.pitch - (sit ? 0.12 : 0.2), -1.3, 0.08); if (cp < -0.2) cp += (-0.2 - cp) * this.far * 0.85; // a dancer is looked at from lower down
    const ry = me.p.root.rotation.y, at = new THREE.Vector3(r.x + (sit ? Math.sin(ry) * this.seatAt[0] : 0), sit ? this.seatAt[1] : 1.62, r.z + (sit ? Math.cos(ry) * this.seatAt[0] : 0)), dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(cp), Math.sin(cp), Math.cos(this.yaw) * Math.cos(cp)); let d = this.orbit * (sit ? 0.9 : 1); if (this.far > 0.005) { at.lerp(me.p.floor(this.dancer).setY(1.28), this.far); d += (3.1 - d) * this.far; }
    // While the ball runs, the camera looks over to the roulette wheel.
    const g = this.watch, go = sit && g && g.info.game === 'roulette' && g.msg && (g.msg.s.phase === 'spin' || (g.shown >= 0 && g.shown < 2.5)) ? 1 : 0, board = sit && g && g.info.game === 'roulette' && g.shown >= 2.5 ? 1 : 0; this.over += (board - this.over) * Math.min(1, dt * 1.5); this.pull += (go - this.pull) * Math.min(1, dt * 1.7); if (g && this.pull > 0.005) { const w = g.world(RL.wheelX, 1.42, 0); at.lerp(w, this.pull * 0.97); d *= 1 + this.pull * 0.08; }
    if (g && this.over > 0.005) { const w = g.world(RL.gridX + RL.cell * 6, 1.0, RL.gridZ + RL.cellH * 2.6), c = cp - 0.34 * this.over; at.lerp(w, this.over * 0.85); dir.set(Math.sin(this.yaw) * Math.cos(c), Math.sin(c), Math.cos(this.yaw) * Math.cos(c)); d *= 1 + this.over * 0.36; }
    // A wall is a wall: the camera goes only as far back as there is room. Where that is very little, it goes up and looks over the character's head, instead of coming too close.
    let ahead = 0;    const flat = Math.hypot(dir.x, dir.z), sx = -dir.x / flat, sz = -dir.z / flat, room = this.free(at.x, at.z, sx, sz, d * flat); this.turn = this.turn && !this.cut ? (room < this.turn ? room : this.turn + (room - this.turn) * Math.min(1, dt * 4)) : room;
    if (this.turn < d * flat - 0.001) { ahead = 1 - this.turn / (d * flat); const near = Math.min(d, 1), c = Math.max(0.17, Math.min(flat, this.turn / near)); d = this.turn / c; if (c < flat) dir.set(-sx * c, -Math.sqrt(1 - c * c), -sz * c); }
    for (let e = 0.3; e < d; e += 0.05) { const h = this.inside(at.x - dir.x * e, at.z - dir.z * e, 0.12); if (h && at.y - dir.y * e > h) { d = e; break; } } // nor through a ceiling, or the wall above a door
    this.pos.copy(at).addScaledVector(dir, -d); if (this.pos.y < 0.3) this.pos.y = 0.3; this.want.up.set(0, 1, 0); this.want.position.copy(this.pos); this.want.lookAt(at.x - sx * 1.9 * ahead, at.y - 0.35 * ahead, at.z - sz * 1.9 * ahead); this.q.copy(this.want.quaternion); this.eyeY = sit ? 1.5 : 1.68;
    me.p.headYaw = 0; me.p.headPitch = 0; return 62;
  }
  update(dt: number, me: Body | undefined, table: TableView | undefined, walkTo: (x: number, z: number, ry: number) => void) {
    if (this.glide.x || this.glide.y) { const g = this.glide; if (this.mode === 'close') g.x = g.y = 0; else this.drag(g.x * dt, g.y * dt, innerHeight); const k = Math.exp(-dt * 7.5); g.x *= k; g.y *= k; if (Math.hypot(g.x, g.y) < 14) g.x = g.y = 0; }
    let fov = this.fov; const e = new THREE.Euler(0, 0, 0, 'YXZ'); this.moving = false;
    if (this.drift) { this.dt += dt; const a = this.dt * 0.22; this.pos.set(Math.sin(a) * 0.7, 1.75 + Math.sin(a * 0.7) * 0.12, PLAZA_Z + 5.9 - Math.cos(a * 0.6) * 0.5); this.want.up.set(0, 1, 0); this.want.position.copy(this.pos); this.want.lookAt(0, 2.05, PLAZA_Z); this.q.copy(this.want.quaternion); fov = this.cam.aspect < 1 ? 62 : 56; }
    else if (this.mirror && this.model) {
      // The character stands in the part of the screen that the list leaves free: all of it beside the list, or down to the waist above it.
      const r = this.model.root, o = r.parent!.position, k = this.model.tall; this.spun += (this.spin - this.spun) * Math.min(1, dt * 14); r.rotation.y = this.spun; const wide = this.pad.side > 0, lo = wide ? 0.04 : this.pad.bottom, hi = wide ? 0.04 : 64 / innerHeight, n = (this.nearFace += ((this.faceUp ? 1 : 0) - this.nearFace) * Math.min(1, dt * 5)), tall = (wide ? 1.98 * Math.max(1, k) : 1.0) * (1 - n) + 0.52 * n, mid = (wide ? 0.95 * Math.max(1, k) : 1.42 * k) * (1 - n) + 1.665 * k * n, span = tall / (1 - lo - hi), d = span / 2 / Math.tan((44 * Math.PI) / 360);
      this.pos.set(o.x, mid - ((lo - hi) * span) / 2, o.z + d); this.q.identity(); fov = 44;
    }
    else if (this.mode === 'close' && table && me && this.cine && me.p.line && me.p.line.t < 8.8) {
      // Close to the game the character isn't in the picture, so for the line the camera goes to its side, and then to its face.
      const r = me.p.root, t = me.p.line.t, slot = table.info.game === 'slots', f = t < 5.4 ? 0 : 1, L = (x: number, y: number, z: number) => r.localToWorld(new THREE.Vector3(x, y, z)), from = f ? L(slot ? 0.56 : 0.3, 1.43, slot ? 0.5 : 0.85) : L(slot ? 0.72 : 0.62, 1.4, slot ? 0.12 : 0.62), to = f ? L(0, 1.36, 0.06) : L(0.02, 1.06, 0.3); if (f !== this.shot) { this.shot = f; if (!f) this.blend(); }
      this.pos.copy(from); this.want.up.set(0, 1, 0); this.want.position.copy(from); this.want.lookAt(to); this.q.copy(this.want.quaternion); fov = this.cam.aspect < 1 ? 60 : 50; me.p.headYaw = me.p.headPitch = 0;
    }
    else if (this.facing && me && me.path.length === 0 && Math.hypot(this.stick.x, this.stick.y) < 0.08) {
      this.self -= dt; if (this.self <= 0) this.blend(); const r = me.p.root, sit = me.p.pose === 'sit', slot = table?.info.game === 'slots', L = (x: number, y: number, z: number) => r.localToWorld(new THREE.Vector3(x, y, z)), far = this.cam.aspect < 1 ? 1.25 : 1; if (slot || sit) this.pos.copy(slot ? L(0.75, 1.5, 0.62) : L(0.42 * far, 1.58, 1.35 * far));
      else { // in front of somebody who stands facing a wall there may be no room: then from the side that has it
        let best = -1; for (const a of [0.28, -0.28, 0.75, -0.75, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4, 3.1]) { const w = r.rotation.y + a, l = this.free(r.position.x, r.position.z, Math.sin(w), Math.cos(w), 2.18 * far); if (l <= best + 0.15) continue; best = l; this.pos.set(r.position.x + Math.sin(w) * l, 1.62, r.position.z + Math.cos(w) * l); if (l > 2) break; }
      } this.want.up.set(0, 1, 0); this.want.position.copy(this.pos); this.want.lookAt(L(0, sit ? 1.3 : 1.2, 0.05)); this.q.copy(this.want.quaternion); fov = 54; me.p.headYaw = me.p.headPitch = 0;
    }
    else if (this.mode === 'close' && table && me) { fov = this.close(table, me.pub.seat); this.shot = -1; }
    else if (this.mode === 'float' || !me) {
      const s = this.stick, sp = 7.5 * dt, sx = Math.sin(this.fyaw), cz = Math.cos(this.fyaw), old = this.fly.clone();
      this.fly.x += (sx * s.y - cz * s.x) * sp; this.fly.z += (cz * s.y + sx * s.x) * sp; this.fly.y += s.up * 0.7 * sp; // the stick goes only forward, back and sideways; the arrows go up and down
     
      if (!this.inside(this.fly.x, this.fly.z)) { if (this.inside(this.fly.x, old.z)) this.fly.z = old.z; else if (this.inside(old.x, this.fly.z)) this.fly.x = old.x; else { this.fly.x = old.x; this.fly.z = old.z; } } this.clampFly();
      this.pos.copy(this.fly); this.q.setFromEuler(e.set(this.fpitch, this.fyaw + Math.PI, 0)); fov = 68;
    } else {
      const r = me.p.root, walkingIn = me.path.length > 0;
      if (!me.pub.table && !walkingIn && !this.intro && !walkable(r.position.x, r.position.z, this.places)) { const q = nearWalk(r.position.x, r.position.z, this.places); r.position.x = me.tx = q.x; r.position.z = me.tz = q.z; } // never left standing in a wall
      if (this.intro && (me.pub.table || walkingIn || me.p.lining || me.p.root.position.z < 6.9 || Math.hypot(this.stick.x, this.stick.y) > 0.25)) { this.intro = 0; }
      if (this.intro) {
        const p = r.position, hold = p.z < PLAZA_Z + 3.1 && p.z > PLAZA_Z + 1.6 && this.door() < 0.86; if (this.intro === 1 && p.z < PLAZA_Z + 4.4) { this.intro = 2; this.onIntro('greet'); }
        if (!hold) { p.z -= 2.1 * dt; p.x -= Math.sign(p.x) * Math.min(Math.abs(p.x), dt * 0.22); this.moving = true; if (p.z < 7) this.onIntro('in'); } r.rotation.y = Math.PI; me.try = Math.PI; me.tx = p.x; me.tz = p.z; walkTo(p.x, p.z, Math.PI);
      } else if (!me.pub.table && !walkingIn) {
        const s = me.p.lining ? { x: 0, y: 0 } : this.stick, l = Math.hypot(s.x, s.y);
        if (l > 0.08) {
          const v = 5.4 * dt * Math.min(1, l), a = Math.atan2(s.x, s.y), dx = Math.sin(this.yaw - a) * v, dz = Math.cos(this.yaw - a) * v, x = r.position.x, z = r.position.z;
          if (walkable(x + dx, z + dz, this.places)) { r.position.x += dx; r.position.z += dz; } else if (walkable(x + dx, z, this.places)) r.position.x += dx; else if (walkable(x, z + dz, this.places)) r.position.z += dz;
          me.tx = r.position.x; me.tz = r.position.z; this.moving = true;
          if (this.third) { r.rotation.y += (((this.yaw - a - r.rotation.y + Math.PI * 5) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 11); this.yaw -= s.x * dt * 1.1; } // it faces where it goes, and the camera comes round after it
        }
        if (!me.p.lining) { if (!this.third) r.rotation.y = this.yaw; me.try = r.rotation.y; } walkTo(r.position.x, r.position.z, r.rotation.y);
      } else if (walkingIn) this.yaw += (((r.rotation.y - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 5);
      this.watch = table; if (this.third) fov = this.behind(me, dt); else {
      const eye = me.p.eyePoint(new THREE.Vector3()), sit = me.p.pose === 'sit'; this.eyeY += ((sit ? 1.5 + (me.p.tall - 1) * 0.8 : 1.68 * me.p.tall) - this.eyeY) * Math.min(1, dt * 5); this.bob += dt;
      const f = sit ? 0.12 : 0.09; const at = me.p.floor(this.feet); this.pos.set(at.x + Math.sin(r.rotation.y) * f, this.eyeY + (this.moving || walkingIn ? Math.sin(this.bob * 9) * 0.014 : Math.sin(this.bob * 1.5) * 0.003), at.z + Math.cos(r.rotation.y) * f);
      this.q.setFromEuler(e.set(this.pitch, this.yaw + Math.PI, 0));
      const ln = me.p.line; if (ln && ln.t < 6.9) { // the eyes follow the head down to the line
        const k = Math.min(1, ln.k * 1.0), look = Math.min(1, ln.k * 3.2), at = r.localToWorld(new THREE.Vector3(ln.x * (ln.t > 3 ? 1 : 0), ln.spot.y, ln.spot.z + 0.02)); if (k > 0.01) { this.pos.lerp(eye, k); this.want.up.set(0, 1, 0); this.want.position.copy(this.pos); this.want.lookAt(at); this.q.slerp(this.want.quaternion, look); } if (ln.back) this.q.multiply(this.want.quaternion.setFromAxisAngle(this.want.up.set(1, 0, 0), ln.back * 0.4));
      }
      me.p.headYaw = me.pub.table ? THREE.MathUtils.clamp(((this.yaw - me.try + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -1.2, 1.2) : 0; me.p.headPitch = -this.pitch * 0.6;
      }
    }
    const c = this.cam;
    if (this.cut) { this.cut = false; this.k = 1; c.position.copy(this.pos); c.quaternion.copy(this.q); c.fov = fov; this.lift = this.slide = NaN; }
    else if (this.k < 1) { this.k = Math.min(1, this.k + dt / 0.75); const s = this.k * this.k * (3 - 2 * this.k); c.position.lerpVectors(this.p0, this.pos, s); c.quaternion.slerpQuaternions(this.q0, this.q, s); c.fov = this.f0 + (fov - this.f0) * s; }
    else if (this.mode === 'close') { const s = 1 - Math.exp(-dt * (table?.info.game === 'roulette' ? 2.4 : 7)); c.position.lerp(this.pos, s); c.quaternion.slerp(this.q, s); c.fov += (fov - c.fov) * s; }
    else { c.position.copy(this.pos); c.quaternion.copy(this.q); c.fov = fov; }
    // An upright phone sees too little to the sides with the same lens.
    if (this.mode !== 'close' && !this.mirror && c.aspect < 1) c.fov = Math.min(84, c.fov * 1.12);
    // Buttons cover the bottom of the screen, so the middle of the picture moves up.
    const lift = this.mode === 'close' && this.cine && me?.p.line && me.p.line.t < 8.8 ? this.pad.bottom * 0.5 : this.facing ? this.pad.bottom * 0.4 : this.mode === 'close' || this.drift ? 0 : this.mirror ? 0 : this.third ? Math.min(0.125, this.pad.bottom * 0.42) : this.pad.bottom * 0.42; const side = this.mirror ? this.pad.side : 0; this.lift = Number.isNaN(this.lift) ? lift : this.lift + (lift - this.lift) * Math.min(1, dt * 6); this.slide = Number.isNaN(this.slide) ? side : this.slide + (side - this.slide) * Math.min(1, dt * 6);
    const vw = innerWidth, vh = innerHeight; c.setViewOffset(vw, vh, Math.round(this.slide * vw), Math.round(this.lift * vh), vw, vh);
    if (this.jolt > 0.01) { c.position.y += Math.sin(performance.now() / 17) * 0.011 * this.jolt; c.position.x += Math.sin(performance.now() / 23) * 0.006 * this.jolt; this.jolt *= Math.exp(-dt * 9); }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    me?.p.hideHead(this.mode === 'eyes' && !this.third && !this.mirror && !this.facing && this.k > 0.6);
  }
}
