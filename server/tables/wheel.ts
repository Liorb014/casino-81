import { PAYS, SLICES, SYMBOLS, type Sym } from '../../shared/wheel.ts';
import { SpotTable } from './base.ts';
export class FortuneWheel extends SpotTable {
  protected BET_MS = 18_000; protected SPIN_MS = 9_000;
  protected known(s: string) { return (SYMBOLS as readonly string[]).includes(s); }
  protected draw() { return this.rng(SLICES.length); }
  protected returns(s: string, i: number) { return SLICES[i] === s ? PAYS[s as Sym] + 1 : 0; }
}
