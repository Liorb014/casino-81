import type { Bank } from '../server/tables/base.ts';
export class Purse implements Bank {
  chips = new Map<number, number>(); play = new Map<number, number>(); off = new Set<number>();
  constructor(ids: number[], start = 1000) { for (const i of ids) { this.chips.set(i, start); this.play.set(i, 0); } }
  take(p: number, n: number) { if (this.chips.get(p)! < n) return false; this.chips.set(p, this.chips.get(p)! - n); this.play.set(p, this.play.get(p)! + n); return true; }
  settle(p: number, s: number, b: number) { this.play.set(p, this.play.get(p)! - s); this.chips.set(p, this.chips.get(p)! + b); }
  balance(p: number) { return this.chips.get(p) ?? 0; }
  away = new Map<number, number>(); hold(p: number) { return this.away.get(p) ?? 0; }
  connected(p: number) { return !this.off.has(p); }
}
let seed = 7;
export const rng = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
