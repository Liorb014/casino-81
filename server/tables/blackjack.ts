import { isBlackjack, pointsOf, rankOf, total } from '../../shared/cards.ts';
import { MAX_BET, Refuse, Table, amount } from './base.ts';

type Result = 'win' | 'lose' | 'push' | 'blackjack' | 'bust';
interface Back { pid: number; amt: number }
interface Hand { cards: number[]; bet: number; done: boolean; doubled: boolean; split: boolean; backs: Back[]; result: Result | null }
interface Spot { pid: number; hands: Hand[]; leaving: boolean }

const DECKS = 6;
/**
 * Blackjack where every player's cards are private. Other people, those who put chips on the
 * hand included, only ever learn how many cards it has and how it ended.
 */
export class Blackjack extends Table {
  spots: (Spot | null)[];
  dealer: number[] = [];
  holeShown = false;
  turn: { seat: number; hand: number } | null = null;
  wins = new Map<number, { stake: number; back: number }>();
  private shoe: number[] = [];
  private step: (() => void) | null = null;
  /** There is no clock: everything goes on when the player says so. Only somebody who keeps others waiting is passed over after this long. */
  private IDLE_MS = 120_000;
  private showAt = 0;

  constructor(...a: ConstructorParameters<typeof Table>) { super(...a); this.spots = this.seats.map(() => null); }

  busy() { return this.phase !== 'show' && this.spots.some(Boolean); }
  private draw() { return this.shoe.pop()!; }
  /** For tests: the next cards out of the shoe, in order. */
  rig(cards: number[]) { this.shoe = [...Array.from({ length: 300 }, (_, i) => i % 52), ...cards.slice().reverse()]; }
  private shuffle() {
    const s = Array.from({ length: DECKS * 52 }, (_, i) => i % 52);
    for (let i = s.length - 1; i > 0; i--) { const j = this.rng(i + 1); [s[i], s[j]] = [s[j]!, s[i]!]; }
    this.shoe = s;
  }
  private after(ms: number, now: number, fn: () => void) { this.until = now + ms; this.step = fn; this.dirty = true; }

  act(pid: number, a: any, now: number) {
    if (a.t === 'bet') return this.bet(pid, a, now);
    if (a.t === 'clear') {
      if (this.phase !== 'bet') throw new Refuse('closed');
      this.spots.forEach((s, i) => {
        if (!s) return;
        const h = s.hands[0]!;
        if (s.pid === pid) {
          // Chips others put on this hand go back with it.
          this.bank.settle(pid, h.bet, h.bet);
          for (const b of h.backs) this.bank.settle(b.pid, b.amt, b.amt);
          this.spots[i] = null;
        } else {
          const b = h.backs.find((x) => x.pid === pid);
          if (b) { this.bank.settle(pid, b.amt, b.amt); h.backs = h.backs.filter((x) => x !== b); }
        }
      });
      this.ready.delete(pid);
      if (!this.spots.some(Boolean)) this.until = 0;
      this.dirty = true;
      return;
    }
    if (a.t === 'ready') {
      if (this.phase !== 'bet') throw new Refuse('closed');
      if (!this.spots.some((s) => s?.pid === pid)) throw new Refuse('no_bet');
      this.ready.add(pid); this.dirty = true;
      if (!this.until && this.solo === null) this.until = now + this.IDLE_MS;
      return;
    }
    this.play(pid, String(a.t), now);
  }

  private bet(pid: number, a: any, now: number) {
    if (this.phase !== 'bet') throw new Refuse('closed');
    const n = amount(a.amt), seat = a.seat;
    if (!Number.isInteger(seat) || seat < 0 || seat >= this.seats.length) throw new Refuse('bad_bet');
    let s = this.spots[seat] ?? null;
    // A player at the table also plays the circles of empty chairs, each with a bet of its own.
    if (s ? s.pid === pid : this.seats[seat] === pid || (this.seats[seat] === null && this.seats.includes(pid))) {
      if ((s?.hands[0]!.bet ?? 0) + n > MAX_BET) throw new Refuse('max_bet');
      if (!this.bank.take(pid, n)) throw new Refuse('no_chips');
      if (!s) s = this.spots[seat] = { pid, leaving: false, hands: [{ cards: [], bet: 0, done: false, doubled: false, split: false, backs: [], result: null }] };
      s.hands[0]!.bet += n;
    } else {
      // Chips on somebody else's hand: only on top of a bet that its player has already made.
      if (!s || a.own) throw new Refuse('no_bet_there');
      const h = s.hands[0]!, b = h.backs.find((x) => x.pid === pid);
      if ((b?.amt ?? 0) + n > MAX_BET) throw new Refuse('max_bet');
      if (!this.bank.take(pid, n)) throw new Refuse('no_chips');
      if (b) b.amt += n; else h.backs.push({ pid, amt: n });
    }
    this.ready.delete(pid); if (!this.ready.size) this.until = 0;
    this.dirty = true;
  }

  private play(pid: number, t: string, now: number) {
    const T = this.turn, s = T && this.spots[T.seat];
    if (this.phase !== 'play' || !T || !s || s.pid !== pid) throw new Refuse('not_turn');
    const h = s.hands[T.hand]!;
    if (t === 'hit') { h.cards.push(this.draw()); if (total(h.cards).total >= 21) h.done = true; }
    else if (t === 'stand') h.done = true;
    else if (t === 'double') {
      if (!this.canDouble(h)) throw new Refuse('not_now');
      if (!this.bank.take(pid, h.bet)) throw new Refuse('no_chips');
      h.bet *= 2; h.doubled = true; h.cards.push(this.draw()); h.done = true;
    } else if (t === 'split') {
      if (!this.canSplit(s, h)) throw new Refuse('not_now');
      if (!this.bank.take(pid, h.bet)) throw new Refuse('no_chips');
      const aces = rankOf(h.cards[0]!) === 0;
      const second: Hand = { cards: [h.cards.pop()!], bet: h.bet, done: false, doubled: false, split: true, backs: [], result: null };
      h.split = true;
      h.cards.push(this.draw()); second.cards.push(this.draw());
      for (const x of [h, second]) if (aces || total(x.cards).total === 21) x.done = true;
      s.hands.splice(T.hand + 1, 0, second); // chips of other people stay on the first hand
    } else throw new Refuse('unknown');
    this.dirty = true;
    if (h.done) this.next(now, 700); else this.startTurn(now);
  }
  private canDouble(h: Hand) { return h.cards.length === 2; }
  private canSplit(s: Spot, h: Hand) { return h.cards.length === 2 && s.hands.length < 4 && pointsOf(h.cards[0]!) === pointsOf(h.cards[1]!); }

  private deal(now: number) {
    if (this.shoe.length < 90) this.shuffle();
    this.phase = 'deal'; this.ready.clear(); this.holeShown = false; this.dealer = [];
    const spots = this.spots.filter((s): s is Spot => !!s);
    for (let k = 0; k < 2; k++) { for (const s of spots) s.hands[0]!.cards.push(this.draw()); this.dealer.push(this.draw()); }
    this.after(((spots.length + 1) * 2) * 260 + 900, now, () => {
      for (const s of spots) if (isBlackjack(s.hands[0]!.cards)) s.hands[0]!.done = true;
      // The dealer looks at the hidden card when an ace or a ten is showing.
      if (isBlackjack(this.dealer)) this.dealerPlay(this.until); else { this.phase = 'play'; this.next(this.until, 0); }
    });
  }
  /** Whether anybody else at the table is waiting for this player. */
  private waited(pid: number) { return this.people().some((p) => p !== pid && this.bank.connected(p)); }
  private startTurn(now: number) {
    const pid = this.spots[this.turn!.seat]!.pid; if (this.bots.has(pid)) return this.after(1300, now, () => this.play(pid, this.botMove(), this.until));
    this.after(this.IDLE_MS, now, () => { if (!this.waited(pid) || (this.bank.hold?.(pid) ?? 0) > 0) return this.startTurn(this.until); this.spots[this.turn!.seat]!.hands[this.turn!.hand]!.done = true; this.next(this.until, 300); });
  }
  override pending(pid: number) { return ['deal', 'play', 'dealer'].includes(this.phase) && this.spots.some((s) => s?.pid === pid); }
  protected override botTurn(pid: number, now: number) { if (this.phase === 'play' && this.turn && this.spots[this.turn.seat]?.pid === pid) this.startTurn(now); }
  /** The usual way to play a hand. It never puts more chips on the table. */
  private botMove(): 'hit' | 'stand' {
    const { total: t, soft } = total(this.spots[this.turn!.seat]!.hands[this.turn!.hand]!.cards), up = pointsOf(this.dealer[0]!), high = up >= 7 || up === 1;
    if (soft) return t <= 17 || (t === 18 && (up >= 9 || up === 1)) ? 'hit' : 'stand';
    return t >= 17 ? 'stand' : t <= 11 ? 'hit' : t === 12 ? (up >= 4 && up <= 6 ? 'stand' : 'hit') : high ? 'hit' : 'stand';
  }
  private next(now: number, pause: number) {
    this.turn = null;
    this.after(pause, now, () => {
      const at = this.until;
      for (let seat = 0; seat < this.spots.length; seat++) {
        const s = this.spots[seat];
        const i = s ? s.hands.findIndex((h) => !h.done) : -1;
        if (i < 0) continue;
        if (s!.leaving) { for (const h of s!.hands) h.done = true; continue; }
        this.turn = { seat, hand: i };
        return this.startTurn(at);
      }
      this.dealerPlay(at);
    });
  }
  private dealerPlay(now: number) {
    this.phase = 'dealer'; this.turn = null; this.holeShown = true;
    const live = this.spots.some((s) => s?.hands.some((h) => total(h.cards).total <= 21 && !(isBlackjack(h.cards) && !h.split)));
    const more = () => {
      if (live && total(this.dealer).total < 17) { this.dealer.push(this.draw()); this.after(900, this.until, more); }
      else this.settle(this.until);
    };
    this.after(1100, now, more);
  }
  private settle(now: number) {
    const d = total(this.dealer).total, dbj = isBlackjack(this.dealer);
    this.wins.clear();
    const pay = (pid: number, stake: number, back: number) => {
      this.bank.settle(pid, stake, back);
      const w = this.wins.get(pid) ?? { stake: 0, back: 0 };
      this.wins.set(pid, { stake: w.stake + stake, back: w.back + back });
    };
    for (const s of this.spots) for (const h of s?.hands ?? []) {
      const t = total(h.cards).total, bj = isBlackjack(h.cards) && !h.split;
      h.result = t > 21 ? 'bust' : bj && !dbj ? 'blackjack' : dbj && !bj ? 'lose' : d > 21 || t > d ? 'win' : t < d ? 'lose' : 'push';
      const mult = { bust: 0, lose: 0, push: 1, win: 2, blackjack: 2.5 }[h.result];
      pay(s!.pid, h.bet, Math.floor(h.bet * mult));
      for (const b of h.backs) pay(b.pid, b.amt, Math.floor(b.amt * mult));
    }
    this.phase = 'show'; this.showAt = now; this.ready.clear(); const over = () => {
      if (this.wins.size && [...this.wins.keys()].some((p) => this.has(p) && !this.waited(p) && this.bank.connected(p) && !this.ready.has(p))) return this.after(this.IDLE_MS, this.until, over);
      this.spots.forEach((s, i) => { if (s?.leaving && this.seats[i] === s.pid) this.seats[i] = null; });
      this.spots = this.seats.map(() => null);
      this.dealer = []; this.holeShown = false; this.wins.clear();
      this.phase = 'bet'; this.until = 0; this.step = null; this.ready.clear(); this.round++; this.dirty = true;
    };
    this.after(this.IDLE_MS, now, over);
  }
  /** Getting up in the middle of a round stands on the hand; it is still paid at the end. */
  override leave(pid: number) {
    if (this.phase === 'bet') this.act(pid, { t: 'clear' }, 0);
    super.leave(pid);
    if (this.phase === 'bet') return;
    const own = this.spots.filter((s): s is Spot => s?.pid === pid), now = this.turn && this.spots[this.turn.seat];
    for (const s of own) s.leaving = true;
    if (now?.pid === pid) { for (const h of now.hands) h.done = true; this.next(this.lastNow, 300); }
  }
  override sit(pid: number, seat?: number) {
    // A chair whose last player's hand is still on the table is free only when the round ends.
    const blocked = this.seats.map((p, i) => p === null && !!this.spots[i]);
    if (seat !== undefined && blocked[seat]) throw new Refuse('seat_taken');
    if (seat === undefined && blocked.some(Boolean)) {
      const i = [2, 1, 3, 0, 4].find((k) => this.seats[k] === null && !blocked[k]);
      if (i === undefined) throw new Refuse('seat_taken');
      return super.sit(pid, i);
    }
    return super.sit(pid, seat);
  }
  override seatFree(i: number) { return this.seats[i] === null && !this.spots[i]; }
  override freeSeats() { return this.solo === null ? this.seats.filter((p, i) => p === null && !this.spots[i]).length : 0; }
  /** The results stay until everybody who played has seen them. */
  override skip(pid: number, _now: number) { if (this.phase === 'show' && this.has(pid)) { this.ready.add(pid); this.dirty = true; } }
  private lastNow = 0;
  tick(now: number) {
    this.lastNow = now;
    if (this.phase === 'show' && this.step) { const wait = [...this.wins.keys()].filter((p) => this.has(p) && this.bank.connected(p)); if (wait.every((p) => this.ready.has(p)) && (wait.length || now - this.showAt > 9000)) { for (const p of wait) this.ready.add(p); this.until = Math.min(this.until, now); } }
    if (this.phase === 'bet') {
      const s = this.spots.filter((x): x is Spot => !!x);
      if (!s.length) return;
      const all = s.every((x) => this.ready.has(x.pid) || !this.bank.connected(x.pid));
      if ((all && (this.solo === null || this.ready.size > 0)) || (this.until && now >= this.until)) this.deal(now);
      return;
    }
    while (this.step && this.until && now >= this.until) { const f = this.step; this.step = null; f(); this.dirty = true; if (this.phase === 'bet') break; }
  }

  view(pid: number, now: number) {
    const T = this.turn;
    const mine = T && this.spots[T.seat]?.pid === pid ? this.spots[T.seat]!.hands[T.hand]! : null;
    return {
      phase: this.phase, left: this.until - now < 20_000 && (this.phase === 'bet' ? this.ready.size > 0 : (this.phase !== 'play' && this.phase !== 'show') || this.people().length > 1) ? this.left(now) : 0, round: this.round,
      dealer: this.dealer.map((c, i) => (i === 1 && !this.holeShown ? -1 : c)),
      dealerTotal: this.dealer.length ? total(this.holeShown ? this.dealer : this.dealer.slice(0, 1)).total : 0,
      turn: T, ready: [...this.ready],
      can: mine ? { double: this.canDouble(mine), split: this.canSplit(this.spots[T!.seat]!, mine) } : null,
      wins: [...this.wins].map(([p, w]) => [p, w.stake, w.back]),
      spots: this.spots.map((s) => s && {
        p: s.pid,
        hands: s.hands.map((h) => ({
          n: h.cards.length, bet: h.bet, done: h.done, dbl: h.doubled, res: h.result,
          backs: h.backs.map((b) => [b.pid, b.amt]),
          // Only the hand's own player is ever sent its cards.
          ...(s.pid === pid ? { cards: h.cards, total: total(h.cards).total, soft: total(h.cards).soft } : {}),
        })),
      }),
    };
  }
}
