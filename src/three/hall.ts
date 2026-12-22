import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GAMES, PLAZA, WINGS, WING_HALF, tablePose, wingLength, type Game } from '../../shared/layout.ts';
import { GAME_COLOR, GAME_NAME, carpet, ceiling, glow, neon, plazaFloor, wall } from './textures.ts';

export const WING_H = 4.6, PLAZA_H = 7.6;
const FLOOR: Record<Game, [string, string, string]> = { blackjack: ['#10261c', '#1f5a3d', '#8d7434'], roulette: ['#2c0a12', '#7a1b2c', '#97753a'], wheel: ['#1e0f33', '#57308a', '#94743c'], crash: ['#07182a', '#17507c', '#7e7a4a'] };
const WALL: Record<Game, string> = { blackjack: '#1d4a35', roulette: '#6a1526', wheel: '#43206b', crash: '#123c63' };

/** The building: a plaza under a high ceiling and four wings. Wings are rebuilt when they get longer. */
export class Hall {
  root = new THREE.Group();
  private wings = new Map<Game, { g: THREE.Group; len: number }>();
  private gold = new THREE.MeshStandardMaterial({ color: '#d9b25f', metalness: 1, roughness: 0.3 });
  private marble = new THREE.MeshStandardMaterial({ color: '#efe6d8', roughness: 0.25 });
  private bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdf9e').multiplyScalar(2.2) });
  private glowT = glow();
  private pool = (c: string, o: number) => new THREE.MeshBasicMaterial({ map: this.glowT, color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });
  private ceil = ceiling();
  private mats = new Map<Game, { floor: THREE.Texture; wall: THREE.Texture; sign: THREE.Material; pool: THREE.Material; strip: THREE.Material; halo: THREE.Material }>();
  private dice: THREE.Group;
  private rings: THREE.Object3D[] = [];
  constructor() {
    for (const g of GAMES) this.mats.set(g, {
      floor: carpet(...FLOOR[g]), wall: wall(WALL[g]),
      sign: new THREE.MeshBasicMaterial({ map: neon(GAME_NAME[g], GAME_COLOR[g]), transparent: true, depthWrite: false, toneMapped: false }),
      pool: this.pool('#ffcf8a', 0.2), strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(GAME_COLOR[g]).multiplyScalar(1.4) }), halo: this.pool(GAME_COLOR[g], 0.3),
    });
    this.dice = this.plaza();
  }
  private plane(w: number, h: number, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, rx: number, ry: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.rotation.set(rx, ry, 0, 'YXZ'); m.position.set(x, y, z); parent.add(m); return m;
  }
  private tiled(t: THREE.Texture, w: number, h: number, sx: number, sy: number) { const c = t.clone(); c.repeat.set(w / sx, h / sy); c.needsUpdate = true; return c; }

  private plaza() {
    const P = PLAZA, r = this.root;
    const fl = this.plane(P * 2, P * 2, new THREE.MeshStandardMaterial({ map: plazaFloor(), roughness: 0.22, metalness: 0.05 }), r, 0, 0, 0, -Math.PI / 2, 0); fl.receiveShadow = true;
    this.plane(P * 2, P * 2, new THREE.MeshStandardMaterial({ map: this.tiled(this.ceil, P * 2, P * 2, 2.2, 2.2), roughness: 0.8, emissive: '#3a2412', emissiveIntensity: 0.35 }), r, 0, PLAZA_H, 0, Math.PI / 2, 0);
    // walls beside the openings, and above them with the game's name
    for (const g of GAMES) {
      const w = WINGS[g], ry = Math.atan2(-w.dx, -w.dz), M = this.mats.get(g)!;
      const side = new THREE.MeshStandardMaterial({ map: this.tiled(M.wall, 2, 5, 3.4, 5.1), roughness: 0.75 });
      for (const s of [-1, 1]) this.plane(P - WING_HALF, PLAZA_H, side, r, w.dx * P - w.dz * s * (WING_HALF + 1), PLAZA_H / 2, w.dz * P + w.dx * s * (WING_HALF + 1), 0, ry);
      this.plane(WING_HALF * 2, PLAZA_H - WING_H, new THREE.MeshStandardMaterial({ color: '#1c1013', roughness: 0.6 }), r, w.dx * P, (PLAZA_H + WING_H) / 2, w.dz * P, 0, ry);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(WING_HALF * 2, 0.22, 0.3), this.gold); beam.position.set(w.dx * P, WING_H, w.dz * P); beam.rotation.y = ry; r.add(beam);
      this.plane(8, 2, M.sign, r, w.dx * (P - 0.1), (PLAZA_H + WING_H) / 2 - 0.05, w.dz * (P - 0.1), 0, ry);
      this.plane(11, 4, M.halo, r, w.dx * (P - 0.06), (PLAZA_H + WING_H) / 2, w.dz * (P - 0.06), 0, ry);
      for (const y of [WING_H + 0.2, PLAZA_H - 0.25]) { const b = new THREE.Mesh(new THREE.BoxGeometry(WING_HALF * 2 - 0.4, 0.05, 0.05), M.strip); b.position.set(w.dx * (P - 0.12), y, w.dz * (P - 0.12)); b.rotation.y = ry; r.add(b); }
    }
    // columns
    const shaft = new THREE.CylinderGeometry(0.34, 0.4, PLAZA_H - 1.1, 20), base = [new THREE.CylinderGeometry(0.56, 0.62, 0.35, 20).translate(0, 0.17, 0), new THREE.TorusGeometry(0.44, 0.07, 8, 24).rotateX(Math.PI / 2).translate(0, 0.42, 0), new THREE.CylinderGeometry(0.62, 0.38, 0.5, 20).translate(0, PLAZA_H - 0.35, 0), new THREE.TorusGeometry(0.39, 0.06, 8, 24).rotateX(Math.PI / 2).translate(0, PLAZA_H - 0.68, 0)];
    const at: [number, number][] = []; for (const a of [-1, 1]) for (const b of [-1, 1]) at.push([a * (P - 0.55), b * (WING_HALF + 0.45)], [a * (WING_HALF + 0.45), b * (P - 0.55)]);
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => { const m = new THREE.InstancedMesh(geo, mat, at.length), M4 = new THREE.Matrix4(); at.forEach(([x, z], i) => m.setMatrixAt(i, M4.makeTranslation(x, y, z))); m.computeBoundingSphere(); r.add(m); };
    put(shaft, this.marble, PLAZA_H / 2); put(mergeGeometries(base)!, this.gold, 0);
    // the big chandelier
    const ch = new THREE.Group(); ch.position.y = PLAZA_H - 1.3; r.add(ch);
    const frame: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.03, 0.03, 1.4, 8).translate(0, 0.65, 0)], pts: THREE.Vector3[] = [];
    [[2.3, 0], [1.6, -0.42], [0.9, -0.8]].forEach(([R, y]) => { frame.push(new THREE.TorusGeometry(R!, 0.045, 8, 64).rotateX(Math.PI / 2).translate(0, y!, 0)); const n = Math.round(R! * 14); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * R!, y! + 0.1, Math.sin(a) * R!)); } });
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; frame.push(new THREE.CylinderGeometry(0.014, 0.014, 2.4, 6).rotateZ(1.18).translate(-1.1, 0.42, 0).rotateY(a)); }
    ch.add(new THREE.Mesh(mergeGeometries(frame)!, this.gold)); const b = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), this.bulb, pts.length); pts.forEach((p, i) => b.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z))); ch.add(b);
    const cr = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.05), new THREE.MeshStandardMaterial({ color: '#fff3da', metalness: 0.1, roughness: 0.02, emissive: '#ffcf87', emissiveIntensity: 0.5 }), pts.length); pts.forEach((p, i) => cr.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x * 1.0, p.y - 0.26, p.z).multiply(new THREE.Matrix4().makeScale(0.6, 1.7, 0.6)))); ch.add(cr); this.rings.push(ch);
    const hs = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowT, color: '#ffc877', opacity: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); hs.scale.setScalar(8.5); hs.position.y = PLAZA_H - 1.6; r.add(hs);
    this.plane(17, 17, this.pool('#ffd092', 0.22), r, 0, 0.012, 0, -Math.PI / 2, 0);
    // the middle of the plaza: two big dice over a round stand
    const st = [new THREE.CylinderGeometry(2.25, 2.35, 0.3, 64).translate(0, 0.15, 0), new THREE.CylinderGeometry(1.75, 1.85, 0.3, 64).translate(0, 0.45, 0), new THREE.CylinderGeometry(1.0, 1.35, 0.5, 48).translate(0, 0.85, 0)];
    const stand = new THREE.Mesh(mergeGeometries(st)!, new THREE.MeshStandardMaterial({ color: '#26161b', roughness: 0.18 })); stand.receiveShadow = true; r.add(stand);
    const gr = [[2.28, 0.31], [1.78, 0.61], [1.02, 1.11]].map(([R, y]) => new THREE.TorusGeometry(R!, 0.045, 8, 80).rotateX(Math.PI / 2).translate(0, y!, 0)); r.add(new THREE.Mesh(mergeGeometries(gr)!, this.gold));
    const lb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), this.bulb, 60); for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; lb.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.cos(a) * 2.05, 0.33, Math.sin(a) * 2.05)); } r.add(lb);
    const dice = new THREE.Group(); dice.position.y = 2.15; r.add(dice);
    const red = new THREE.MeshPhysicalMaterial({ color: '#b30d22', roughness: 0.08, clearcoat: 1, emissive: '#5c0410', emissiveIntensity: 0.7 }), box = new RoundedBoxGeometry(0.92, 0.92, 0.92, 5, 0.12), pip = new THREE.CircleGeometry(0.088, 20), pm = new THREE.MeshBasicMaterial({ color: '#fff7e8' });
    const F: [number, number][][] = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, 1], [1, -1], [-1, 1]], [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]], [[-1, -1], [1, 1], [1, -1], [-1, 1], [-1, 0], [1, 0]]];
    const faces: [number, number, number][] = [[0, 0, 1], [Math.PI / 2, 0, 5], [Math.PI, 0, 6], [-Math.PI / 2, 0, 2], [0, -Math.PI / 2, 4], [0, Math.PI / 2, 3]];
    const pips = mergeGeometries(faces.flatMap(([ry, rx, n]) => F[n - 1]!.map(([x, y]) => pip.clone().translate(x * 0.25, y * 0.25, 0.462).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ'))))))!;
    for (const [x, y, a] of [[-0.62, 0, 0.5], [0.6, 0.16, -0.6]] as const) { const d = new THREE.Group(); d.add(new THREE.Mesh(box, red), new THREE.Mesh(pips, pm)); d.position.set(x, y, 0); d.rotation.set(0.62, a, 0.6); dice.add(d); }
    return dice;
  }

  private wing(g: Game, len: number) {
    const G = new THREE.Group(), w = WINGS[g], M = this.mats.get(g)!, L = len - PLAZA, H = WING_H;
    // Built along -z from the plaza's edge, then turned to its side.
    G.rotation.y = Math.atan2(-w.dx, -w.dz); G.position.set(w.dx * PLAZA, 0, w.dz * PLAZA);
    const f = this.plane(WING_HALF * 2, L, new THREE.MeshStandardMaterial({ map: this.tiled(M.floor, WING_HALF * 2, L, 2.4, 2.4), roughness: 0.95 }), G, 0, 0, -L / 2, -Math.PI / 2, 0); f.receiveShadow = true;
    this.plane(WING_HALF * 2, L, new THREE.MeshStandardMaterial({ map: this.tiled(this.ceil, WING_HALF * 2, L, 2.25, 2.25), roughness: 0.8, emissive: '#2a1a10', emissiveIntensity: 0.3 }), G, 0, H, -L / 2, Math.PI / 2, 0);
    const wm = new THREE.MeshStandardMaterial({ map: this.tiled(M.wall, L, H, 3.4, H), roughness: 0.72 });
    this.plane(L, H, wm, G, -WING_HALF, H / 2, -L / 2, 0, Math.PI / 2); this.plane(L, H, wm, G, WING_HALF, H / 2, -L / 2, 0, -Math.PI / 2);
    this.plane(WING_HALF * 2, H, new THREE.MeshStandardMaterial({ map: this.tiled(M.wall, WING_HALF * 2, H, 3.6, H), roughness: 0.72 }), G, 0, H / 2, -L, 0, 0);
    this.plane(7, 1.75, M.sign, G, 0, H * 0.62, -L + 0.06, 0, 0); this.plane(10, 4.4, M.halo, G, 0, H * 0.62, -L + 0.04, 0, 0);
    // gold edges of the aisle, light strips under the ceiling
    const e: THREE.BufferGeometry[] = [], s: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) { e.push(new THREE.BoxGeometry(0.07, 0.012, L).translate(x * 2.55, 0.006, -L / 2), new THREE.BoxGeometry(0.16, 0.16, L).translate(x * (WING_HALF - 0.08), H - 0.08, -L / 2)); s.push(new THREE.BoxGeometry(0.05, 0.05, L).translate(x * (WING_HALF - 0.2), H - 0.12, -L / 2)); }
    G.add(new THREE.Mesh(mergeGeometries(e)!, this.gold), new THREE.Mesh(mergeGeometries(s)!, M.strip));
    // lamps over the aisle, and light on the floor at each table
    const n = Math.max(1, Math.round(L / 4.2)), fr: THREE.BufferGeometry[] = [], bl: THREE.BufferGeometry[] = [], pl: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) { const z = -((i + 0.5) * L) / n; fr.push(new THREE.TorusGeometry(0.62, 0.035, 6, 36).rotateX(Math.PI / 2).translate(0, H - 0.62, z), new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6).translate(0, H - 0.31, z)); for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5; bl.push(new THREE.SphereGeometry(0.05, 6, 5).translate(Math.cos(a) * 0.62, H - 0.56, z + Math.sin(a) * 0.62)); } pl.push(new THREE.PlaneGeometry(4.8, 4.8).rotateX(-Math.PI / 2).translate(0, 0.011, z)); }
    const rows = Math.ceil((len - PLAZA) / w.pitch); for (let i = 0; i < rows * 2; i++) { const p = tablePose(g, i), a = p.x * w.dx + p.z * w.dz - PLAZA; if (a < L) pl.push(new THREE.PlaneGeometry(7.4, 7.4).rotateX(-Math.PI / 2).translate((i & 1 ? 1 : -1) * w.lateral, 0.013, -a)); }
    G.add(new THREE.Mesh(mergeGeometries(fr)!, this.gold), new THREE.Mesh(mergeGeometries(bl)!, this.bulb), new THREE.Mesh(mergeGeometries(pl)!, M.pool));
    return G;
  }
  setPlaces(places: Record<Game, number>) {
    let changed = false;
    for (const g of GAMES) {
      const len = wingLength(g, places[g]), old = this.wings.get(g);
      if (old?.len === len) continue;
      if (old) { old.g.removeFromParent(); old.g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); }
      const G = this.wing(g, len); this.root.add(G); this.wings.set(g, { g: G, len }); changed = true;
    }
    return changed;
  }
  update(t: number) { this.dice.rotation.y = t * 0.35; this.dice.position.y = 2.15 + Math.sin(t * 1.1) * 0.07; this.rings[0]!.rotation.y = t * 0.04; }
}
/** Small room with warm lights that everything shiny reflects. */
export function reflections(r: THREE.WebGLRenderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#2a1a17');
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, k: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); s.add(m); };
  add(16, 0.1, 16, 0, -3, 0, '#4a2a22', 0.7); add(16, 0.1, 16, 0, 6, 0, '#3a261c', 1);
  for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, 0]] as const) add(1.6, 0.2, 1.6, x, 5.4, z, '#ffd9a0', 13);
  add(0.2, 5, 14, -8, 1, 0, '#6a3324', 1.1); add(0.2, 5, 14, 8, 1, 0, '#6a3324', 1.1); add(14, 5, 0.2, 0, 1, -8, '#5a2a2c', 1.1); add(14, 5, 0.2, 0, 1, 8, '#5a3a24', 1.1);
  add(0.3, 3, 1, -7.6, 1.5, 3, '#ffc27a', 6); add(0.3, 3, 1, 7.6, 1.5, -3, '#ffe1b8', 6); add(1, 3, 0.3, 3, 1.5, 7.6, '#ffd3a0', 6);
  const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.03).texture; p.dispose();
  return t;
}
