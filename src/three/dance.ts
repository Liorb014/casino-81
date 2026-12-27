import * as THREE from 'three';
import type { Emote } from '../../shared/emotes.ts';
/** The dances and their beats in a minute. */
export const DANCES: Partial<Record<Emote, number>> = { disco: 118, dance: 112, mizrahi: 100, trance: 136, jump: 126, twist: 120, robot: 104, salsa: 98 };
/** Where the body is at one moment of a dance. Hands: place, elbow, fingers, palm, in the chest's space. Feet: how far from where they stand. First left, then right. */
export interface Step { x: number; y: number; z: number; twist: number; spin: number; roll: number; lean: number; chest: number; pitch: number; yaw: number; hands: [number[], number[]]; feet: [number[], number[]]; /** The side whose hand points with one finger: 1 left, -1 right. */ point?: number }
const { sin, cos, PI, abs, max, floor } = Math, ss = (a: number, b: number, v: number) => { const k = Math.min(1, max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i]! - v) * k);
const hip = (x: number) => [x * 0.29, -0.25, 0.04, x, 0, -0.7, -x * 0.55, -0.6, 0.55, -x, 0, 0];
const ROBOT = { up: (x: number) => [x * 0.44, 0.33, 0.06, x, -0.6, -0.2, 0, 1, 0.05, 0, 0, 1], down: (x: number) => [x * 0.44, -0.2, 0.06, x, 0.7, -0.3, 0, -1, 0.05, 0, 0, -1], ahead: (x: number) => [x * 0.2, 0.0, 0.42, x, -0.8, -0.3, 0, 0, 1, -x, 0, 0], low: (x: number) => [x * 0.25, -0.2, 0.3, x * 0.3, -0.4, -1, 0, 0.05, 1, -x, 0, 0] };
const SEQ: [keyof typeof ROBOT, keyof typeof ROBOT, number, number][] = [['up', 'down', 0.35, -0.6], ['down', 'up', -0.35, 0.6], ['up', 'up', 0, 0], ['ahead', 'ahead', 0, 0.5], ['low', 'ahead', 0.3, -0.5], ['ahead', 'low', -0.3, 0], ['down', 'down', 0, 0.6], ['up', 'low', 0.5, -0.3]];
export function step(em: Emote, t: number): Step {
  const b = (t * DANCES[em]!) / 60, S = sin(PI * b), C = cos(PI * b), dn = (cos(2 * PI * b) + 1) / 2; // S and C sway once in two beats; dn is 1 on each beat
  const o: Step = { x: 0, y: -0.03 - 0.03 * dn, z: 0, twist: 0, spin: 0, roll: 0, lean: 0.03, chest: 0, pitch: dn * 0.08, yaw: 0, hands: [[], []], feet: [[0.05, 0, 0], [-0.05, 0, 0]] };
  const both = (f: (x: number, i: number) => number[]) => { o.hands = [f(1, 0), f(-1, 1)]; }, step2 = (h: number) => { o.feet[0][1] = h * max(0, -S); o.feet[1][1] = h * max(0, S); };
  if (em === 'disco') { // one hand on the hip, the other points up to the ball and down across the body
    const side = floor(b / 8) % 2 ? 1 : -1, u = ss(0.12, 0.88, 0.5 - 0.5 * C), arc = sin(PI * u), up = [side * 0.4, 0.52, 0.1, side, -0.4, -0.3, side * 0.55, 1, 0.1, 0, 0, 1], low = [-side * 0.27, -0.2, 0.27, side, -0.2, -0.5, -side * 0.55, -1, 0.3, side * 0.3, 0, -1];
    both((x) => { if (x !== side) return hip(x); const h = mix(low, up, u); h[2]! += arc * 0.16; h[0]! += side * arc * 0.1; return h; });
    o.point = side; o.x = side * 0.085 * (1 - 2 * u); o.roll = side * 0.14 * (2 * u - 1); o.twist = side * 0.22 * (1 - u * 2); o.chest = -side * 0.2 * (1 - 2 * u); o.yaw = side * (0.45 * u - 0.2 * (1 - u)); o.pitch = 0.22 - 0.55 * u; o.y -= 0.03 * (1 - u); const w = side > 0 ? 1 : 0; o.feet[0][0] = 0.1; o.feet[1][0] = -0.1; o.feet[w]![1] = 0.05 * u; o.feet[w]![2] = 0.05 * u;
  } else if (em === 'robot') {
    const k = floor(b), f = ss(0, 0.24, b - k), A = SEQ[(k + SEQ.length - 1) % SEQ.length]!, B = SEQ[k % SEQ.length]!, j = 0.012 * Math.exp(-(b - k) * 7) * sin((b - k) * 60);
    both((x, i) => { const h = mix(ROBOT[A[i as 0 | 1]](x), ROBOT[B[i as 0 | 1]](x), f); h[1]! += j; return h; }); o.spin = A[2] + (B[2] - A[2]) * f; o.yaw = A[3] + (B[3] - A[3]) * f; o.pitch = 0; o.y = -0.05 - 0.03 * (k % 2 ? f : 1 - f); o.lean = 0.02 + j; o.roll = (k % 2 ? 1 : -1) * 0.05 * (2 * f - 1);
  } else if (em === 'mizrahi') { // hands up with turning wrists, hips in a circle, and a shake of the shoulders
    const shake = floor(b / 4) % 2 ? sin(4 * PI * b) * 0.15 : 0;
    both((x) => { const a = PI * b * 1.5 + (x > 0 ? 0 : PI); return [x * (0.27 + 0.05 * sin(PI * b)), 0.4 + 0.06 * sin(PI * b + x), 0.14, x, -0.5, -0.2, 0.55 * sin(a), 1, 0.45 * cos(a), -x * cos(a), 0, 0.6 + 0.4 * sin(a)]; });
    o.x = 0.085 * S; o.z = 0.04 * C; o.roll = -0.15 * S; o.chest = shake; o.spin = 0.55 * sin((PI * b) / 4); o.yaw = 0.2 * S; o.pitch = -0.06; o.y -= 0.03; step2(0.05);
  } else if (em === 'jump') {
    const h = abs(S); both((x) => [x * (0.27 + 0.03 * h), 0.34 + 0.14 * h, 0.13, x, -0.4, -0.1, x * 0.1, 1, 0.1, 0, 0, 1]); o.y = -0.1 + 0.26 * h; for (const f of o.feet) { f[1] = max(0, 0.2 * h - 0.02); f[2] = -0.06 * h; } o.pitch = -0.2 + 0.16 * (1 - h); o.yaw = 0.15 * sin((PI * b) / 2); o.lean = 0.06;
  } else if (em === 'twist') {
    const low = (1 - cos((PI * b) / 4)) / 2; o.twist = 0.6 * S; o.chest = -0.95 * S; o.y = -0.08 - 0.17 * low; o.lean = 0.12 + 0.12 * low; o.pitch = -0.08; both((x) => [x * 0.2 - 0.12 * S, -0.04 + 0.04 * x * S, 0.27, x, -0.3, -0.5, -0.4 * S, 0.25, 1, -x, 0, 0]); o.feet[0][0] = 0.07; o.feet[1][0] = -0.07; o.feet[S > 0 ? 0 : 1]![1] = 0.03 * abs(S);
  } else if (em === 'trance') { // running on the spot, with the hands going round each other
    both((x) => { const a = 2 * PI * b * 0.75 + (x > 0 ? 0 : PI); return [x * 0.13, 0.1 + 0.15 * sin(a), 0.32 + 0.1 * cos(a), x, -0.5, -0.2, -x * 0.55, 0.45 + 0.4 * cos(a), 0.7, -x * 0.5, -0.6, -0.4]; });
    [1, -1].forEach((x, i) => { const u = max(0, x * S); o.feet[i]![1] = 0.24 * u; o.feet[i]![2] = 0.16 * u - 0.12 * (1 - u) * (x * C > 0 ? 1 : 0.3); }); o.y = -0.05 - 0.04 * dn; o.lean = 0.13; o.pitch = 0.1 * dn - 0.1; o.roll = 0.05 * S; o.chest = 0.14 * S;
  } else if (em === 'salsa') { // forward and back, and once a full turn with a hand over the head
    const T = b % 8, turn = ss(5, 7.2, T), up = ss(4.6, 5.2, T) * (1 - ss(6.9, 7.5, T)); o.spin = turn * 2 * PI; o.x = 0.075 * S; o.roll = -0.12 * S; o.twist = 0.28 * S; o.chest = -0.3 * S; o.z = 0.05 * sin((PI * b) / 2);
    both((x) => { const h = [x * 0.24, -0.03 + 0.05 * x * S, 0.26 + 0.05 * x * S, x, -0.6, -0.4, -x * 0.35, 0.3, 1, -x * 0.6, -0.7, 0]; return x < 0 ? mix(h, [-0.1, 0.52, 0.08, -1, -0.2, 0, 0.5, 1, 0, 0, 0, 1], up) : mix(h, [0.1, -0.12, 0.2, 1, -0.4, -0.3, -1, 0.1, 0.2, 0, 0, -1], up); });
    if (up < 0.5) { o.feet[0][2] = 0.17 * max(0, sin((PI * b) / 2)); o.feet[1][2] = -0.17 * max(0, -sin((PI * b) / 2)); } step2(0.05); o.yaw = 0.2 * sin((PI * b) / 2); o.pitch = -0.05;
  } else { // the easy one: a step to each side and a clap of the arms
    const w = sin((PI * b) / 2); both((x) => [x * (0.27 + 0.03 * S), 0.12 + 0.17 * x * S, 0.2, x, -0.6, -0.2, -x * 0.2, 1, 0.25, -x * 0.4, 0, 1]); o.x = 0.13 * w; o.roll = 0.12 * S; o.yaw = 0.3 * w; o.feet[0][0] = 0.05 + 0.13 * w; o.feet[1][0] = -0.05 + 0.13 * w; step2(0.06);
  }
  return o;
}

let tiles: THREE.Texture | null = null;
/** A mirror ball over somebody who dances disco, with beams of colour that turn around them. */
export class DiscoBall {
  root = new THREE.Group(); t = 0; private ball: THREE.Mesh; private beams = new THREE.Group(); private spots: THREE.Mesh[] = [];
  constructor(public id: number, private secs: number, parent: THREE.Object3D) {
    if (!tiles) { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d', { willReadFrequently: true })!; for (let i = 0; i < 32; i++) for (let j = 0; j < 16; j++) { const v = 90 + (((i * 7349 + j * 9151 + i * j * 331) % 997) / 997) * 165; x.fillStyle = `rgb(${v},${v},${Math.min(255, v + 18)})`; x.fillRect(i * 8 + 0.7, j * 8 + 0.7, 6.8, 6.8); } tiles = new THREE.CanvasTexture(c); tiles.colorSpace = THREE.SRGBColorSpace; }
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 18), new THREE.MeshBasicMaterial({ map: tiles, toneMapped: false })); const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.6, 6).translate(0, 0.95, 0), new THREE.MeshBasicMaterial({ color: '#b9bccb' }));
    const cone = new THREE.ConeGeometry(0.2, 2.3, 20, 1, true).translate(0, -1.15, 0), disc = new THREE.CircleGeometry(0.2, 24).rotateX(-PI / 2), P = cone.attributes['position']!, col = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) col.fill(max(0, 1 + P.getY(i) / 2.3) ** 1.4, i * 3, i * 3 + 3); cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ['#ff3d7f', '#3dd2ff', '#ffd23d', '#7dff5c', '#b45cff', '#ff8a3d'].forEach((c, i) => { const m = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: c, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.rotation.set(0, (i * PI) / 3, 0.42 + (i % 2) * 0.22, 'YXZ'); this.beams.add(m); for (let k = 0; k < 2; k++) { const s = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); s.renderOrder = 2; this.spots.push(s); this.root.add(s); } });
    this.root.add(this.ball, rope, this.beams); parent.add(this.root);
  }
  /** `at` is the dancer's place on the floor. False once it is over. */
  update(dt: number, at: THREE.Vector3): boolean {
    this.t += dt; const on = ss(0, 0.7, this.t) * (1 - ss(this.secs - 0.5, this.secs, this.t)), y = 2.42 + (1 - on) * 1.5; this.root.position.set(at.x, 0, at.z); this.ball.position.y = this.beams.position.y = y; (this.root.children.at(-2) as THREE.Mesh).position.y = y; this.ball.rotation.y = this.t * 0.9; this.beams.rotation.y = this.t * 0.8;
    const beat = 0.75 + 0.25 * cos(this.t * (118 / 60) * 2 * PI); this.beams.children.forEach((m) => (((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.2 * on * beat));
    this.spots.forEach((s, i) => { const a = this.t * (i % 2 ? 0.9 : -0.7) + i * 1.7, r = 0.5 + ((i * 37) % 11) * 0.12; s.position.set(cos(a) * r, 0.02, sin(a) * r); (s.material as THREE.MeshBasicMaterial).opacity = 0.42 * on * beat; }); return this.t < this.secs;
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => { if (o instanceof THREE.Mesh) { (o.material as THREE.Material).dispose(); } }); this.ball.geometry.dispose(); }
}
