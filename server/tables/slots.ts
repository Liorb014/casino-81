import { SLOT_MAX, SPIN_MS, STRIP, slotReturns } from '../../shared/slots.ts';
import { Refuse, Table, amount } from './base.ts';

interface Machine { pid: number; bet: number; stops: number[]; back: number; until: number; n: number }
/** Four slot machines in a row. Each chair has its own. */
export class Slots extends Table {
  machines: (Machine | null)[] = this.seats.map(() => null);
  override phase = 'play';
  private n = 0;
  busy() { return this.machines.some((m) => m && m.until > 0); }
  act(pid: number, a: any, now: number) {
    if (a.t !== 'spin') throw new Refuse('unknown');
    const seat = this.seats.indexOf(pid), old = this.machines[seat];
    if (seat < 0 || (old && old.until)) throw new Refuse('not_now');
    const bet = amount(a.amt);
    if (bet > SLOT_MAX) throw new Refuse('slot_max');
    if (!this.bank.take(pid, bet)) throw new Refuse('no_chips');
    const stops = [0, 1, 2].map(() => this.rng(STRIP.length));
    this.machines[seat] = { pid, bet, stops, back: bet * slotReturns(stops), until: now + SPIN_MS, n: ++this.n };
    this.dirty = true;
  }
  tick(now: number) {
    for (const m of this.machines) if (m && m.until && now >= m.until) { m.until = 0; this.bank.settle(m.pid, m.bet, m.back); this.dirty = true; }
  }
  /** The chips come only when the reels stop; the stops themselves are settled once the bet is in. */
  view(_pid: number, now: number) {
    return { phase: 'play', left: 0, m: this.machines.map((m) => m && { p: m.pid, bet: m.bet, stops: m.stops, back: m.until ? null : m.back, left: m.until ? Math.max(0, m.until - now) : 0, n: m.n }) };
  }
}
