import { RBETS } from '../../shared/roulette.ts';
import { SpotTable } from './base.ts';
export class Roulette extends SpotTable {
  protected BET_MS = 22_000; protected SPIN_MS = 11_000; protected override SHOW_MS = 15_500;
  protected known(s: string) { return Object.hasOwn(RBETS, s); }
  protected draw() { return this.rng(37); }
  protected returns(s: string, n: number) { const b = RBETS[s]!; return b.nums.includes(n) ? b.pay + 1 : 0; }
}
