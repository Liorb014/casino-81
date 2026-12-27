import { randomInt } from 'node:crypto';
import { GAMES, SEATS, entrance, STANDS, WINGS, aisleOf, besideChair, nearWalk, tablePose, toWorld, walkable, type Game, type Pose } from '../shared/layout.ts';
import { cleanLook, type Look } from '../shared/look.ts';
import { BEER_MS, EMOJI, EMOTES, SHOT_MS, SIPS, SMOKE_MS } from '../shared/emotes.ts';
import type { Store, User } from './store.ts';
import { Social } from './social.ts';
import { Refuse, Table, type Bank, type Rng } from './tables/base.ts';
import { Blackjack } from './tables/blackjack.ts';
import { Crash } from './tables/crash.ts';
import { Poker } from './tables/poker.ts';
import { Slots } from './tables/slots.ts';
import { Roulette } from './tables/roulette.ts';
import { FortuneWheel } from './tables/wheel.ts';

export interface Conn { send(text: string): void; bin(data: Buffer): void; close(code: number, why: string): void; buffered(): number }
export type Mode = 'eyes' | 'close' | 'float';

export interface Player {
  id: number; name: string; look: Look; chips: number; inPlay: number;
  x: number; z: number; ry: number; mode: Mode;
  table: Table | null; seat: number; stand: number;
  conn: Conn | null; goneAt: number; // goneAt: since when nobody is looking, also with the line still open
  bot: number; // chips in all when a bot took over the round, or -1
  kept: number; backAt: number; // the table they were taken from while away, and when they came back
  told: number | null; // what came of it, until the player is back to hear it
  focus: { x: number; z: number };
  fresh: boolean; // has just come in from the street
  seen: Set<number>; // players this client knows about
  tables: Map<number, string>; // last table state sent to it
  moved: boolean; info: boolean;
  lineAt: number; // when the character last bent over the table for a line
  bare: boolean; // that one without a straw
  smoke: number; smokeAt: number; ashAt: number; puffAt: number; // 1 a cigarette, 2 a cigar, and when each thing last happened
  drink: number; drinkAt: number; sips: number; sipAt: number; // 1 a beer, 2 a shot
  fx: number[]; // times of the last emojis and gestures
}

const MAKE = { blackjack: Blackjack, poker: Poker, slots: Slots, roulette: Roulette, wheel: FortuneWheel, crash: Crash };
const SEE = 34, SEE_MAX = 60, TABLES_NEAR = 24, TABLES_MAX = 6;
/** How long a chair waits for somebody whose phone lost the connection. */
export const GRACE_MS = 20_000;
/** After that the character stays beside the table for a while, and is remembered there for longer. */
const SHOWN_MS = 90_000, KEPT_MS = 30 * 60_000;
export const REFILL_BELOW = 100, REFILL_TO = 5_000;
/** The animation itself, and how long the eyes stay red after it. */
export const LINE_MS = 7_000, RED_MS = 8_000;
export const defaultRng: Rng = (n) => randomInt(n);

export class Casino implements Bank {
  players = new Map<number, Player>();
  tables = new Map<number, Table>();
  private nextTable = 1;
  private listDirty = false;
  private lastPresence = 0;
  private lastSweep = 0;
  private writes = new Set<Promise<unknown>>();

  social: Social; /** Which build of the page this server hands out. A page of another build loads itself again. */ version = '';
  constructor(private store: Store, private rng: Rng = defaultRng, private now: () => number = Date.now) {
    this.social = new Social(store, this);
    for (const g of GAMES) for (let i = 0; i < WINGS[g].minTables; i++) this.open(g, null);
  }

  // ---- chips
  take(pid: number, n: number) {
    const p = this.players.get(pid);
    if (!p || p.chips < n) return false;
    p.chips -= n; p.inPlay += n; p.info = true;
    this.sendMe(p);
    return true;
  }
  settle(pid: number, stake: number, payout: number) {
    const p = this.players.get(pid);
    if (!p) return;
    p.inPlay -= stake; p.chips += payout;
    this.sendMe(p);
    // Chips on the table are written down only when a bet ends: if the server stops in the
    // middle of a round, the database still holds the stake and nobody loses it.
    if (payout !== stake) this.owe(pid, payout - stake);
  }
  balance(pid: number) { return this.players.get(pid)?.chips ?? 0; }
  connected(pid: number) { const p = this.players.get(pid); return !!p && (p.goneAt ? this.hold(pid) > 0 : !!p.conn); }
  hold(pid: number) { const p = this.players.get(pid); return p?.goneAt ? Math.max(0, p.goneAt + GRACE_MS - this.now()) : 0; }
  private write(p: Promise<unknown>) {
    const w: Promise<unknown> = p.catch((e) => console.error('[store]', e?.message ?? e)).finally(() => this.writes.delete(w));
    this.writes.add(w);
  }
  private owed = new Map<number, number>();
  private sending: Promise<void> | null = null;
  private lastPush = 0;
  private owe(pid: number, n: number) { this.owed.set(pid, (this.owed.get(pid) ?? 0) + n); }
  /** Writes the changes in chips, all of a player's together. What the database refuses stays for the next time. */
  private push(): Promise<void> {
    return (this.sending ??= (async () => {
      const list = [...this.owed]; this.owed.clear();
      await Promise.all(list.map(([id, n]) => (n ? this.store.addChips(id, n).catch((e) => { this.owe(id, n); console.error('[store] chips wait:', e?.message ?? e); }) : null)));
    })().finally(() => { this.sending = null; }));
  }
  /** Everything up to now has reached the database, so what is read from it is right. */
  async settled() { await this.sending; if (this.owed.size) await this.push(); await Promise.all(this.writes); }
  /** Before stopping. Gives up on a database that keeps refusing. */
  async flush() { for (let i = 0; i < 5 && (this.owed.size || this.sending || this.writes.size); i++) { if (i > 1) await new Promise((r) => setTimeout(r, 300 * i)); await this.settled(); } }

  // ---- tables
  private open(game: Game, solo: number | null): Table {
    const used = new Set([...this.tables.values()].filter((t) => t.game === game).map((t) => t.idx));
    let idx = 0;
    while (used.has(idx)) idx++;
    const t = new MAKE[game](this.nextTable++, game, idx, solo, this, this.rng);
    this.tables.set(t.id, t);
    this.listDirty = true;
    return t;
  }
  private of(game: Game) { return [...this.tables.values()].filter((t) => t.game === game).sort((a, b) => a.idx - b.idx); }
  /** Keeps a free chair in every game, and takes away tables nobody uses. */
  private sweepTables(now: number) {
    for (const g of GAMES) {
      const list = this.of(g);
      if (!list.some((t) => t.freeSeats() > 0)) this.open(g, null);
      let spare = list.filter((t) => t.solo === null && t.people().length === 0 && !t.busy()).length;
      for (const t of list.slice().reverse()) {
        const empty = t.people().length === 0 && !t.busy();
        const own = t.solo === null ? undefined : this.players.get(t.solo);
        if (!empty || (own?.kept === t.id && (own.goneAt || now - own.backAt < 60_000))) { t.emptySince = 0; continue; } // a private table waits for the player who was away
        if (!t.emptySince) t.emptySince = now;
        const extra = t.solo === null && t.idx >= WINGS[g].minTables && spare > 1 && now - t.emptySince > 45_000;
        if ((extra || (t.solo !== null && now - t.emptySince > 4_000)) && !this.within(t)) {
          this.tables.delete(t.id); this.listDirty = true;
          if (t.solo === null) spare--;
        }
      }
    }
  }
  /** Would the wall close in on somebody, if this table went and its wing got shorter? Then the table waits until they have walked on. */
  private within(t: Table) {
    const now = this.places(), then = this.places(t); if (now[t.game] === then[t.game]) return false;
    for (const p of this.players.values()) if (!p.table && walkable(p.x, p.z, now) && !walkable(p.x, p.z, then)) return true; return false;
  }
  places(without?: Table): Record<Game, number> {
    const o = {} as Record<Game, number>;
    for (const g of GAMES) o[g] = Math.max(WINGS[g].minTables, ...this.of(g).filter((t) => t !== without).map((t) => t.idx + 1));
    return o;
  }
  private list() { return { t: 'tables', list: [...this.tables.values()].map((t) => [t.id, t.game, t.idx, t.solo ?? 0, t.people().length, t.freeSeats()]) }; }

  // ---- people
  join(u: User, conn: Conn): Player {
    let p = this.players.get(u.id);
    if (p) {
      if (p.conn) { p.conn.close(4001, 'other_device'); this.social.hangUp(p.id); } // one place at a time: the newest wins
      p.conn = conn; if (p.goneAt) p.backAt = this.now(); p.goneAt = 0; p.fresh = false; p.seen.clear(); p.tables.clear();
    } else {
      const { x, z } = entrance(() => this.rng(1000) / 1000); // from the street, through the lobby
      p = {
        id: u.id, name: u.name, look: cleanLook(u.look), chips: u.chips, inPlay: 0, x, z, ry: Math.PI, mode: 'eyes', table: null, seat: -1, stand: -1,
        conn, goneAt: 0, bot: -1, told: null, kept: 0, backAt: 0, fresh: true, focus: { x, z }, seen: new Set(), tables: new Map(), moved: true, info: true, lineAt: 0, bare: false, smoke: 0, smokeAt: 0, ashAt: 0, puffAt: 0, drink: 0, drinkAt: 0, sips: 0, sipAt: 0, fx: [],
      };
      this.players.set(u.id, p);
    }
    p.info = true;
    this.send(p, { t: 'hello', v: this.version, me: { ...this.pub(p), chips: p.chips, inPlay: p.inPlay }, online: this.online(), refill: { below: REFILL_BELOW, to: REFILL_TO } });
    this.send(p, this.list());
    this.presence(p);
    this.tablesFor(p, this.now()); this.tell(p);
    this.social.sync(p.id).catch((e) => console.error('[social]', e?.message ?? e));
    return p;
  }
  drop(p: Player, conn: Conn) {
    if (p.conn !== conn) return;
    p.conn = null; p.goneAt ||= this.now(); p.info = true; this.social.left(p.id);
  }
  /** Whoever comes back hears how the round that the bot ended for them came out. */
  private tell(p: Player) { if (p.told === null || !p.conn || p.goneAt) return; this.send(p, { t: 'bot', d: p.told }); p.told = null; }
  private stepAway(p: Player) { const id = p.table?.id ?? 0; this.getUp(p); p.kept = id; p.backAt = this.now(); }
  /** Nobody is looking any more: first the chair waits, then a bot ends the round, and then the character stands beside the table. */
  private absent(p: Player, now: number) {
    if (p.table) {
      if (p.bot < 0) { p.bot = p.table.handOver(p.id, now) ? p.chips + p.inPlay : -1; p.info = true; if (p.bot < 0) this.stepAway(p); }
    } else if (!p.conn && now - p.goneAt > KEPT_MS && p.inPlay === 0 && !this.owed.has(p.id) && !this.sending) this.players.delete(p.id); // chips still on a table keep the player until they are paid
  }
  online() { let n = 0; for (const p of this.players.values()) if (p.conn) n++; return n; }

  private pub(p: Player) {
    return { id: p.id, name: p.name, look: p.look, x: +p.x.toFixed(2), z: +p.z.toFixed(2), ry: +p.ry.toFixed(2), table: p.table?.id ?? 0, seat: p.seat, stand: p.stand, mode: p.mode, away: !p.conn || p.goneAt > 0, bot: p.bot >= 0, line: this.lineOf(p), bare: p.bare, smoke: this.smokeOf(p), drink: this.drinkOf(p) };
  }
  /** How long ago it started, while it can still be seen. It changes nothing in any game. */
  private lineOf(p: Player) { const e = this.now() - p.lineAt; return e < LINE_MS + RED_MS ? Math.max(1, e) : 0; }
  /** Which one, and how long ago it was lit, tipped into the ashtray and drawn on (0: not yet). */
  private smokeOf(p: Player) {
    const n = this.now(), ago = (t: number) => (t ? Math.max(1, n - t) : 0); if (p.smoke && n - p.smokeAt > SMOKE_MS[p.smoke]!) p.smoke = 0;
    return p.smoke ? [p.smoke, ago(p.smokeAt), ago(p.ashAt), ago(p.puffAt)] : 0;
  }
  /** Which drink, how long ago it was poured, how many sips were taken and how long ago the last one was. */
  private drinkOf(p: Player) {
    const n = this.now(); if (p.drink === 2 ? n - p.drinkAt > SHOT_MS : n - p.drinkAt > BEER_MS || (p.sips >= SIPS && n - p.sipAt > 3200)) p.drink = 0;
    return p.drink ? [p.drink, Math.max(1, n - p.drinkAt), p.sips, Math.max(1, n - p.sipAt)] : 0;
  }
  private send(p: Player, o: unknown) { p.conn?.send(typeof o === 'string' ? o : JSON.stringify(o)); }
  private sendMe(p: Player) { this.send(p, { t: 'me', chips: p.chips, inPlay: p.inPlay }); }

  private getUp(p: Player) {
    const t = p.table;
    if (!t) return;
    const pose = this.seatPose(p)!;
    const now = this.now();
    (t.leave as (pid: number, now?: number) => void).call(t, p.id, now);
    p.table = null; p.seat = p.stand = -1; p.kept = 0;
    // Back to the aisle in front of the table.
    const q = aisleOf(t.game, t.idx, pose.x, pose.z); p.x = q.x; p.z = q.z; p.ry = q.ry;
    p.info = true; this.listDirty = true;
    if (p.mode === 'close') p.mode = 'eyes';
  }
  seatPose(p: Player): Pose | null {
    if (!p.table) return null;
    const s = p.seat >= 0 ? SEATS[p.table.game][p.seat]! : STANDS[p.stand]!;
    return toWorld(tablePose(p.table.game, p.table.idx), s.x, s.z, s.ry);
  }
  /** The free chair closest to where the player stands. */
  private nearest(t: Table, p: Player): number | undefined {
    const tp = tablePose(t.game, t.idx), far = (i: number) => { const s = besideChair(t.game, i), w = toWorld(tp, s.x, s.z); return Math.hypot(w.x - p.x, w.z - p.z); };
    return t.seats.map((_, i) => i).filter((i) => t.seatFree(i)).sort((a, b) => far(a) - far(b))[0];
  }
  private goTo(p: Player, m: any) {
    const game = m.game as Game;
    let t: Table | undefined;
    if (m.table) t = this.tables.get(Number(m.table));
    else if (!GAMES.includes(game)) throw new Refuse('unknown');
    else if (m.solo) {
      if (p.table?.solo === p.id && p.table.game === game) return;
    } else t = this.of(game).filter((x) => x.freeSeats() > 0 && x !== p.table).sort((a, b) => b.people().length - a.people().length || a.idx - b.idx)[0];
    if (!t && !m.solo && !m.table) t = this.open(game, null);
    if (!t && m.table) throw new Refuse('no_table');
    if (t && t.solo !== null && t.solo !== p.id) throw new Refuse('private');
    if (t && t === p.table && !m.stand && m.seat === undefined) return;
    // Check the new place before leaving the old one.
    if (t && t !== p.table) {
      if (m.stand ? !t.stands.includes(null) : Number.isInteger(m.seat) ? !t.seatFree(m.seat) : t.freeSeats() === 0 && t.solo !== p.id) throw new Refuse(m.stand ? 'full' : 'seat_taken');
    }
    this.getUp(p); p.lineAt = 0;
    if (!t) t = this.open(game, p.id);
    try {
      if (m.stand) p.stand = t.stand(p.id);
      else p.seat = t.sit(p.id, Number.isInteger(m.seat) ? m.seat : this.nearest(t, p));
    } catch (e) { p.info = true; throw e; }
    p.table = t; t.emptySince = 0;
    const s = this.seatPose(p)!;
    p.x = s.x; p.z = s.z; p.ry = s.ry; p.focus = { x: s.x, z: s.z };
    p.info = true; this.listDirty = true;
    this.sweepTables(this.now());
  }

  handle(p: Player, m: any) {
    if (this.social.handle(p, m)) return;
    try {
      if (p.bot >= 0 && ['act', 'goto', 'getup'].includes(m?.t)) throw new Refuse('bot');
      switch (m?.t) {
        case 'away': { const s = Number(m.s); p.goneAt = this.now() - (s > 0 ? Math.min(3600, s) * 1000 : 0); p.info = true; return; } // the app is in the background, whether or not the line still holds
        case 'back': if (p.goneAt) { p.goneAt = 0; p.backAt = this.now(); p.info = true; this.tell(p); } return;
        case 'resume': { // the page was started again: the character goes on from where it was
          const x = Number(m.x), z = Number(m.z), ry = Number(m.ry); if (p.table || !p.fresh || ![x, z, ry].every(Number.isFinite) || !walkable(x, z, this.places())) { this.send(p, { t: 'at', x: p.x, z: p.z }); return; }
          p.fresh = false; p.x = x; p.z = z; p.ry = ry % (Math.PI * 2); p.focus = { x, z }; p.info = true; this.send(p, { t: 'at', x, z, ry: p.ry }); return;
        }
        case 'move': {
          if (p.table || p.mode === 'float' || this.now() - p.lineAt < LINE_MS - 300) return; // the character stays where it is
          const x = Number(m.x), z = Number(m.z), ry = Number(m.ry);
          if (![x, z, ry].every(Number.isFinite)) return;
          if (Math.hypot(x - p.x, z - p.z) > 6 || !walkable(x, z, this.places())) { const q = nearWalk(p.x, p.z, this.places()); p.x = q.x; p.z = q.z; this.send(p, { t: 'at', x: p.x, z: p.z }); return; }
          p.x = x; p.z = z; p.ry = ry % (Math.PI * 2); p.moved = true;
          return;
        }
        case 'look': { const ry = Number(m.ry); if (Number.isFinite(ry) && p.table) { p.ry = ry % (Math.PI * 2); p.moved = true; } return; }
        case 'focus': { // where this person's eyes are, which decides what is sent to them
          const x = Number(m.x), z = Number(m.z);
          if (Number.isFinite(x) && Number.isFinite(z)) p.focus = { x, z };
          return;
        }
        case 'mode': if (['eyes', 'close', 'float'].includes(m.mode) && m.mode !== p.mode) { p.mode = m.mode; p.info = true; } return;
        case 'goto': this.goTo(p, m); return;
        case 'getup': p.lineAt = 0; this.getUp(p); return;
        case 'look_as': p.look = cleanLook(m.look); p.info = true; this.write(this.store.setLook(p.id, p.look)); return;
        case 'line':
          if (this.now() - p.lineAt < LINE_MS) throw new Refuse('not_now'); // as often as they like, one after the other
          p.lineAt = this.now(); p.bare = m.bare === true; p.info = true;
          return;
        case 'smoke': { // k: 1 or 2 lights one, 0 puts it out
          const k = Number(m.k); if (![0, 1, 2].includes(k)) return; if (k && this.smokeOf(p) && this.now() - p.smokeAt < 1500) return; // a new one may replace the old one
          p.smoke = k; p.smokeAt = this.now(); p.ashAt = p.puffAt = 0; p.info = true; return;
        }
        case 'ash': case 'puff': {
          if (!this.smokeOf(p)) throw new Refuse('not_now'); const n = this.now(); if (n - p.smokeAt < 2500 || n - p.ashAt < 1800 || n - p.puffAt < 2600) return;
          if (m.t === 'ash') p.ashAt = n; else p.puffAt = n; p.info = true; return;
        }
        case 'drink': { // k: 1 a beer, 2 a shot, 0 puts it away
          const k = Number(m.k), n = this.now(); if (![0, 1, 2].includes(k)) return; if (k && this.drinkOf(p) && n - p.drinkAt < 2600) throw new Refuse('not_now');
          p.drink = k; p.drinkAt = p.sipAt = n; p.sips = k ? 1 : 0; p.info = true; return;
        }
        case 'sip': { const n = this.now(); if (!this.drinkOf(p) || p.drink !== 1) throw new Refuse('not_now'); if (n - p.sipAt < 3000 || p.sips >= SIPS) return; p.sips++; p.sipAt = n; p.info = true; return; }
        case 'fx': { // an emoji over the head, or a gesture; everyone who can see the character gets it
          const e = String(m.e), n = this.now(); if (!EMOJI.includes(e) && !Object.hasOwn(EMOTES, e)) return;
          p.fx = p.fx.filter((t) => n - t < 8000); if (p.fx.length >= 8) throw new Refuse('slow_fx'); p.fx.push(n);
          const text = JSON.stringify({ t: 'fx', id: p.id, e }); for (const q of this.players.values()) if (q === p || q.seen.has(p.id)) this.send(q, text);
          return;
        }
        case 'refill':
          if (p.chips + p.inPlay >= REFILL_BELOW) throw new Refuse('enough');
          this.owe(p.id, REFILL_TO - p.chips);
          p.chips = REFILL_TO; this.sendMe(p);
          return;
        case 'act': if (!p.table) throw new Refuse('no_table'); if (m.a?.t === 'next') { p.table.skip(p.id, this.now()); return; } p.table.act(p.id, m.a ?? {}, this.now()); return;
        case 'ping': this.send(p, { t: 'pong', c: m.c }); return;
      }
    } catch (e) {
      if (e instanceof Refuse) this.send(p, { t: 'no', why: e.message });
      else throw e;
    }
  }

  // ---- what each client gets
  private grid = new Map<string, Player[]>();
  private presence(p: Player) {
    if (!p.conn) return;
    const c = 17, gx = Math.round(p.focus.x / c), gz = Math.round(p.focus.z / c);
    const near: [number, Player][] = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const q of this.grid.get(gx + i + ',' + (gz + j)) ?? []) {
      const d = Math.hypot(q.x - p.focus.x, q.z - p.focus.z);
      if (d < SEE && q !== p && (q.conn || q.table || this.now() - q.goneAt < SHOWN_MS)) near.push([q.table && q.table === p.table ? -1 : d, q]);
    }
    if (near.length > SEE_MAX) { near.sort((a, b) => a[0] - b[0]); near.length = SEE_MAX; }
    const add: unknown[] = [], mv: unknown[] = [], now = new Set<number>([p.id]);
    for (const [, q] of near) {
      now.add(q.id);
      if (!p.seen.has(q.id) || q.info) add.push(this.pub(q));
      else if (q.moved) mv.push([q.id, +q.x.toFixed(2), +q.z.toFixed(2), +q.ry.toFixed(2)]);
    }
    if (p.info) add.push(this.pub(p));
    const gone = [...p.seen].filter((id) => !now.has(id));
    p.seen = now;
    if (add.length || mv.length || gone.length) this.send(p, { t: 'people', add, mv, gone });
  }
  private tablesFor(p: Player, now: number, changed?: Set<Table>) {
    if (!p.conn) return;
    const near: [number, Table][] = [];
    for (const t of this.tables.values()) {
      const a = this.poseOf(t);
      const d = t === p.table ? -1 : Math.hypot(a.x - p.focus.x, a.z - p.focus.z);
      if (d < TABLES_NEAR) near.push([d, t]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const keep = new Set<number>();
    for (const [, t] of near.slice(0, TABLES_MAX)) {
      keep.add(t.id);
      if (p.tables.has(t.id) && changed && !changed.has(t)) continue;
      const v = t.view(p.id, now);
      const key = JSON.stringify({ ...v, left: 0, air: 0, m: 'm' in v ? (v['m'] as any[]).map((x) => x && { ...x, left: x.left > 0 }) : 0, s: t.seats, d: t.stands, u: t.until, c: [...t.tints] });
      if (p.tables.get(t.id) === key) continue;
      p.tables.set(t.id, key);
      this.send(p, { t: 'table', id: t.id, seats: t.seats, stands: t.stands, tints: [...t.tints], s: v });
    }
    for (const id of p.tables.keys()) if (!keep.has(id)) p.tables.delete(id);
  }
  private poses = new Map<number, Pose>();
  private poseOf(t: Table) { let a = this.poses.get(t.id); if (!a) this.poses.set(t.id, (a = tablePose(t.game, t.idx))); return a; }

  tick() {
    const now = this.now();
    const changed = new Set<Table>();
    for (const t of this.tables.values()) {
      t.tick(now);
      if (t.dirty) { t.dirty = false; changed.add(t); }
    }

    if (now - this.lastPush > 1500 && this.owed.size) { this.lastPush = now; void this.push(); }
    if (now - this.lastSweep > 1000) {
      this.lastSweep = now;
      for (const p of this.players.values()) {
        if (p.bot >= 0 && !(p.table?.pending(p.id) ?? false)) { p.told = p.chips + p.inPlay - p.bot; p.bot = -1; this.stepAway(p); this.tell(p); }
        if (p.goneAt && now - p.goneAt >= GRACE_MS) this.absent(p, now);
      }
      for (const p of this.players.values()) if ((p.smoke && !this.smokeOf(p)) || (p.drink && !this.drinkOf(p))) p.info = true; // it burned down, or the glass is empty
      this.sweepTables(now);
      for (const id of this.poses.keys()) if (!this.tables.has(id)) this.poses.delete(id);
    }
    this.social.tick(now);
    const slow = now - this.lastPresence >= 180;
    if (changed.size || slow) for (const p of this.players.values()) this.tablesFor(p, now, changed);
    if (slow) {
      this.lastPresence = now;
      this.grid.clear();
      for (const p of this.players.values()) {
        const k = Math.round(p.x / 17) + ',' + Math.round(p.z / 17);
        const a = this.grid.get(k); if (a) a.push(p); else this.grid.set(k, [p]);
      }
      for (const p of this.players.values()) this.presence(p);
      for (const p of this.players.values()) p.moved = p.info = false;
      if (this.listDirty) {
        this.listDirty = false;
        const text = JSON.stringify({ ...this.list(), online: this.online() });
        for (const p of this.players.values()) this.send(p, text);
      }
    }
  }
}
