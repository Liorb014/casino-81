import * as THREE from 'three';
import { glow } from './textures.ts';
/** A cigarette or a cigar in the left hand: lighting it, drawing on it, tipping the ash and putting it out. */
export const ss = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
/** Height of the picture in pixels, for the size of the smoke. */
export const screen = { h: 800 };
const SIZE = [{ r: 0, l: 0, in: 0 }, { r: 0.0042, l: 0.086, in: 0.024 }, { r: 0.0088, l: 0.135, in: 0.046 }];
/** How far along the fingers it is held, and towards the index finger. */
export const HOLD = { f: 0.108, s: [0, 0.0208, 0.0213] }, GRIP = [0, 0.0062, 0.0152], INSET = [0, 0.024, 0.046];
let mats: Record<'paper' | 'filter' | 'leaf' | 'band' | 'ash' | 'glass' | 'gold' | 'pole', THREE.MeshStandardMaterial> | null = null;
const M = () => (mats ??= {
  paper: new THREE.MeshStandardMaterial({ color: '#f6f3ec', roughness: 0.9 }), filter: new THREE.MeshStandardMaterial({ color: '#c98a45', roughness: 0.9 }), leaf: new THREE.MeshStandardMaterial({ color: '#5a3218', roughness: 0.75 }), band: new THREE.MeshStandardMaterial({ color: '#d8a93c', metalness: 0.8, roughness: 0.3 }),
  ash: new THREE.MeshStandardMaterial({ color: '#9b9891', roughness: 1 }), glass: new THREE.MeshStandardMaterial({ color: '#2a3138', metalness: 0.3, roughness: 0.08 }), gold: new THREE.MeshStandardMaterial({ color: '#d9b25f', metalness: 1, roughness: 0.28 }), pole: new THREE.MeshStandardMaterial({ color: '#17110f', roughness: 0.3 }),
});

let cloudMat: THREE.ShaderMaterial | null = null;
const cloud = () => (cloudMat ??= new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { map: { value: glow() }, h: { value: 800 } },
  vertexShader: 'attribute float size; attribute float a; uniform float h; varying float vA; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(h * .9, size * projectionMatrix[1][1] * h * .5 / max(.05, -p.z)); vA = a * smoothstep(.06, .3, -p.z); }',
  fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ float m = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vec3(.80,.80,.83), m * vA); }',
}));
const N = 96;
/** Smoke in the room's own space, so that it stays behind when the character walks on. */
class Cloud {
  pts: THREE.Points; private p = new Float32Array(N * 3); private v = new Float32Array(N * 3); private size = new Float32Array(N); private a = new Float32Array(N); private life = new Float32Array(N).fill(9); private d = new Float32Array(N).fill(1); private s0 = new Float32Array(N); private s1 = new Float32Array(N); private al = new Float32Array(N); private i = 0;
  constructor() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('a', new THREE.BufferAttribute(this.a, 1)); this.pts = new THREE.Points(g, cloud()); this.pts.frustumCulled = false; this.pts.renderOrder = 5; }
  add(o: THREE.Vector3, vx: number, vy: number, vz: number, d: number, s0: number, s1: number, al: number) { const i = this.i++ % N, k = i * 3; this.p[k] = o.x; this.p[k + 1] = o.y; this.p[k + 2] = o.z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz; this.life[i] = 0; this.d[i] = d; this.s0[i] = s0; this.s1[i] = s1; this.al[i] = al; }
  update(dt: number, now: number) {
    (this.pts.material as THREE.ShaderMaterial).uniforms['h']!.value = screen.h; const drag = Math.exp(-dt * 1.5);
    for (let i = 0; i < N; i++) { const l = (this.life[i]! += dt) / this.d[i]!, k = i * 3; if (l >= 1) { this.a[i] = 0; this.size[i] = 0; continue; } this.v[k]! *= drag; this.v[k + 2]! *= drag; this.v[k + 1] = this.v[k + 1]! * drag + dt * 0.16; this.p[k]! += (this.v[k]! + Math.sin(now * 1.7 + i * 0.9) * 0.022) * dt; this.p[k + 1]! += this.v[k + 1]! * dt; this.p[k + 2]! += (this.v[k + 2]! + Math.cos(now * 1.3 + i * 1.3) * 0.022) * dt; this.size[i] = this.s0[i]! + (this.s1[i]! - this.s0[i]!) * Math.sqrt(l); this.a[i] = this.al[i]! * Math.min(1, l * 9) * (1 - l) ** 1.3; }
    for (const n of ['position', 'size', 'a']) this.pts.geometry.attributes[n]!.needsUpdate = true;
  }
  dispose() { this.pts.removeFromParent(); this.pts.geometry.dispose(); }
}
export interface Tray { x: number; y: number; z: number }
const puff = (u: number) => ss(0, 0.6, u) * (1 - ss(1.6, 2.3, u)), draw = (u: number) => ss(0.6, 0.9, u) * (1 - ss(1.5, 1.95, u));
export class SmokeShow {
  /** What is in the hand; +y is the burning end. */
  stick = new THREE.Group(); root = new THREE.Group(); end = -1; private cloud = new Cloud();
  private body: THREE.Mesh; private ash: THREE.Mesh; private ember: THREE.Mesh; private halo: THREE.Sprite; private band: THREE.Mesh | null = null; private tray = new THREE.Group(); private pole: THREE.Mesh; private lighter = new THREE.Group(); private flame: THREE.Sprite; private stub: THREE.Mesh; private owe = 0; private oweX = 0; private tapped = 0;
  constructor(public kind: number, public t: number, public ashAt: number, public puffAt: number, private life: number, private beat: (n: 'light' | 'ash') => void) {
    const m = M(), S = SIZE[kind]!, cyl = (r: number, r2: number, h: number, k: THREE.Material) => new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, 14).translate(0, h / 2, 0), k);
    this.body = cyl(S.r, S.r, 1, kind === 1 ? m.paper : m.leaf); this.ash = cyl(S.r * 0.97, S.r * 0.86, 1, m.ash); this.ember = new THREE.Mesh(new THREE.CylinderGeometry(S.r * 1.03, S.r * 1.03, 0.0035, 14), new THREE.MeshBasicMaterial({ color: '#ff5a1c', toneMapped: false }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: '#ff6a20', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.halo.scale.setScalar(0.05);
    const tip = kind === 1 ? cyl(S.r * 1.02, S.r * 1.02, 0.026, m.filter) : new THREE.Mesh(new THREE.SphereGeometry(S.r, 14, 10), m.leaf); tip.position.y = -S.in; this.stick.add(this.body, this.ash, this.ember, this.halo, tip); this.body.position.y = -S.in; if (kind === 2) { this.band = cyl(S.r * 1.04, S.r * 1.04, 0.014, m.band); this.band.position.y = -S.in + 0.03; this.stick.add(this.band); } this.stick.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    // a glass ashtray; for somebody standing it comes on a pole
    this.tray.add(new THREE.Mesh(new THREE.LatheGeometry([[0, 0.004], [0.038, 0.004], [0.043, 0.02], [0.05, 0.024], [0.056, 0.02], [0.054, 0], [0, 0]].map(([a, b]) => new THREE.Vector2(a!, b!)), 32), m.glass)); for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6).scale(1, 0.5, 1), m.gold); c.position.set(Math.cos(i * 1.571) * 0.05, 0.0245, Math.sin(i * 1.571) * 0.05); this.tray.add(c); } const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.004, 20), m.ash); bed.position.y = 0.005; this.tray.add(bed);
    this.pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 1, 12).translate(0, -0.5, 0), m.pole); const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.02, 28), m.gold); foot.name = 'foot'; this.tray.add(this.pole, foot); this.tray.traverse((o) => (o.castShadow = true));
    this.stub = cyl(S.r, S.r * 0.9, 0.028, kind === 1 ? m.filter : m.leaf); this.stub.rotation.z = 1.2; this.stub.position.set(0.012, 0.012, 0); this.stub.visible = false; this.tray.add(this.stub);
    this.lighter.add(new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.044, 0.012).translate(0, -0.028, 0), m.gold)); this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: '#ffb347', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.flame.scale.set(0.022, 0.05, 1); this.flame.position.y = 0.014; this.lighter.add(this.flame); this.root.add(this.tray, this.lighter);
  }
  /** 0 to 1: how close the hand is to the mouth. */
  get mouth() { if (this.end >= 0) return 0; const t = this.t, u = (t - 9) % 11; return Math.max(ss(0, 0.5, t) * (1 - ss(2.0, 2.7, t)), t > 9 ? puff(u) : 0, puff(t - this.puffAt)) * (1 - this.toTray); }
  /** 0 to 1: how close it is to the ashtray. */
  get toTray() { const a = this.t - this.ashAt, e = this.end; return Math.max(this.ashAt > 0 ? ss(0, 0.45, a) * (1 - ss(1.2, 1.65, a)) : 0, e >= 0 ? ss(0, 0.45, e) * (1 - ss(1.0, 1.4, e)) : 0); }
  /** The small knocks on the edge of the ashtray, or the push that puts it out. */
  get knock() { const a = this.t - this.ashAt, e = this.end; return e >= 0 ? -0.035 * ss(0.5, 0.75, e) : this.ashAt > 0 && a > 0.5 && a < 1.15 ? -0.016 * Math.abs(Math.sin((a - 0.5) * 9.6)) : 0; }
  get lightK() { return this.end >= 0 ? 0 : ss(0.25, 0.75, this.t) * (1 - ss(1.75, 2.2, this.t)); }
  get head() { const t = this.t, u = (t - 9) % 11, x = (q: number) => ss(1.9, 2.2, q) * (1 - ss(2.8, 3.3, q)); return Math.max(x(t - 0.6), t > 9 ? x(u) : 0, x(t - this.puffAt)); }
  get over() { return this.end > 1.4; }
  /** `tray`: where the ashtray stands on the player's table; null for somebody who stands. */
  update(dt: number, now: number, tray: Tray | null, tip: THREE.Vector3, tipRoot: THREE.Vector3, mouth: THREE.Vector3, fwd: THREE.Vector3, room: THREE.Object3D | null, near: boolean) {
    this.t += dt; if (this.end >= 0) this.end += dt; const t = this.t, S = SIZE[this.kind]!, lit = t > 1.35, u = (t - 9) % 11;
    const burn = Math.min(1, t / (this.life / 1000)), L = S.l * (1 - burn * 0.55), since = t - Math.max(1.4, this.ashAt > 0 ? this.ashAt + 0.62 : 0), ashL = lit ? Math.min(this.kind === 2 ? 0.02 : 0.014, Math.max(0, since) * (this.kind === 2 ? 0.0005 : 0.0007)) : 0.0002, y1 = L - S.in;
    this.body.scale.y = L - ashL; this.ash.position.y = y1 - ashL; this.ash.scale.y = Math.max(0.0002, ashL); this.ember.position.y = y1 - ashL; this.ember.visible = lit && this.end < 0.7; const red = Math.max(0.25, draw(t - 0.6), t > 9 ? draw(u) : 0, draw(t - this.puffAt)); (this.ember.material as THREE.MeshBasicMaterial).color.set('#ff5a1c').multiplyScalar(0.5 + red * 1.4); this.halo.position.y = y1; this.halo.visible = this.ember.visible; this.halo.scale.setScalar(0.018 + red * 0.045); (this.halo.material as THREE.SpriteMaterial).opacity = red * 0.8;
    const gone = this.end > 0.95; this.stick.visible = !gone; this.stub.visible = gone;
    const k = tray ? 1 : Math.max(ss(0.02, 0.3, this.toTray), 0.001); this.tray.position.set(tray?.x ?? 0.36, tray?.y ?? 0.86, tray?.z ?? 0.36); this.tray.scale.setScalar(k); this.pole.visible = !tray; this.pole.scale.y = this.tray.position.y; const foot = this.tray.getObjectByName('foot')!; foot.visible = !tray; foot.position.y = -this.tray.position.y + 0.01; this.tray.visible = tray !== null || k > 0.01;
    this.lighter.visible = this.lightK > 0.05; this.lighter.position.copy(tipRoot).add(new THREE.Vector3(-0.004, -0.02, 0.004)); this.flame.visible = t > 0.75 && t < 1.85; this.flame.scale.set(0.02, 0.045 + Math.sin(now * 40) * 0.006, 1);
    if (t > 0.75 && t < 1 && this.tapped < 1) { this.tapped = 1; this.beat('light'); } if (this.ashAt > 0 && t - this.ashAt > 0.55 && t - this.ashAt < 0.9 && this.tapped !== this.ashAt) { this.tapped = this.ashAt; this.beat('ash'); if (near) for (let i = 0; i < 4; i++) this.cloud.add(tip, 0, -0.35, 0, 0.35, 0.006, 0.012, 0.5); }
    if (room && this.cloud.pts.parent !== room) room.add(this.cloud.pts); this.cloud.pts.visible = near; if (!near) return;
    if (lit && this.end < 0.8) { this.owe += dt * (this.mouth > 0.7 ? 3 : 9); while (this.owe > 1) { this.owe--; this.cloud.add(tip, 0, 0.17, 0, 1.9 + Math.random() * 0.8, 0.014, this.kind === 2 ? 0.13 : 0.09, this.kind === 2 ? 0.3 : 0.24); } }
    const ex = (q: number) => q > 1.95 && q < 3.0; if (ex(t - 0.6) || (t > 9 && ex(u)) || ex(t - this.puffAt)) { this.oweX += dt * 38; while (this.oweX > 1) { this.oweX--; const j = () => (Math.random() - 0.5) * 0.16, v = 0.75 + Math.random() * 0.35; this.cloud.add(mouth, fwd.x * v + j(), fwd.y * v - 0.05 + j() * 0.5, fwd.z * v + j(), 1.7 + Math.random() * 0.9, 0.022, 0.24 + Math.random() * 0.1, this.kind === 2 ? 0.26 : 0.19); } }
    this.cloud.update(dt, now);
  }
  dispose() { this.stick.removeFromParent(); this.root.removeFromParent(); this.cloud.dispose(); for (const r of [this.stick, this.root]) r.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); (this.ember.material as THREE.Material).dispose(); this.halo.material.dispose(); this.flame.material.dispose(); }
}
