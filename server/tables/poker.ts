import { BB, MAX_STACK, SB, category, score } from '../../shared/poker.ts';
import { Refuse, Table } from './base.ts';

interface P { pid: number; seat: number; stack: number; cards: number[]; bet: number; put: number; folded: boolean; acted: boolean; last: string; won: number }
/** Seat number and player number of the dealer, who plays only at private tables. */
const DEALER_SEAT = 6, DEALER = 0;
const NEXT: Record<string, string> = { pre: 'flop', flop: 'turn', turn: 'river' };

/** No-limit Texas Hold'em. Cards are shown to others only when two or more hands reach the end. */
export class Poker extends Table {
  override phase = 'wait';
  hand: P[] = [];
  board: number[] = [];
  button = -1;
  turn = -1; // index in `hand`
  cur = 0; // the highest bet of this street
  minRaise = BB;
  shown = false;
  /** Players who let their time run out sit out until they say they are back. */
  out = new Set<number>();
  private deck: number[] = [];
  private step: (() => void) | null = null;
  private stacked: number[] | null = null;
  wins = new Map<number, { stake: number; back: number }>();

  busy() { return this.phase !== 'wait' && this.phase !== 'show'; }
  /** For tests: the next deck, from the top. */
  rig(cards: number[]) { this.stacked = cards; }
  private after(ms: number, now: number, fn: () => void) { this.until = now + ms; this.step = fn; this.dirty = true; }
  private ready2(): { pid: number; seat: number }[] {
    return this.seats.flatMap((pid, seat) => (pid !== null && !this.out.has(pid) && !this.bots.has(pid) && this.bank.connected(pid) && this.bank.balance(pid) >= BB ? [{ pid, seat }] : []));
  }

  act(pid: number, a: any, now: number) {
    const t = String(a.t);
    if (t === 'ready') { this.out.delete(pid); this.ready.add(pid); this.dirty = true; return; }
    if (t === 'out') { this.out.add(pid); this.dirty = true; return; }
    const p = this.hand[this.turn];
    if (!p || p.pid !== pid || !this.busy()) throw new Refuse('not_turn');
    this.play(p, t, a.to, now);
  }
  private put(p: P, n: number) {
    const v = Math.min(n, p.stack);
    if (v > 0 && p.pid !== DEALER && !this.bank.take(p.pid, v)) throw new Refuse('no_chips');
    p.stack -= v; p.bet += v; p.put += v;
  }
  private play(p: P, t: string, to: unknown, now: number) {
    const call = Math.min(this.cur - p.bet, p.stack);
    if (t === 'fold') { p.folded = true; p.last = 'fold'; }
    else if (t === 'check') { if (call > 0) throw new Refuse('not_now'); p.last = 'check'; }
    else if (t === 'call') { if (call <= 0) throw new Refuse('not_now'); this.put(p, call); p.last = p.stack ? 'call' : 'allin'; }
    else if (t === 'raise') {
      const max = p.bet + p.stack;
      if (!Number.isInteger(to) || (to as number) > max || (to as number) <= this.cur) throw new Refuse('bad_amount');
      const v = to as number;
      if (v < max && (v < this.cur + this.minRaise || v % 5)) throw new Refuse('min_raise');
      if (!this.hand.some((q) => q !== p && !q.folded && q.stack > 0)) throw new Refuse('not_now'); // nobody could answer
      const first = this.cur === 0;
      this.put(p, v - p.bet);
      this.minRaise = Math.max(this.minRaise, v - this.cur); this.cur = v;
      for (const q of this.hand) if (q !== p) q.acted = false;
      p.last = p.stack === 0 ? 'allin' : first ? 'bet' : 'raise';
    } else throw new Refuse('unknown');
    p.acted = true;
    this.next(now, this.turn);
  }

  private deal(now: number) {
    const list = this.ready2().map((x) => ({ ...x, stack: Math.min(MAX_STACK, this.bank.balance(x.pid)) }));
    if (this.solo !== null) list.push({ pid: DEALER, seat: DEALER_SEAT, stack: list[0]!.stack });
    this.hand = list.map((x) => ({ ...x, cards: [], bet: 0, put: 0, folded: false, acted: false, last: '', won: 0 }));
    this.deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = this.rng(i + 1); [this.deck[i], this.deck[j]] = [this.deck[j]!, this.deck[i]!]; }
    if (this.stacked) { const top = this.stacked; this.deck = [...this.deck.filter((c) => !top.includes(c)), ...top.slice().reverse()]; this.stacked = null; }
    this.board = []; this.shown = false; this.wins.clear(); this.ready.clear(); this.phase = 'pre'; this.cur = BB; this.minRaise = BB;
    const n = this.hand.length;
    let b = this.hand.findIndex((p) => p.seat > this.button); if (b < 0) b = 0;
    this.button = this.hand[b]!.seat;
    const sb = n === 2 ? b : (b + 1) % n, bb = (sb + 1) % n;
    this.put(this.hand[sb]!, SB); this.put(this.hand[bb]!, BB); this.hand[sb]!.last = 'sb'; this.hand[bb]!.last = 'bb';
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) this.hand[(sb + i) % n]!.cards.push(this.deck.pop()!);
    this.turn = -1;
    this.after(n * 2 * 220 + 700, now, () => this.next(this.until, bb));
  }
  private live() { return this.hand.filter((p) => !p.folded); }
  private next(now: number, from: number) {
    this.dirty = true; this.turn = -1;
    const live = this.live();
    if (live.length === 1) return this.after(500, now, () => this.finish(this.until));
    const n = this.hand.length, can = live.filter((p) => p.stack > 0);
    for (let k = 1; k <= n; k++) {
      const i = (from + k) % n, p = this.hand[i]!;
      if (p.folded || !p.stack) continue;
      // Someone with nobody left to bet against has nothing to decide once the bet is matched.
      if (p.bet < this.cur || (!p.acted && can.length > 1)) return this.give(i, now);
    }
    this.after(700, now, () => this.street(this.until));
  }
  override pending(pid: number) { return this.busy() && this.hand.some((p) => p.pid === pid && !p.folded); }
  protected override botTurn(pid: number, now: number) { if (this.hand[this.turn]?.pid === pid) this.give(this.turn, now); }
  private give(i: number, now: number) {
    this.turn = i; const p = this.hand[i]!;
    if (p.pid === DEALER) return this.after(1100 + this.rng(1200), now, () => this.dealerPlays(p, this.until));
    if (this.bots.has(p.pid)) return this.after(1300, now, () => this.dealerPlays(p, this.until, true));
    const quick = !this.bank.connected(p.pid) || p.pid === -1;
    this.after(quick ? 2500 : this.IDLE_MS, now, () => {
      if (!quick && (!this.waited(p.pid) || (this.bank.hold?.(p.pid) ?? 0) > 0)) return this.give(i, this.until); // nobody is waiting, or the player is away for a moment
      this.out.add(p.pid);
      this.play(p, this.cur > p.bet ? 'fold' : 'check', 0, this.until);
    });
  }
  private street(now: number) {
    for (const p of this.hand) { p.bet = 0; p.acted = false; if (!p.folded && p.last !== 'allin') p.last = ''; }
    this.cur = 0; this.minRaise = BB;
    const to = NEXT[this.phase];
    if (!to) return this.finish(now);
    this.phase = to;
    for (let k = to === 'flop' ? 3 : 1; k > 0; k--) this.board.push(this.deck.pop()!);
    const b = this.hand.findIndex((p) => p.seat === this.button);
    this.turn = -1;
    this.after(to === 'flop' ? 1500 : 1100, now, () => this.next(this.until, b < 0 ? this.hand.length - 1 : b));
  }
  private finish(now: number) {
    const live = this.live(); this.shown = live.length > 1; this.turn = -1;
    const pts = new Map(live.map((p) => [p, this.shown ? score([...p.cards, ...this.board]) : 1]));
    // Side pots: each level of money in is played for by the hands that paid that much.
    let done = 0;
    for (const lv of [...new Set(this.hand.map((p) => p.put))].filter((v) => v > 0).sort((a, b) => a - b)) {
      let pot = 0; for (const p of this.hand) pot += Math.max(0, Math.min(p.put, lv) - done);
      let who = live.filter((p) => p.put >= lv);
      if (!who.length) who = live; // folded money above everyone who is left
      const top = Math.max(...who.map((p) => pts.get(p)!)), win = who.filter((p) => pts.get(p) === top), each = Math.floor(pot / win.length);
      win.forEach((p, i) => (p.won += each + (i < pot - each * win.length ? 1 : 0)));
      done = lv;
    }
    this.wins.clear();
    for (const p of this.hand) { p.bet = 0; if (p.pid === DEALER) continue; this.bank.settle(p.pid, p.put, p.won); if (p.put) this.wins.set(p.pid, { stake: p.put, back: p.won }); }
    this.gain(this.wins); const others = [...this.ready].filter((p) => !this.wins.has(p)); this.show(now); this.step = null; for (const p of others) this.ready.add(p); // whoever came back during the hand is still in
  }
  /** The dealer knows only its own two cards and the board, like any player, and guesses how good they are by trying out what could come. */
  private dealerPlays(p: P, now: number, calm = false) {
    const known = new Set([...p.cards, ...this.board]), rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !known.has(c)); let win = 0; const N = 90;
    for (let k = 0; k < N; k++) {
      for (let i = 0; i < 7; i++) { const j = i + this.rng(rest.length - i); [rest[i], rest[j]] = [rest[j]!, rest[i]!]; }
      const b = [...this.board, ...rest.slice(2, 7 - this.board.length)], me = score([...p.cards, ...b]), you = score([rest[0]!, rest[1]!, ...b]); win += me > you ? 1 : me === you ? 0.5 : 0;
    }
    const eq = (win / N) ** (calm ? Math.max(1, this.live().length - 1) : 1), // for a player who is away: it only calls or folds, and never raises with their chips
       pot = this.hand.reduce((a, q) => a + q.put, 0), call = Math.min(this.cur - p.bet, p.stack), odds = call / (pot + call), mood = this.rng(100) / 100, you = this.hand.find((q) => q !== p)!;
    const max = p.bet + p.stack, lo = this.cur + this.minRaise, raise = (f: number) => { const v = Math.min(max, Math.max(lo, Math.round((this.cur + (pot + call) * f) / 25) * 25)); return v; };
    let t = 'check', to = 0;
    if (!calm && you.stack > 0 && p.stack > call && (eq > 0.68 ? mood < 0.75 : eq > 0.55 ? mood < 0.3 : mood < 0.08)) { t = 'raise'; to = raise(eq > 0.8 ? 0.9 : 0.55); }
    else if (call > 0) t = eq + (mood - 0.5) * 0.08 > odds + 0.04 ? 'call' : 'fold';
    try { this.play(p, t, to, now); } catch { this.play(p, call > 0 ? (eq > odds ? 'call' : 'fold') : 'check', 0, now); }
  }
  override leave(pid: number, now = this.lastNow) {
    super.leave(pid); this.out.delete(pid);
    const i = this.hand.findIndex((p) => p.pid === pid), p = this.hand[i];
    if (!p || !this.busy() || p.folded || p.stack === 0) return; // an all-in hand still plays to the end
    p.folded = true; p.last = 'fold';
    if (this.turn === i || this.live().length === 1) this.next(now, i);
  }
  override sit(pid: number, seat?: number) { const s = super.sit(pid, seat); this.out.delete(pid); return s; }
  private lastNow = 0;
  tick(now: number) {
    this.lastNow = now;
    if (this.phase === 'wait') {
      const n = this.ready2();
      if (this.solo !== null) { if (n.length && this.ready.has(n[0]!.pid)) this.deal(now); return; }
      const slow = n.filter((x) => !this.ready.has(x.pid));
      if (n.length < 2 || slow.length === n.length) { if (this.until) { this.until = 0; this.dirty = true; } return; }
      if (!slow.length) this.deal(now); else if (!this.until) { this.until = now + this.IDLE_MS; this.dirty = true; } else if (now >= this.until) { for (const x of slow) this.out.add(x.pid); this.until = 0; this.dirty = true; }
      return;
    }
    if (this.phase === 'show') { // whoever asked for the next hand is dealt into it at once
      if (this.seen(this.wins.keys(), now)) { this.hand = []; this.board = []; this.wins.clear(); this.shown = false; this.phase = 'wait'; this.until = 0; this.round++; this.dirty = true; }
      return;
    }
    while (this.step && now >= this.until) { const f = this.step; this.step = null; f(); this.dirty = true; }
  }
  protected override chipsOut(pid: number) { return this.hand.some((p) => p.pid === pid); }
  view(pid: number, now: number) {
    const me = this.hand[this.turn], mine = me && me.pid === pid && this.busy() ? me : null, open = this.phase === 'show' && this.shown;
    const seats: unknown[] = Array.from({ length: 7 }, () => null);
    for (const p of this.hand) seats[p.seat] = {
      p: p.pid, stack: p.stack, bet: p.bet, n: p.folded ? 0 : p.cards.length, fold: p.folded, last: p.last, won: p.won,
      // Sent to the player, and to everyone only when hands are compared at the end.
      ...(p.pid === pid ? { put: p.put } : {}), // all that this player has put in during the hand
      ...(p.pid === pid || (open && !p.folded) ? { cards: p.folded && p.pid !== pid ? [] : p.cards } : {}),
      ...(open && !p.folded ? { rank: category(score([...p.cards, ...this.board])) } : {}),
    };
    return {
      phase: this.phase, left: this.phase === 'wait' || this.phase === 'show' || (me && me.pid !== DEALER) ? this.soon(now) : 0, round: this.round, board: this.board, pot: this.hand.reduce((a, p) => a + p.put, 0), cur: this.cur, button: this.hand.length ? this.button : -1,
      turn: me && this.busy() ? me.seat : -1, seats, ready: [...this.ready], out: [...this.out],
      can: mine ? { call: Math.min(this.cur - mine.bet, mine.stack), min: Math.min(mine.bet + mine.stack, this.cur + this.minRaise), max: this.hand.some((q) => q !== mine && !q.folded && q.stack > 0) ? mine.bet + mine.stack : 0 } : null,
      wins: [...this.wins].map(([p, w]) => [p, w.stake, w.back]),
      piles: this.piles((p) => (this.busy() ? this.hand.find((q) => q.pid === p)?.put ?? 0 : 0)),
    };
  }
}
