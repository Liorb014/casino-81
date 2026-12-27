import { CRASH_BET, MAX_X, capOf, crashFrom, multAt, timeOf } from '../../shared/crash.ts';
import { Refuse, Table, amount } from './base.ts';

interface CBet { amt: number; auto: number; out: number; won: number }
/** 81x on crash. The point where it ends is known only here until it happens. */
export class Crash extends Table {
  bets = new Map<number, CBet>();
  history: number[] = [];
  private start = 0;
  private point = 1;

  protected override chipsOut(pid: number) { return this.bets.has(pid); }
  busy() { return this.bets.size > 0 && this.phase !== 'show'; }
  act(pid: number, a: any, now: number) {
    if (a.t === 'cash') {
      const b = this.bets.get(pid);
      if (this.phase !== 'fly' || !b || b.out) throw new Refuse('closed');
      // The server's own clock decides, even when the end was reached and the next tick hasn't come yet.
      const m = multAt(now - this.start);
      if (m >= this.point && this.point < MAX_X) throw new Refuse('too_late');
      this.cash(pid, b, Math.min(m, this.point, capOf(b.amt)));
      return;
    }
    if (this.phase !== 'bet') throw new Refuse('closed');
    if (a.t === 'bet') {
      const n = amount(a.amt, CRASH_BET), b = this.bets.get(pid);
      if ((b?.amt ?? 0) + n > CRASH_BET) throw new Refuse('max_fly');
      if (!this.bank.take(pid, n)) throw new Refuse('no_chips');
      if (b) b.amt += n; else this.bets.set(pid, { amt: n, auto: this.auto(a.auto), out: 0, won: 0 });
      this.ready.delete(pid); if (!this.ready.size) this.until = 0;
    } else if (a.t === 'auto') {
      const b = this.bets.get(pid);
      if (b) b.auto = this.auto(a.auto);
    } else if (a.t === 'clear') {
      const b = this.bets.get(pid);
      if (b) { this.bank.settle(pid, b.amt, b.amt); this.bets.delete(pid); }
      this.ready.delete(pid); if (!this.ready.size) this.until = 0;
    } else if (a.t === 'ready') {
      if (!this.bets.has(pid)) throw new Refuse('no_bet');
      this.ready.add(pid); if (!this.until && this.solo === null) this.until = now + this.IDLE_MS;
    } else throw new Refuse('unknown');
    this.dirty = true;
  }
  private auto(v: unknown) { const n = Math.floor(Number(v) * 100) / 100; return Number.isFinite(n) && n >= 1.01 && n <= MAX_X ? n : 0; }
  private cash(pid: number, b: CBet, m: number) {
    b.out = m; b.won = Math.floor(b.amt * m + 1e-6);
    this.bank.settle(pid, b.amt, b.won);
    this.dirty = true;
  }
  /** Getting up in the middle of a flight takes the chips out at that moment. */
  override leave(pid: number, now = Date.now()) {
    const b = this.bets.get(pid);
    if (b && !b.out) {
      if (this.phase === 'fly') { try { this.act(pid, { t: 'cash' }, now); } catch { /* it already ended */ } }
      else if (this.phase === 'bet') this.act(pid, { t: 'clear' }, now);
    }
    super.leave(pid);
  }
  /** A flight with an automatic way out goes on by itself. Without one the chips are taken out when the player leaves the table. */
  override pending(pid: number) { const b = this.bets.get(pid); return this.phase === 'fly' && !!b && !b.out && b.auto > 0; }
  tick(now: number) {
    if (this.phase === 'bet') {
      if (!this.bets.size) return;
      const early = [...this.bets.keys()].every((p) => this.ready.has(p) || !this.bank.connected(p));
      if (!early && !(this.until && now >= this.until)) return;
      this.point = crashFrom(this.rng(2 ** 40) / 2 ** 40);
      this.phase = 'fly'; this.start = now; this.until = 0; this.ready.clear(); this.dirty = true;
    } else if (this.phase === 'fly') {
      const m = multAt(now - this.start), reach = Math.min(m, this.point);
      const over = now - this.start >= timeOf(this.point);
      for (const [pid, b] of this.bets) { // where the player asked to get out, and at the latest where a bet of this size ends
        const cap = capOf(b.amt), at = b.auto ? Math.min(b.auto, cap) : cap; if (!b.out && at <= reach && (at < this.point || this.point === MAX_X)) this.cash(pid, b, at);
      }
      if (!over) return;
      for (const [pid, b] of this.bets) if (!b.out) {
        if (this.point === MAX_X) this.cash(pid, b, MAX_X); // reached the top: everyone still in is paid 81 times
        else this.bank.settle(pid, b.amt, 0);
      }
      this.history = [this.point, ...this.history].slice(0, 14);
      this.show(now);
    } else if (this.seen(this.bets.keys(), now)) {
      this.bets.clear(); this.ready.clear(); this.phase = 'bet'; this.until = 0; this.round++; this.dirty = true;
    }
  }
  view(pid: number, now: number) {
    return {
      phase: this.phase, left: this.soon(now), round: this.round, history: this.history, ready: [...this.ready],
      air: this.phase === 'fly' ? now - this.start : 0,
      end: this.phase === 'show' ? this.point : null,
      auto: this.bets.get(pid)?.auto ?? 0,
      bets: [...this.bets].map(([p, b]) => [p, b.amt, b.out, b.won]),
    };
  }
}
