import { TINTS } from '../../shared/tint.ts';
import { SEATS, STANDS, type Game } from '../../shared/layout.ts';

/** Chips move only through this, so a table can never pay from nowhere or take what isn't there. */
export interface Bank {
  /** Takes a stake out of the player's chips. False when they don't have it. */
  take(pid: number, amount: number): boolean;
  /** Ends a stake: `payout` is everything that comes back, the stake included. */
  settle(pid: number, stake: number, payout: number): void;
  balance(pid: number): number;
  /** False once somebody has been away for longer than their chair is kept. */
  connected(pid: number): boolean;
  /** For somebody who is away: how much longer their chair is kept, in milliseconds. */
  hold?(pid: number): number;
}
export type Rng = (n: number) => number; // whole number in 0..n-1

export class Refuse extends Error {}
export const MIN_BET = 5;
export const MAX_BET = 10_000;
export function amount(v: unknown, max = MAX_BET): number {
  if (!Number.isInteger(v) || (v as number) < MIN_BET || (v as number) > max || (v as number) % 5) throw new Refuse('bad_amount');
  return v as number;
}

/** The colour that each player had last, so that it goes with them from table to table when nobody there has it. */
const lastTint = new Map<number, number>();

export abstract class Table {
  seats: (number | null)[];
  stands: (number | null)[] = [];
  phase = 'bet';
  /** When the current phase ends, or 0 when nothing is running. */
  until = 0;
  round = 1;
  dirty = true;
  emptySince = 0;
  ready = new Set<number>();
  constructor(readonly id: number, readonly game: Game, readonly idx: number, readonly solo: number | null, protected bank: Bank, protected rng: Rng) {
    this.seats = SEATS[game].map(() => null);
    if (game === 'blackjack' && solo === null) this.stands = STANDS.map(() => null);
  }
  /** What each player has won here since sitting down: the chips that stand beside them on the table. A loss comes out of it. */
  /** The colour that each player's chips glow in at this table: the same for everybody who looks. */
  tints = new Map<number, number>();
  /** Whether this player still has chips on the table, also after getting up. */
  protected chipsOut(_pid: number): boolean { return false; }
  private tint(pid: number) {
    for (const p of [...this.tints.keys()]) if (p !== pid && !this.has(p) && !this.chipsOut(p)) this.tints.delete(p);
    if (this.tints.has(pid)) return; const used = new Set(this.tints.values()), last = lastTint.get(pid);
    let i = last !== undefined && !used.has(last) ? last : 0; while (used.has(i) && i < TINTS.length - 1) i++;
    this.tints.set(pid, i); lastTint.set(pid, i);
  }
  protected gains = new Map<number, number>();
  protected gain(wins: Iterable<[number, { stake: number; back: number }]>) { for (const [p, w] of wins) if (this.seats.includes(p)) this.gains.set(p, Math.max(0, (this.gains.get(p) ?? 0) + w.back - w.stake)); }
  /** The same, without the chips that are out on the table right now. */
  protected piles(out: (pid: number) => number): [number, number][] { return [...this.gains].map(([p, n]): [number, number] => [p, this.seats.includes(p) ? n - out(p) : 0]).filter(([, n]) => n > 0); }
  people(): number[] { return [...this.seats, ...this.stands].filter((p): p is number => p !== null); }
  has(pid: number) { return this.seats.includes(pid) || this.stands.includes(pid); }
  seatFree(i: number) { return this.seats[i] === null; }
  freeSeats() { return this.solo === null ? this.seats.filter((s) => s === null).length : 0; }
  sit(pid: number, seat?: number): number {
    if (this.solo !== null && this.solo !== pid) throw new Refuse('private');
    let s = seat ?? -1;
    if (s < 0) { // the middle chairs first
      const mid = (this.seats.length - 1) / 2;
      s = this.seats.map((_, i) => i).filter((i) => this.seats[i] === null).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] ?? -1;
    }
    if (s < 0 || s >= this.seats.length || this.seats[s] !== null) throw new Refuse('seat_taken');
    this.seats[s] = pid; this.gains.delete(pid); this.tint(pid);
    this.dirty = true;
    return s;
  }
  stand(pid: number): number {
    const s = this.stands.indexOf(null);
    if (s < 0) throw new Refuse('full');
    this.stands[s] = pid; this.tint(pid);
    this.dirty = true;
    return s;
  }
  /** The player gets up. Tables that need to finish the player's hand first override this. */
  leave(pid: number) {
    this.seats = this.seats.map((p) => (p === pid ? null : p));
    this.stands = this.stands.map((p) => (p === pid ? null : p));
    this.ready.delete(pid); this.bots.delete(pid); this.gains.delete(pid);
    this.dirty = true;
  }
  /** Players who stayed away: a bot ends the round for them. */
  bots = new Set<number>();
  /** True while the round still needs somebody to play for this player. Bets that are settled by themselves don't. */
  pending(_pid: number): boolean { return false; }
  /** A bot takes over, if there is anything left to play. */
  handOver(pid: number, now: number): boolean { if (!this.pending(pid)) return false; this.bots.add(pid); this.botTurn(pid, now); this.dirty = true; return true; }
  /** The bot has just taken over, maybe in the middle of this player's turn. */
  protected botTurn(_pid: number, _now: number) { /* most games have no turns */ }
  /** No game has a clock: everything goes on when the players say so. Only somebody who keeps others waiting is passed over after this long. */
  protected readonly IDLE_MS = 120_000;
  protected showAt = 0;
  /** Whether anybody else at the table is waiting for this player. */
  protected waited(pid: number) { return this.people().some((p) => p !== pid && this.bank.connected(p)); }
  /** The results stay until everybody who was in the round has seen them. */
  protected seen(who: Iterable<number>, now: number) {
    const here = [...who].filter((p) => this.has(p) && this.bank.connected(p)), slow = here.filter((p) => !this.ready.has(p));
    if (!here.length) return now - this.showAt > 9000;
    return !slow.length || (now - this.showAt >= this.IDLE_MS && slow.every((p) => this.waited(p)));
  }
  protected show(now: number) { this.phase = 'show'; this.showAt = now; this.until = now + this.IDLE_MS; this.ready.clear(); this.dirty = true; }
  /** The player has seen the results and wants the next round. */
  skip(pid: number, _now: number) { if (this.phase === 'show' && this.has(pid)) { this.ready.add(pid); this.dirty = true; } }
  /** What is left before an idle player is passed over, told only near its end and only when others are waiting. */
  protected soon(now: number) { const l = this.left(now); return l < 20_000 && this.people().length > 1 ? l : 0; }
  /** True while closing the table would lose somebody's bet. */
  abstract busy(): boolean;
  abstract act(pid: number, a: any, now: number): void;
  abstract tick(now: number): void;
  /** What this viewer may see. Anything that must stay hidden is left out here, on the server. */
  abstract view(pid: number, now: number): Record<string, unknown>;
  protected left(now: number) { return this.until ? Math.max(0, this.until - now) : 0; }
}

/** Shared by roulette and the wheel of fortune: everyone bets on spots, one result pays them all. */
export abstract class SpotTable extends Table {
  bets = new Map<number, Map<string, number>>();
  result: number | null = null;
  /** What each player did in this round, so that it can be taken back one step at a time: a chip laid, or all of them cleared. */
  private steps = new Map<number, ({ spot: string; amt: number } | Map<string, number>)[]>();
  private step(pid: number, s: { spot: string; amt: number } | Map<string, number>) { const l = this.steps.get(pid) ?? []; l.push(s); if (l.length > 1000) l.shift(); this.steps.set(pid, l); }
  history: number[] = [];
  /** How many past results are kept. */
  protected KEEP = 14;
  wins = new Map<number, { stake: number; back: number }>();
  protected abstract SPIN_MS: number;
  protected abstract known(spot: string): boolean;
  protected abstract draw(): number;
  /** How many times the stake comes back, the stake included; 0 when the bet lost. */
  protected abstract returns(spot: string, result: number): number;

  busy() { return this.bets.size > 0 && this.phase !== 'show'; }
  protected override chipsOut(pid: number) { return this.bets.has(pid); }
  stakeOf(pid: number) { let t = 0; for (const v of this.bets.get(pid)?.values() ?? []) t += v; return t; }
  act(pid: number, a: any, now: number) {
    if (this.phase !== 'bet') throw new Refuse('closed');
    if (a.t === 'bet') {
      const n = amount(a.amt), spot = String(a.spot);
      if (!this.known(spot)) throw new Refuse('bad_bet');
      const mine = this.bets.get(pid) ?? new Map<string, number>();
      if ((mine.get(spot) ?? 0) + n > MAX_BET) throw new Refuse('max_bet');
      if (!this.bank.take(pid, n)) throw new Refuse('no_chips');
      mine.set(spot, (mine.get(spot) ?? 0) + n);
      this.bets.set(pid, mine); this.step(pid, { spot, amt: n });
      this.ready.delete(pid); if (!this.ready.size) this.until = 0;
    } else if (a.t === 'clear') {
      const s = this.stakeOf(pid);
      if (s) { this.bank.settle(pid, s, s); this.step(pid, this.bets.get(pid)!); this.bets.delete(pid); }
      this.ready.delete(pid); if (!this.ready.size) this.until = 0;
    } else if (a.t === 'undo') {
      const l = this.steps.get(pid), s = l?.at(-1); if (!s) throw new Refuse('not_now');
      if (s instanceof Map) { let sum = 0; for (const v of s.values()) sum += v; if (!this.bank.take(pid, sum)) throw new Refuse('no_chips'); this.bets.set(pid, s); }
      else { const mine = this.bets.get(pid)!, left = mine.get(s.spot)! - s.amt; this.bank.settle(pid, s.amt, s.amt); if (left) mine.set(s.spot, left); else mine.delete(s.spot); if (!mine.size) this.bets.delete(pid); }
      l!.pop(); this.ready.delete(pid); if (!this.ready.size) this.until = 0;
    } else if (a.t === 'ready') {
      if (!this.bets.has(pid)) throw new Refuse('no_bet');
      this.ready.add(pid); if (!this.until && this.solo === null) this.until = now + this.IDLE_MS;
    } else throw new Refuse('unknown');
    this.dirty = true;
  }
  tick(now: number) {
    if (this.phase === 'bet') {
      if (!this.bets.size) return;
      const all = [...this.bets.keys()].every((p) => this.ready.has(p) || !this.bank.connected(p) || !this.has(p));
      const early = all && (this.solo !== null ? this.ready.size > 0 || !this.has(this.solo) : true);
      if (!early && !(this.until && now >= this.until)) return;
      this.result = this.draw();
      this.phase = 'spin'; this.until = now + this.SPIN_MS; this.ready.clear(); this.dirty = true;
    } else if (this.phase === 'spin' ? now >= this.until : this.seen(this.wins.keys(), now)) {
      if (this.phase === 'spin') {
        this.wins.clear();
        for (const [pid, m] of this.bets) {
          let stake = 0, back = 0;
          for (const [spot, v] of m) { stake += v; back += v * this.returns(spot, this.result!); }
          this.bank.settle(pid, stake, back);
          this.wins.set(pid, { stake, back });
        }
        this.history = [this.result!, ...this.history].slice(0, this.KEEP);
        this.show(now);
      } else {
        this.bets.clear(); this.steps.clear(); this.wins.clear(); this.ready.clear(); this.phase = 'bet'; this.until = 0; this.round++;
      }
      this.dirty = true;
    }
  }
  view(pid: number, now: number) {
    return {
      undo: this.phase === 'bet' && !!this.steps.get(pid)?.length,
      phase: this.phase, left: this.phase === 'spin' ? this.left(now) : this.soon(now), round: this.round, history: this.history,
      total: this.phase === 'spin' ? this.SPIN_MS : 0,
      result: this.phase === 'bet' ? null : this.result, // drawn only after betting has closed
      bets: [...this.bets].flatMap(([p, m]) => [...m].map(([spot, amt]) => [p, spot, amt])),
      ready: [...this.ready],
      wins: [...this.wins].map(([p, w]) => [p, w.stake, w.back]),
    };
  }
}
