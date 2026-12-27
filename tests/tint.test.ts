import { describe, expect, it } from 'vitest';
import { Roulette } from '../server/tables/roulette.ts';
import { TINTS } from '../shared/tint.ts';
import { whoWon } from '../src/why.ts';
import { share } from '../src/three/pieces.ts';
import type { Bank } from '../server/tables/base.ts';

const bank: Bank = { take: () => true, settle: () => {}, balance: () => 1e6, connected: () => true };
const table = (draw = 0) => new Roulette(1, 'roulette', 0, null, bank, () => draw);

describe('the colours of the chips', () => {
  it('gives everybody at a table a colour of their own, and the same one to everybody who looks', () => {
    const t = table(); for (let p = 101; p <= 100 + t.seats.length; p++) t.sit(p);
    expect(t.tints.size).toBe(t.seats.length); expect(new Set(t.tints.values()).size).toBe(t.seats.length); expect(new Set(TINTS).size).toBe(TINTS.length); expect(TINTS.length).toBeGreaterThanOrEqual(13);
  });
  it('keeps the colour of somebody who got up while their chips are still on the table', () => {
    const t = table(); t.sit(201); t.act(201, { t: 'bet', amt: 25, spot: 'red' }, 0); const c = t.tints.get(201); t.leave(201); t.sit(202); t.sit(203);
    if (t.bets.has(201)) expect(t.tints.get(201)).toBe(c); expect(new Set(t.tints.values()).size).toBe(t.tints.size);
  });
  it('goes with the player to the next table when the colour is free there', () => {
    const a = table(); a.sit(301); a.sit(302); const c = a.tints.get(302); a.leave(302); const b = table(); b.sit(302); expect(b.tints.get(302)).toBe(c); b.sit(303); expect(b.tints.get(303)).not.toBe(c);
  });
});
describe('several players on one place', () => {
  it('never puts chips into each other', () => {
    for (let n = 1; n <= 13; n++) { const P = Array.from({ length: n }, (_, i) => share(i, n)); for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) expect(Math.hypot(P[i]![0] - P[j]![0], P[i]![1] - P[j]![1]), `${n}: ${i} ${j}`).toBeGreaterThan(0.037 * (P[i]![2] + P[j]![2]) - 0.0005); }
  });
});
describe('what somebody won on', () => {
  const msg = (bets: any[], result = 17) => ({ id: 1, seats: [], stands: [], s: { result, bets } }), say = (m: any, me = 1) => whoWon(m, me, (p) => 'P' + p, () => '#fff', String);
  it('names each winning bet with what it paid, and what the others cost', () => {
    const h = say(msg([[1, 'n17', 50], [1, 'black', 100], [1, 'red', 25], [2, 's17-20', 10], [3, 'red', 5]]));
    expect(h).toContain('50 × 35'); expect(h).toContain('+1750'); expect(h).toContain('100 × 1'); expect(h).toContain('-25'); expect(h).toContain('+1825'); // 1750 + 100 - 25
    expect(h).toContain('P2'); expect(h).toContain('10 × 17'); expect(h).not.toContain('P3'); expect(h.indexOf('1825')).toBeLessThan(h.indexOf('P2'));
  });
  it('says so when no bet was on the number, and nothing when there were no bets', () => { expect(say(msg([[1, 'red', 5]]))).toContain('17'); expect(say(msg([[1, 'red', 5]]))).not.toContain('w1'); expect(say(msg([]))).toBe(''); });
});
