import * as THREE from 'three';
import { COLORS, HAIR_COLORS, SKINS, type Look } from '../../shared/look.ts';

interface Lod { v: number; t: number; pos: number; nor: number; reg: number; bi: number; bw: number; idx: number }
interface Meta { bones: string[]; parent: number[]; rest: Record<'m' | 'f', [number, number, number][]>; scale: number; parts: Record<string, [Lod, Lod]> }
let meta: Meta, data: ArrayBuffer, base = 0;

export async function loadPeople(url = '/people.bin') {
  const r = await fetch(url);
  if (!r.ok) throw new Error('people ' + r.status);
  data = await r.arrayBuffer();
  const n = new DataView(data).getUint32(0, true);
  meta = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n)));
  base = 4 + n;
}

const cache = new Map<string, THREE.BufferGeometry>();
function geometry(look: Look, lod: 0 | 1): THREE.BufferGeometry {
  const s = look.body ? 'f' : 'm';
  // A hat sits on short hair, whatever the style, so that nothing sticks out of it.
  const hair = look.extra === 3 && look.hair && look.hair < 4 ? 1 : look.extra === 3 && look.hair === 5 ? 0 : look.hair;
  const names = [`${s}_head`, `${s}_hands`, `${s}_out${look.outfit}`, ...(hair ? [`${s}_hair${hair}`] : []), ...(look.extra ? [`x${look.extra}`] : [])];
  const key = names.join() + lod;
  const old = cache.get(key);
  if (old) return old;
  const L = names.map((n) => meta.parts[n]![lod]);
  const nv = L.reduce((a, l) => a + l.v, 0), nt = L.reduce((a, l) => a + l.t, 0);
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), reg = new Float32Array(nv), bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(nt * 3) : new Uint16Array(nt * 3);
  let v = 0, t = 0;
  for (const l of L) {
    const p = new Int16Array(data, base + l.pos, l.v * 3), n = new Int8Array(data, base + l.nor, l.v * 3), r = new Uint8Array(data, base + l.reg, l.v), ix = new Uint16Array(data, base + l.idx, l.t * 3);
    for (let i = 0; i < l.v * 3; i++) pos[v * 3 + i] = p[i]! * meta.scale;
    for (let i = 0; i < l.v; i++) { nor[(v + i) * 4] = n[i * 3]!; nor[(v + i) * 4 + 1] = n[i * 3 + 1]!; nor[(v + i) * 4 + 2] = n[i * 3 + 2]!; reg[v + i] = r[i]!; }
    bi.set(new Uint8Array(data, base + l.bi, l.v * 4), v * 4);
    bw.set(new Uint8Array(data, base + l.bw, l.v * 4), v * 4);
    for (let i = 0; i < l.t * 3; i++) idx[t + i] = ix[i]! + v;
    v += l.v; t += l.t * 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('reg', new THREE.BufferAttribute(reg, 1));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(bi, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(bw, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
  cache.set(key, g);
  return g;
}

//               skin hair white iris lip main shirt tie trous shoe brow metal lens hat lapel pupil
const ROUGH = [0.56, 0.5, 0.12, 0.15, 0.4, 0.72, 0.8, 0.45, 0.8, 0.3, 0.7, 0.25, 0.08, 0.85, 0.62, 0.08, 0.5];
const col = (h: string) => new THREE.Color(h);
export type Uniform = 'player' | 'dealer';
function palette(look: Look, kind: Uniform): THREE.Color[] {
  const skin = col(SKINS[look.skin]!), hair = col(HAIR_COLORS[look.hairColor]!), main = col(kind === 'dealer' ? '#15161c' : COLORS[look.color]!);
  const light = main.r * 0.3 + main.g * 0.6 + main.b * 0.1 > 0.45;
  const lip = skin.clone().lerp(col(look.body ? '#a3283c' : '#96483f'), look.body ? 0.62 : 0.34);
  const accents = ['#8f1d2c', '#1e3f78', '#c58b1b', '#5a2a78', '#0f4c3a', '#23252e'];
  const suit = look.outfit === 0;
  return [
    skin, hair, col('#f3efe9'), col(look.skin > 3 ? '#3a2114' : ['#4a6d8c', '#5a3d22', '#4d6b3c'][(look.hairColor + look.color) % 3]!), lip,
    main, kind === 'dealer' ? col('#f5f3ee') : look.outfit === 2 ? main : col(look.color % 3 === 1 ? '#dfe8f3' : '#f5f3ee'),
    col(kind === 'dealer' ? '#a5182a' : accents[(look.color + look.skin) % accents.length]!),
    suit ? main : light ? col('#2b3140') : col(look.color % 2 ? '#23262f' : '#3a3f4b'), col(look.color % 3 ? '#17120f' : '#3b2114'),
    hair.clone().lerp(col('#1a120d'), 0.35), look.extra === 2 ? col('#1c1c1f') : col('#8d6b2c'), col('#0b0d12'), main.clone().multiplyScalar(0.55), main.clone().multiplyScalar(light ? 0.8 : 0.62), col('#050505'), skin.clone().lerp(col('#4a1512'), 0.75),
  ];
}

const REST_L = new THREE.Vector3(Math.sin(0.66323), -Math.cos(0.66323), 0), REST_R = new THREE.Vector3(-REST_L.x, REST_L.y, 0);
const PALM_L = new THREE.Vector3(-Math.cos(0.66323), -Math.sin(0.66323), 0), PALM_R = new THREE.Vector3(-PALM_L.x, PALM_L.y, 0);
const DOWN = new THREE.Vector3(0, -1, 0), FWD = new THREE.Vector3(0, 0, 1);
const [B_HIPS, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_ARM_L, B_FORE_L, B_HAND_L, B_ARM_R, B_FORE_R, B_HAND_R, B_TH_L, B_SH_L, B_FT_L, B_TH_R, B_SH_R, B_FT_R] = Array.from({ length: 17 }, (_, i) => i) as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler();

export type Pose = 'stand' | 'walk' | 'sit' | 'dealer';
/** One character: a skinned mesh, a cheap version of it for far away, and its movements. */
export class Person {
  root = new THREE.Group();
  look: Look;
  pose: Pose = 'stand';
  /** Seat height, table height and how far the table's edge is, for resting the hands. */
  sit = { seat: 0.66, table: 0.93, reach: 0.46 };
  speed = 0;
  headYaw = 0; headPitch = 0;
  private bones: THREE.Bone[] = [];
  private hi!: THREE.SkinnedMesh; private lo!: THREE.SkinnedMesh;
  private mat: THREE.MeshStandardMaterial;
  private u = { pal: { value: [] as THREE.Color[] }, noHead: { value: 0 } };
  private t = Math.random() * 10;
  private phase = 0;
  private blend = 0; // 0 standing, 1 sitting
  private yaw = 0; private pitch = 0;
  private blink = 2 + Math.random() * 4;
  private shut = false;
  private reachT = 0; private reachD = 0; private reachP = new THREE.Vector3();
  private cheerT = 0;
  constructor(look: Look, private kind: Uniform = 'player') {
    this.look = look;
    this.mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0 });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms['uPal'] = this.u.pal; s.uniforms['uNoHead'] = this.u.noHead;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float reg; uniform vec3 uPal[17]; uniform float uNoHead; varying vec3 vPal; varying float vRo; varying float vSkin;\nconst float RO[17] = float[17](${ROUGH.map((r) => r.toFixed(2)).join()});`)
        .replace('#include <project_vertex>', `float hd = step(127.5, reg); int ri = int(reg - hd * 128. + .5); vPal = uPal[ri]; vRo = RO[ri]; vSkin = ri == 0 ? 1. : 0.;\n if (hd * uNoHead > .5) transformed = vec3(0., -9., 0.);\n#include <project_vertex>`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPal; varying float vRo; varying float vSkin;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vPal;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRo;')
        // Light passes a little through skin, and cloth is brighter at a grazing angle.
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n float rim = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.);\n totalEmissiveRadiance += vPal * mix(vec3(.10), vec3(.16, .055, .035) + .10, vSkin) * (.25 + rim * 1.4);`);
    };
    this.mat.customProgramCacheKey = () => 'person';
    this.build();
  }
  private build() {
    const rest = meta.rest[this.look.body ? 'f' : 'm'];
    this.root.clear();
    this.bones = rest.map((_, i) => { const b = new THREE.Bone(); b.name = meta.bones[i]!; return b; });
    rest.forEach((p, i) => {
      const pi = meta.parent[i]!;
      const o = pi >= 0 ? rest[pi]! : [0, 0, 0];
      this.bones[i]!.position.set(p[0] - o[0]!, p[1] - o[1]!, p[2] - o[2]!);
      if (pi >= 0) this.bones[pi]!.add(this.bones[i]!);
    });
    this.root.add(this.bones[0]!);
    this.bones[0]!.updateMatrixWorld(true);
    const inv = rest.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    const sk = new THREE.Skeleton(this.bones, inv);
    this.u.pal.value = palette(this.look, this.kind);
    const make = (l: 0 | 1) => { const m = new THREE.SkinnedMesh(geometry(this.look, l), this.mat); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = true; this.root.add(m); return m; };
    this.hi = make(0); this.lo = make(1); this.lo.visible = false;
    this.hi.receiveShadow = true;
  }
  setLook(l: Look) { this.look = l; const no = this.u.noHead.value; this.build(); this.u.noHead.value = no; }
  setLod(far: boolean) { this.hi.visible = !far; this.lo.visible = far; }
  /** In first person the camera is inside the head, so the head isn't drawn. */
  hideHead(on: boolean) { this.u.noHead.value = on ? 1 : 0; }
  /** The right hand goes to a point in the world and comes back. */
  reach(p: THREE.Vector3, seconds = 0.9) { this.reachP.copy(p); this.reachD = this.reachT = seconds; }
  cheer() { this.cheerT = 1.8; }
  eyePoint(out: THREE.Vector3) { return out.set(0, 0.108, 0.10).applyMatrix4(this.bones[B_HEAD]!.matrixWorld); }
  headTop(out: THREE.Vector3) { return out.set(0, 0.34, 0).applyMatrix4(this.bones[B_HEAD]!.matrixWorld); }
  dispose() { this.mat.dispose(); this.hi.skeleton.dispose(); }

  private limb(a: number, b: number, rest: THREE.Vector3, d1: THREE.Vector3, d2: THREE.Vector3, restB = rest) {
    const A = this.bones[a]!, B = this.bones[b]!;
    A.quaternion.setFromUnitVectors(rest, d1);
    B.quaternion.setFromUnitVectors(restB, d2).premultiply(q1.copy(A.quaternion).invert());
  }
  /** Bends an arm so that the wrist is at `target` (in the chest's space), with the elbow towards `pole`. */
  private arm(left: boolean, target: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3) {
    const [a, b, h] = left ? [B_ARM_L, B_FORE_L, B_HAND_L] : [B_ARM_R, B_FORE_R, B_HAND_R];
    const S = this.bones[a]!.position, l1 = this.bones[b]!.position.length(), l2 = this.bones[h]!.position.length();
    const d = v1.copy(target).sub(S), len = Math.min(d.length(), (l1 + l2) * 0.985);
    d.normalize();
    const c = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), s = Math.sqrt(Math.max(0, 1 - c * c));
    const p = v2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const d1 = v3.copy(d).multiplyScalar(c).addScaledVector(p, s).normalize();
    const d2 = v4.copy(d).multiplyScalar(len).addScaledVector(d1, -l1).normalize();
    this.limb(a, b, left ? REST_L : REST_R, d1, d2);
    // Hand: from its resting frame to the wanted one, then taken into the forearm's space.
    const f = v5.copy(fingers).normalize(), n = v2.copy(palm).addScaledVector(f, -palm.dot(f)).normalize(), x = v3.crossVectors(f, n);
    m1.makeBasis(f, n, x);
    const rf = left ? REST_L : REST_R, rn = left ? PALM_L : PALM_R; m2.makeBasis(rf, rn, v1.crossVectors(rf, rn)).transpose();
    q2.setFromRotationMatrix(m1.multiply(m2));
    q3.copy(this.bones[a]!.quaternion).multiply(this.bones[b]!.quaternion).invert();
    this.bones[h]!.quaternion.copy(q3.multiply(q2));
  }

  update(dt: number) {
    this.t += dt;
    const B = this.bones, t = this.t, sitting = this.pose === 'sit' ? 1 : 0;
    this.blend += Math.sign(sitting - this.blend) * Math.min(Math.abs(sitting - this.blend), dt * 2.2);
    const s = this.blend * this.blend * (3 - 2 * this.blend), w = this.pose === 'walk' ? Math.min(1, this.speed / 1.2) : 0;
    this.phase += dt * (this.pose === 'walk' ? 2.2 + this.speed * 2.6 : 0);
    const ph = this.phase, br = Math.sin(t * 1.5) * 0.006;
    const T = new THREE.Vector3(), P = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3();

    B[B_HIPS]!.position.set(Math.sin(ph) * 0.014 * w + (w || s ? 0 : Math.sin(t * 0.5) * 0.012), 0.95 - s * (0.95 - this.sit.seat - 0.105) - 0.012 * w + Math.abs(Math.sin(ph)) * 0.022 * w, 0);
    B[B_HIPS]!.quaternion.setFromEuler(e1.set(0, Math.sin(ph) * 0.09 * w, 0));
    const lean = s * 0.10 + w * 0.045 + (this.pose === 'dealer' ? 0.05 : 0) + this.reachLean();
    B[B_SPINE]!.quaternion.setFromEuler(e1.set(lean * 0.6 + br, -Math.sin(ph) * 0.05 * w, Math.sin(t * 0.5) * 0.008));
    B[B_CHEST]!.quaternion.setFromEuler(e1.set(lean * 0.4 + br, -Math.sin(ph) * 0.1 * w, 0));
    this.yaw += (THREE.MathUtils.clamp(this.headYaw + (w ? 0 : Math.sin(t * 0.37) * 0.10 * Math.sin(t * 0.11)), -1.25, 1.25) - this.yaw) * Math.min(1, dt * 7);
    this.pitch += (this.headPitch + s * 0.18 + (this.pose === 'dealer' ? 0.22 : 0) - lean * 0.8 - this.pitch) * Math.min(1, dt * 7);
    B[B_NECK]!.quaternion.setFromEuler(e1.set(this.pitch * 0.45, this.yaw * 0.4, 0));
    B[B_HEAD]!.quaternion.setFromEuler(e1.set(this.pitch * 0.55 + Math.sin(t * 0.7) * 0.012, this.yaw * 0.6, Math.sin(t * 0.43) * 0.014));

    // Legs
    for (const L of [true, false]) {
      const x = L ? 1 : -1, sw = Math.sin(ph + (L ? 0 : Math.PI)), up = Math.max(0, Math.cos(ph + (L ? 0 : Math.PI)));
      const a = sw * 0.46 * w, k = up * 0.85 * w + 0.05 * w;
      d1.set(x * 0.02, -Math.cos(a), Math.sin(a)); d2.set(0, -Math.cos(a - k), Math.sin(a - k));
      T.set(x * 0.13, -0.05, 1).normalize(); d1.lerp(T, s).normalize();
      T.set(x * 0.02, -1, L ? 0.12 : -0.02).normalize(); d2.lerp(T, s).normalize();
      const [th, sh, ft] = L ? [B_TH_L, B_SH_L, B_FT_L] : [B_TH_R, B_SH_R, B_FT_R];
      this.limb(th, sh, DOWN, d1, d2);
      B[ft]!.quaternion.setFromUnitVectors(FWD, T.set(x * 0.12, sw * 0.12 * w - s * 0.16, 1).normalize()).premultiply(q1.copy(B[th]!.quaternion).multiply(B[sh]!.quaternion).invert());
    }
    // Arms, in the chest's space (its origin is at 1.28 m when standing)
    const wide = this.look.body ? 0.155 : 0.185, chestY = 1.28 + (B[B_HIPS]!.position.y - 0.95);
    const cheer = this.cheerT > 0 ? Math.min(1, this.cheerT * 3, (1.8 - this.cheerT) * 5) : 0;
    if (this.cheerT > 0) this.cheerT -= dt;
    for (const L of [true, false]) {
      const x = L ? 1 : -1, sw = -Math.sin(ph + (L ? 0 : Math.PI));
      T.set(x * (wide + 0.065), -0.36 + Math.abs(sw) * 0.04 * w, 0.03 + sw * 0.2 * w); P.set(x * 0.35, 0, -1);
      F.set(x * 0.06, -1, 0.12 + sw * 0.35 * w); N.set(-x, -0.1, 0.1);
      if (s > 0) {
        T.lerp(v1.set(x * (0.15 + (L ? 0.02 : 0)), this.sit.table + 0.035 - chestY + Math.sin(t * 0.9 + x) * 0.003, this.sit.reach - 0.12 - lean * 0.1), s);
        P.lerp(v1.set(x * 0.9, -0.7, -0.4), s); F.lerp(v1.set(-x * 0.42, -0.05, 1), s); N.lerp(v1.set(0, -1, 0), s);
      } else if (this.pose === 'dealer') {
        T.set(x * 0.2, 0.93 + 0.035 - chestY, 0.32); P.set(x * 1, -0.6, -0.5); F.set(-x * 0.35, -0.1, 1); N.set(0, -1, 0);
      }
      if (cheer) { T.lerp(v1.set(x * 0.3, 0.42 + Math.sin(t * 14 + x) * 0.03, 0.16), cheer); P.lerp(v1.set(x, -0.3, 0), cheer); F.lerp(v1.set(0, 1, 0.1), cheer); N.lerp(v1.set(0, 0, 1), cheer); }
      if (!L && this.reachT > 0) {
        this.reachT -= dt;
        const k = Math.sin(Math.min(1, Math.max(0, 1 - this.reachT / this.reachD)) * Math.PI), kk = k * k * (3 - 2 * k);
        v1.copy(this.reachP); B[B_CHEST]!.updateWorldMatrix(true, false); B[B_CHEST]!.worldToLocal(v1); v1.y += 0.05; v1.z -= 0.13;
        T.lerp(v1, kk); F.lerp(v1.set(0.05, -0.25, 1), kk); N.lerp(v1.set(0, -1, 0), kk);
      }
      this.arm(L, T, P, F, N);
    }
    // Blinking: for a moment the eyeballs take the colour of the lids.
    this.blink -= dt;
    const shut = this.blink < 0.11;
    if (this.blink < 0) this.blink = 1.8 + Math.random() * 4;
    if (shut !== this.shut) {
      this.shut = shut;
      const p = palette(this.look, this.kind);
      if (shut) p[2] = p[3] = p[15] = p[0]!;
      this.u.pal.value = p;
    }
  }
  private reachLean() { return this.reachT > 0 ? Math.sin((1 - this.reachT / this.reachD) * Math.PI) * 0.16 : 0; }
}
