import * as THREE from 'three';
import { settings } from '../settings.ts';
import { Hall, reflections } from './hall.ts';
import { Fitting } from './fitting.ts';
import type { Look } from '../../shared/look.ts';
import { screen } from './smoke.ts';
import { HandChip } from './hand.ts';
import { Lobby } from './lobby.ts';
import { ChipField } from './pieces.ts';
import { Crowd } from './crowd.ts';
import { TableView, type TableInfo, type TableMsg } from './tables.ts';
import { kept, textureQuality } from './textures.ts';
import { View } from './view.ts';
import { GAMES, WINGS, type Game } from '../../shared/layout.ts';

/** The scene and everything in it. */
export class World {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); view = new View(); hall: Hall; lobby = new Lobby(); hand: HandChip | null = null;
  /** The dressing room, while the player chooses how the character looks. */ fit: Fitting | null = null;
  dressing(look: Look | null, name = '') {
    this.fit?.dispose(); this.fit = null; if (look) { this.fit = new Fitting(look, name); this.scene.add(this.fit.root); } this.view.look(this.fit?.p ?? null);
  }
  /** The player picks a chip up. */
  grab(value: number) { this.hand?.dispose(); const p = this.crowd.get(this.me); this.hand = p ? new HandChip(p, value, this.scene) : null; return this.hand; } chips: ChipField; crowd: Crowd; tables = new Map<number, TableView>();
  me = 0; low: boolean; private lamp: THREE.SpotLight; private fr = new THREE.Frustum(); private m = new THREE.Matrix4(); private ratio = 1; private full = 1; private slow = 0; private fast = 0; private before: [number, number] | null = null; private stop = false; private raised = 0; private last = 0; private frames = 0; private since = 0; private pendingT = new Map<number, TableMsg>();
  private info = new Map<number, TableInfo>();
  onWalk: (x: number, z: number, ry: number) => void = () => {};
  constructor(el: HTMLCanvasElement) {
    this.low = settings.quality === 'low' || (settings.quality === 'auto' && matchMedia('(pointer: coarse)').matches);
    this.r = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.12; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    textureQuality(this.r.capabilities.getMaxAnisotropy(), this.low); this.ratio = Math.min(devicePixelRatio, settings.quality === 'low' ? 1.25 : this.low ? 1.75 : 2); this.full = this.ratio;
    this.scene.background = new THREE.Color('#0c0709'); this.scene.environment = reflections(this.r); this.scene.environmentIntensity = 0.62;
    // The phone can take the graphics memory back at any time. The pictures are still here and are sent again by themselves; only the reflections have to be made anew.
    el.addEventListener('webglcontextrestored', () => { if (!kept()) return location.reload(); this.scene.environment = reflections(this.r); this.since = 0; this.resize(); });
    this.scene.fog = new THREE.Fog('#160c0e', 24, 78);
    this.scene.add(new THREE.HemisphereLight('#ffdcae', '#4a2430', 0.75));
    // One real lamp with shadows, which goes to the table (or the person) the player is looking at.
    this.lamp = new THREE.SpotLight('#ffe3b8', 21, 9, 0.95, 0.75, 1.6); this.lamp.castShadow = true; this.lamp.shadow.mapSize.setScalar(this.low ? 1024 : 2048); this.lamp.shadow.bias = -0.0006; this.lamp.shadow.normalBias = 0.012; this.lamp.shadow.camera.near = 0.6; this.scene.add(this.lamp, this.lamp.target);
    this.hall = new Hall(); this.chips = new ChipField(); this.crowd = new Crowd((id) => this.info.get(id), () => [...this.info.values()]); this.crowd.onKnock = (id, k) => { this.tables.get(id)?.knock(k); if (this.crowd.all.get(this.me)?.pub.table === id) this.view.shake(k); }; this.crowd.tint = (b) => (b.pub.table ? this.tables.get(b.pub.table)?.color(b.pub.id) ?? '' : ''); this.crowd.onChair = (id, seat, back, ry) => this.tables.get(id)?.chair(seat, back, ry); this.scene.add(this.hall.root, this.lobby.root, this.chips.root, this.crowd.root);
    this.hall.setPlaces(Object.fromEntries(GAMES.map((g) => [g, WINGS[g].minTables])) as Record<Game, number>); this.view.door = () => this.lobby.open; this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); screen.h = this.r.domElement.height; this.view.cam.aspect = w / h; }
  setTables(list: [number, Game, number, number, number, number][]) {
    const seen = new Set<number>(), pl = Object.fromEntries(GAMES.map((g) => [g, WINGS[g].minTables])) as Record<Game, number>;
    for (const [id, game, idx, solo, people, free] of list) {
      seen.add(id); pl[game] = Math.max(pl[game], idx + 1); const i: TableInfo = { id, game, idx, solo, people, free }; this.info.set(id, i); const t = this.tables.get(id);
      if (t) t.setInfo(i); else { const v = new TableView(i, { chips: this.chips, me: () => this.me, person: (p) => this.crowd.get(p), name: (p) => this.crowd.all.get(p)?.pub.name ?? '', sits: (t, s) => this.crowd.sits(t, s), hot: true }); this.tables.set(id, v); this.scene.add(v.root); const m = this.pendingT.get(id); if (m) { v.apply(m); this.pendingT.delete(id); } }
    }
    for (const [id, t] of this.tables) if (!seen.has(id)) { t.dispose(); this.tables.delete(id); this.info.delete(id); }
    this.view.places = this.crowd.places = pl; this.hall.setPlaces(pl);
  }
  table(m: TableMsg) { const t = this.tables.get(m.id); if (!t) { this.pendingT.set(m.id, m); return; } t.apply(m); for (const b of this.crowd.all.values()) if (b.pub.table === m.id) this.crowd.name(b); }
  myTable() { const b = this.crowd.all.get(this.me); return b?.pub.table ? this.tables.get(b.pub.table) : undefined; }
  update(dt: number, now: number) {
    this.pace(now); // before drawing: a change of size empties the canvas
    const me = this.crowd.all.get(this.me), T = this.myTable(), v = this.view;
    this.hall.update(now / 1000); this.lobby.update(dt, v.cam.position, me?.p.root.position ?? null, this.crowd.all.values()); v.update(dt, me, T, this.onWalk);
    this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(v.cam.projectionMatrix, v.cam.matrixWorldInverse));
    if (this.fit) this.fit.update(dt);
    this.crowd.alone = T?.info.game === 'poker'; this.crowd.cine = v.facing || v.cine && v.mode === 'close' && !!me?.p.line && me.p.line.t < 8.8;
    if (this.hand) { this.hand.own = v.mode === 'close' && !v.facing ? null : me?.p ?? null; this.hand.others = [...this.crowd.all.values()].filter((b) => b !== me).map((b) => b.p); this.hand.update(dt, now); if (this.hand.done) { this.hand.dispose(); this.hand = null; } } this.crowd.handing = !!this.hand && !v.facing && v.mode === 'close';
    const near = v.mode === 'close' && T ? T.info.id : 0; this.crowd.px = (2 * Math.tan((this.view.cam.fov * Math.PI) / 360)) / innerHeight; this.crowd.update(dt, v.cam.position, this.me, v.moving, this.fr, near, T?.info.game === 'wheel' || T?.info.game === 'crash' || T?.info.game === 'slots'); for (const t of this.tables.values()) t.update(now, dt, v.cam.position, near === t.info.id); this.chips.big = v.mode === 'close' ? 1.25 : 2; this.chips.update(dt);
    let best: TableView | undefined = v.mode === 'float' ? undefined : T, bd = 7.5; if (!best) for (const t of this.tables.values()) { const f = new THREE.Vector3(0, 0, -2.5).applyQuaternion(v.cam.quaternion).add(v.cam.position), d = Math.hypot(f.x - t.pose.x, f.z - t.pose.z); if (d < bd) { bd = d; best = t; } }
    const g = best?.info.game, p = best ? best.world(0, 0.9, g === 'wheel' || g === 'crash' ? -0.4 : 0) : new THREE.Vector3(v.cam.position.x, 0.9, v.cam.position.z).add(new THREE.Vector3(0, 0, -2).applyQuaternion(v.cam.quaternion).setY(0)), y = g === 'wheel' || g === 'crash' ? 4.3 : best ? 3.9 : 4.4;
    this.lamp.target.position.lerp(p, best ? 1 : 0.2); this.lamp.position.set(this.lamp.target.position.x + 0.25, y, this.lamp.target.position.z + 0.2); if (best && (g === 'wheel' || g === 'crash')) { const q = best.world(0.4, y, 1.4); this.lamp.position.copy(q); } else if (best && g === 'slots') this.lamp.position.copy(best.world(0.3, 3.7, 1.7));
    if (this.fit) { const A = Fitting.AT; this.lamp.target.position.set(A.x, 1, A.z); this.lamp.position.set(A.x + 0.7, 3.9, A.z + 2.2); }
    this.r.render(this.scene, v.cam);
  }
  /** Draws fewer pixels when the phone can't keep up, and goes back when that didn't help or isn't needed any more. The numbers on the boards stay readable: it never goes under `least`. */
  private pace(now: number) {
    const gap = now - this.last; this.last = now; if (!this.since || gap > 250) { this.since = now; this.frames = 0; return; } // the game is being opened, or was away: that says nothing about the phone
    this.frames++; const d = now - this.since; if (d < 1500) return; const fps = (this.frames * 1000) / d; this.frames = 0; this.since = now; if (settings.quality === 'high') return;
    const least = Math.min(this.full, 1.15), to = (r: number) => { this.ratio = r; this.resize(); };
    if (this.before) { const [was, size] = this.before; this.before = null; if (fps < was * (1 + (size / this.ratio - 1) * 0.5)) { this.stop = true; return to(size); } } // fewer pixels changed nothing: a phone that saves its battery draws 30 pictures a second whatever we do
    if (fps >= 25) { this.slow = 0; if (fps > 52 && (this.ratio < this.full || !this.lamp.castShadow) && this.raised < 3) { if (++this.fast >= 8) { this.fast = 0; this.raised++; this.lamp.castShadow = true; to(Math.min(this.full, this.ratio / 0.82)); } } else this.fast = 0; return; }
    this.fast = 0; if (++this.slow < 2 ) return; this.slow = 0;
    if (this.ratio > least + 0.01 && !this.stop) { this.before = [fps, this.ratio]; to(Math.max(least, this.ratio * 0.82)); } else if (this.lamp.castShadow) this.lamp.castShadow = false;
  }
}
