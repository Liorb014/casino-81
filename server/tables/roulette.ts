import { RBETS } from '../../shared/roulette.ts';
import { SpotTable } from './base.ts';
export class Roulette extends SpotTable {
  protected SPIN_MS = 11_000;
  protected override KEEP = 100;
  protected known(s: string) { return Object.hasOwn(RBETS, s); }
  protected draw() { return this.rng(37); }
  protected returns(s: string, n: number) { const b = RBETS[s]!; return b.nums.includes(n) ? b.pay + 1 : 0; }
}
