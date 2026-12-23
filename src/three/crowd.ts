import * as THREE from 'three';
import { SEATS, STANDS, tablePose, toWorld, walkPath, type Game } from '../../shared/layout.ts';
import { t } from '../i18n.ts';
import { settings } from '../settings.ts';
import { sound } from '../sound.ts';
import type { Spot } from './line.ts';
import { DANCES, DiscoBall } from './dance.ts';
import { EMOTES, type Emote } from '../../shared/emotes.ts';
import { FloatEmoji } from './emoji.ts';
import type { Pub } from '../net.ts';
import { Person } from './people.ts';
import { dropLabel, label } from './textures.ts';

const wrap = (a: number) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
/** Where a line goes: on the rim of the table nearest to the player, or on a small table for somebody standing. */
const rim = (y: number, z = 0.42): Spot => ({ y, z, table: false });
const EDGE: Record<Game | 'none', Spot> = { blackjack: rim(0.976), poker: rim(0.979), roulette: rim(0.975), wheel: rim(0.968), crash: rim(0.968), slots: rim(0.932, 0.46), none: { y: 1.05, z: 0.4, table: true } };
export interface Body { pub: Pub; p: Person; tag: THREE.Sprite | null; key: string; path: { x: number; z: number }[]; pace: number; tx: number; tz: number; try: number; seated: boolean; yaw: number }
/** Everybody in sight: who they are, where they walk, and the name over their head. */
export class Crowd {
  root = new THREE.Group(); private ear = new THREE.Vector3();
  all = new Map<number, Body>();
  constructor(private tableOf: (id: number) => { game: Game; idx: number } | undefined) {}
  get(id: number) { return this.all.get(id)?.p; }
  upsert(m: Pub, me: boolean) {
    let b = this.all.get(m.id);
    if (!b) { const p = new Person(m.look, 'player', me); b = { pub: m, p, tag: null, key: '', path: [], pace: 3.8, tx: m.x, tz: m.z, try: m.ry, seated: false, yaw: m.ry }; this.all.set(m.id, b); this.root.add(p.root); p.root.position.set(m.x, 0, m.z); p.root.rotation.y = m.ry; this.settle(b, true); }
    else {
      const o = b.pub; b.pub = m;
      if (JSON.stringify(o.look) !== JSON.stringify(m.look)) b.p.setLook(m.look);
      if (o.table !== m.table || o.seat !== m.seat || o.stand !== m.stand) this.settle(b, false);
      else if (!m.table && !me) { b.tx = m.x; b.tz = m.z; b.try = m.ry; }
    }
    if (m.line && settings.lines && !b.path.length) { const T = m.table ? this.tableOf(m.table) : undefined; b.p.startLine(m.line / 1000, T && m.seat >= 0 ? EDGE[T.game] : EDGE.none, !!m.bare, (n) => { if (me || b!.p.root.position.distanceTo(this.ear) < 4) sound[n](); }); } else if (!m.line) b.p.stopLine();
    const T = m.table && m.seat >= 0 ? this.tableOf(m.table) : undefined; b.p.tray = T ? (T.game === 'slots' ? { x: 0.32, y: 0.93, z: 0.5 } : { x: 0.34, y: 0.932, z: T.game === 'poker' ? 0.5 : 0.52 }) : null;
    if (m.smoke && settings.smoke) { const near = () => me || b!.p.root.position.distanceTo(this.ear) < 4; b.p.setSmoke(m.smoke[0], m.smoke[1] / 1000, m.smoke[2] / 1000, m.smoke[3] / 1000, (n) => { if (near()) sound[n](); }); } else b.p.endSmoke();
    if (m.drink && settings.drink) { const near = () => me || b!.p.root.position.distanceTo(this.ear) < 4; b.p.setDrink(m.drink[0], m.drink[1] / 1000, m.drink[2], m.drink[3] / 1000, (n) => { if (near()) sound[n](); }); } else b.p.endDrink();
    const k = m.name + m.mode + m.away; if (k !== b.key) { b.key = k; dropLabel(b.tag); b.tag = label([{ s: m.name + (m.away ? t(' · מתחבר מחדש') : m.mode === 'float' ? t(' · משוטט') : ''), size: 40, color: m.away ? '#aaa' : '#fff' }], { h: 0.13 }); b.tag.visible = false; this.root.add(b.tag); }
    return b;
  }
  /** The person took a chair, changed chairs or got up. */
  private settle(b: Body, now: boolean) {
    const m = b.pub, T = m.table ? this.tableOf(m.table) : undefined, r = b.p.root;
    b.seated = false;
    if (m.table && !T) { this.later(b); }
    if (T) {
      const s = m.seat >= 0 ? SEATS[T.game][m.seat]! : STANDS[m.stand]!, tp = tablePose(T.game, T.idx), w = toWorld(tp, s.x, s.z, s.ry);
      b.tx = w.x; b.tz = w.z; b.try = w.ry; b.path = now ? [] : walkPath({ x: r.position.x, z: r.position.z, ry: 0 }, T.game, T.idx, s);
    } else { b.tx = m.x; b.tz = m.z; b.try = m.ry; b.path = now ? [] : [{ x: m.x, z: m.z }]; }
    let L = 0, x = r.position.x, z = r.position.z; for (const q of b.path) { L += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; } b.pace = Math.max(2.4, L / 2.6);
    if (now) { r.position.set(b.tx, 0, b.tz); r.rotation.y = b.try; }
  }
  private later(b: Body) { setTimeout(() => { if (this.all.get(b.pub.id) === b && this.tableOf(b.pub.table)) this.settle(b, true); }, 300); }
  /** An emoji over somebody's head, or a gesture. */
  fx(id: number, e: string, me: boolean) {
    const b = this.all.get(id); if (!b) return; const near = me || b.p.root.position.distanceTo(this.ear) < 9;
    if (Object.hasOwn(EMOTES, e)) { b.p.emote(e as Emote, (n) => { if (DANCES[e as Emote]) { if (near) sound.beat(e, n, 60 / DANCES[e as Emote]!); return; } if (e === 'clap') { if (near) sound.clap(); return; } const hard = e === 'rage'; if (near) hard && b.pub.table ? sound.rage() : sound.thump(); if (b.pub.table) this.onKnock(b.pub.table, hard ? 1 : 0.45); });
      this.balls = this.balls.filter((q) => q.id !== id || (q.dispose(), false)); if (e === 'disco' && b.p.root.position.distanceTo(this.ear) < 22) this.balls.push(new DiscoBall(id, EMOTES.disco, this.root)); if (e === 'rage') this.fx(id, '😡', me);
      if (near && e === 'laugh') sound.laugh(b.pub.look.body === 1); if (e === 'kiss') setTimeout(() => this.fx(id, '💋', me), 950); return; }
    const old = this.emojis.filter((q) => q.id === id); if (old.length > 2) old[0]!.t = 9; for (const q of old) q.up += 0.27; this.emojis.push(new FloatEmoji(id, e, this.root)); if (near) sound.pop();
  }
  /** A fist came down on a table: how hard, from 0 to 1. */
  onKnock: (table: number, k: number) => void = () => {};
  balls: DiscoBall[] = []; private spot = new THREE.Vector3();
  emojis: FloatEmoji[] = [];
  move(id: number, x: number, z: number, ry: number) { const b = this.all.get(id); if (!b) return; b.pub.ry = ry; if (b.pub.table) return; b.pub.x = b.tx = x; b.pub.z = b.tz = z; b.try = ry; }
  remove(id: number) { const b = this.all.get(id); if (!b) return; for (const q of this.emojis) if (q.id === id) q.t = 9; this.all.delete(id); b.p.root.removeFromParent(); b.p.dispose(); dropLabel(b.tag); }
  clear() { for (const id of [...this.all.keys()]) this.remove(id); }
  walking(id: number) { const b = this.all.get(id); return !!b && b.path.length > 0; }

  update(dt: number, cam: THREE.Vector3, me: number, meMoves: boolean, frustum: THREE.Frustum, close: number, clear: boolean) {
    const near = [...this.all.values()].map((b) => ({ b, d: Math.hypot(b.p.root.position.x - cam.x, b.p.root.position.z - cam.z) })).sort((a, b) => a.d - b.d), sp = new THREE.Sphere(new THREE.Vector3(), 1.3);
    near.forEach(({ b, d }, i) => {
      const r = b.p.root, isMe = b.pub.id === me; let speed = 0, face = b.try;
      if (b.path.length) {
        let left = b.pace * dt; speed = b.pace;
        while (left > 0 && b.path.length) { const q = b.path[0]!, dx = q.x - r.position.x, dz = q.z - r.position.z, l = Math.hypot(dx, dz); if (l <= left) { r.position.x = q.x; r.position.z = q.z; left -= l; b.path.shift(); } else { r.position.x += (dx / l) * left; r.position.z += (dz / l) * left; face = Math.atan2(dx, dz); left = 0; } }
      } else if (!b.pub.table && !(isMe && meMoves)) {
        const dx = b.tx - r.position.x, dz = b.tz - r.position.z, l = Math.hypot(dx, dz);
        if (l > 6) { r.position.x = b.tx; r.position.z = b.tz; } else if (l > 0.02) { const s = Math.min(l, Math.max(1.6, l * 4.5) * dt); r.position.x += (dx / l) * s; r.position.z += (dz / l) * s; speed = s / dt; if (l > 0.15) face = Math.atan2(dx, dz); }
      }
      const sits = !!b.pub.table && b.pub.seat >= 0 && !b.path.length;
      b.p.pose = sits ? 'sit' : speed > 0.25 || (isMe && meMoves) ? 'walk' : 'stand'; b.p.speed = isMe && meMoves ? 2.4 : Math.min(speed, 4);
      if (!(isMe && !b.pub.table && !b.path.length)) r.rotation.y += wrap(face - r.rotation.y) * Math.min(1, dt * 9);
      if (b.pub.table && !b.path.length && !isMe) b.p.headYaw = THREE.MathUtils.clamp(wrap(b.pub.ry - b.try), -1.2, 1.2); else if (!isMe) b.p.headYaw = 0;
      sp.center.set(r.position.x, 0.9, r.position.z); // Close to the wheel or the screen, the backs of the people in front don't get in the way.
      const seen = (isMe || frustum.intersectsSphere(sp)) && (!((clear || (isMe && this.alone)) && b.pub.table === close) || (isMe && this.cine));
      r.visible = seen && !(isMe && this.handing); b.p.near = d < 16; b.p.setLod(d > 7 || i > 14);
      if (seen && (d < 22 || (i + this.frame) % 3 === 0)) b.p.update(dt * (d < 22 ? 1 : 3));
      if (b.tag) { b.tag.visible = settings.names && seen && !isMe && d < 13 && d > 0.6 && b.pub.table !== close; if (b.tag.visible) { r.updateWorldMatrix(true, true); b.p.headTop(b.tag.position); const k = Math.max(0.75, Math.min(1.7, d / 4)) * 0.13, a = b.tag.scale.x / b.tag.scale.y; b.tag.scale.set(k * a, k, 1); } }
    });
    if (this.balls.length) this.balls = this.balls.filter((q) => { const b = this.all.get(q.id); if (b && !b.p.dancing) q.t = Math.max(q.t, EMOTES.disco - 0.5); if (b && q.update(dt, b.p.floor(this.spot))) return true; q.dispose(); return false; });
    for (const q of this.emojis) { const b = this.all.get(q.id); if (b) { b.p.root.updateWorldMatrix(true, true); b.p.headTop(q.at); } q.update(dt, cam); } if (this.emojis.some((q) => q.t >= 3.6)) this.emojis = this.emojis.filter((q) => (q.t >= 3.6 ? (q.dispose(), false) : true));
    this.frame++; this.ear.copy(cam);
  }
  private frame = 0; /** A dragged hand stands in for the player's own body, so there aren't two right hands. */ handing = false; /** The camera is showing the player's own character. */ cine = false; /** At the poker table the player's own head would cover the cards. */ alone = false;
}
