import { describe, expect, it } from 'vitest';
import { staked } from '../src/stake.ts';
import { Blackjack } from '../server/tables/blackjack.ts';
import { Crash } from '../server/tables/crash.ts';
import { Poker } from '../server/tables/poker.ts';
import { Roulette } from '../server/tables/roulette.ts';
import { Slots } from '../server/tables/slots.ts';
import { Purse, rng } from './helpers.ts';

describe('the counter of a round', () => {
  it('always shows what is really on the table in blackjack: extra hands, chips on others, doubles and splits', () => {
    const b = new Purse([1, 2, 3], 1e7), t = new Blackjack(1, 'blackjack', 0, null, b, rng); for (const p of [1, 2, 3]) t.sit(p, p); let n = 0, rounds = 0, more = 0;
    const same = () => { for (const p of [1, 2, 3]) if (t.phase !== 'show') expect(staked('blackjack', t.view(p, n), p, p)).toBe(b.play.get(p)); };
    while (rounds < 500) {
      n += 200; if (t.phase === 'bet' && !t.spots.some(Boolean)) { rounds++; for (const p of [1, 2, 3]) { t.act(p, { t: 'bet', seat: p, amt: 10 }, n); same(); } t.act(1, { t: 'bet', seat: 0, amt: 25 }, n); t.act(1, { t: 'bet', seat: 2, amt: 5 }, n); same(); for (const p of [1, 2, 3]) t.act(p, { t: 'ready' }, n); }
      if (t.turn) { const v = t.view(t.spots[t.turn.seat]!.pid, n) as any, h = v.spots[t.turn.seat].hands[t.turn.hand], m = v.can.split ? 'split' : v.can.double && h.total >= 9 && h.total <= 11 ? 'double' : h.total < 16 ? 'hit' : 'stand'; if (m === 'split' || m === 'double') more++; t.act(t.spots[t.turn.seat]!.pid, { t: m }, n); }
      const was = t.phase; t.tick(n); same();
      if (was !== 'show' && t.phase === 'show') for (const p of [1, 2, 3]) expect(staked('blackjack', t.view(p, n), p, p)).toBe(t.wins.get(p)!.stake);
      if (t.phase === 'show') for (const p of [1, 2, 3]) t.skip(p, n);
    }
    expect(more).toBeGreaterThan(50);
  });
  it('adds up every street of a poker hand, and tells nobody else', () => {
    const ids = [1, 2, 3], b = new Purse(ids, 1e6), t = new Poker(1, 'poker', 0, null, b, rng); for (const p of ids) t.sit(p); let n = 0, hands = 0;
    while (hands < 200) {
      n += 400; if (t.phase === 'show') for (const p of ids) t.skip(p, n); const was = t.phase; t.tick(n); if (was !== 'show' && t.phase === 'show') { hands++; for (const [p, w] of t.wins) expect(staked('poker', t.view(p, n), p, 0)).toBe(w.stake); }
      if (t.phase === 'wait') for (const p of ids) t.act(p, { t: 'ready' }, n); else if (t.phase !== 'show') for (const p of ids) expect(staked('poker', t.view(p, n), p, 0)).toBe(b.play.get(p));
      const p = t.hand[t.turn]; if (p && t.phase !== 'show') { const v = t.view(p.pid, n) as any; expect(v.seats.filter((q: any) => q && 'put' in q).map((q: any) => q.p)).toEqual([p.pid]); t.act(p.pid, rng(5) < 1 && v.can.max > t.cur ? { t: 'raise', to: v.can.min } : v.can.call ? { t: rng(6) ? 'call' : 'fold' } : { t: 'check' }, n); }
    }
  });
  it('runs up with every chip in roulette, 81x and slots, and starts again with the next round', () => {
    const b = new Purse([1, 2], 1e5), r = new Roulette(1, 'roulette', 0, null, b, () => 17); r.sit(1); r.sit(2); const at = () => staked('roulette', r.view(1, 0), 1, 0); expect(at()).toBe(0);
    r.act(1, { t: 'bet', spot: 'red', amt: 100 }, 0); expect(at()).toBe(100); r.act(1, { t: 'bet', spot: 'red', amt: 25 }, 0); r.act(1, { t: 'bet', spot: 'n17', amt: 5 }, 0); r.act(2, { t: 'bet', spot: 'n17', amt: 500 }, 0); expect(at()).toBe(130); r.act(1, { t: 'clear' }, 0); expect(at()).toBe(0); r.act(1, { t: 'bet', spot: 'n17', amt: 50 }, 0);
    for (const p of [1, 2]) r.act(p, { t: 'ready' }, 0); let n = 0; while (r.phase !== 'show') { r.tick((n += 100)); expect(at()).toBe(50); } for (const p of [1, 2]) r.skip(p, n); while ((r.phase as string) !== 'bet') r.tick((n += 100)); expect(at()).toBe(0);
    const c = new Crash(1, 'crash', 0, 1, b, () => 2 ** 40 - 1); c.sit(1); c.act(1, { t: 'bet', amt: 100 }, 0); c.act(1, { t: 'bet', amt: 400 }, 0); expect(staked('crash', c.view(1, 0), 1, 0)).toBe(500);
    const s = new Slots(1, 'slots', 0, null, b, () => 0); s.sit(1, 0); expect(staked('slots', s.view(1, 0), 1, 0)).toBe(0); s.act(1, { t: 'spin', amt: 25 }, 0); expect(staked('slots', s.view(1, 0), 1, 0)).toBe(25);
  });
  it('takes back the last chip, one at a time, and a clearing too', () => {
    const b = new Purse([1, 2], 1000), r = new Roulette(1, 'roulette', 0, null, b, () => 17); r.sit(1); r.sit(2); const act = (t: string, o = {}) => r.act(1, { t, ...o }, 0), v = () => r.view(1, 0) as any, mine = () => v().bets.filter((x: any) => x[0] === 1).map((x: any) => [x[1], x[2]]);
    expect(v().undo).toBe(false); expect(() => act('undo')).toThrow('not_now'); r.act(2, { t: 'bet', spot: 'red', amt: 50 }, 0); expect(v().undo).toBe(false);
    act('bet', { spot: 'red', amt: 100 }); act('bet', { spot: 'red', amt: 25 }); act('bet', { spot: 'n17', amt: 500 }); act('ready');
    act('undo'); expect(mine()).toEqual([['red', 125]]); expect(b.chips.get(1)).toBe(875); expect(r.ready.has(1)).toBe(false); act('undo'); expect(mine()).toEqual([['red', 100]]); act('bet', { spot: 'n3', amt: 10 });
    act('clear'); expect(b.chips.get(1)).toBe(1000); expect(mine()).toEqual([]); act('undo'); expect(mine()).toEqual([['red', 100], ['n3', 10]]); expect(b.chips.get(1)).toBe(890);
    act('undo'); act('undo'); expect(mine()).toEqual([]); expect(b.chips.get(1)).toBe(1000); expect(b.play.get(1)).toBe(0); expect(() => act('undo')).toThrow('not_now'); expect(b.chips.get(2)).toBe(950);
    act('bet', { spot: 'n17', amt: 10 }); act('ready'); r.act(2, { t: 'ready' }, 0); r.tick(100); expect(r.phase).toBe('spin'); expect(() => act('undo')).toThrow('closed'); let n = 100; while (r.phase !== 'show' as string) r.tick((n += 100)); for (const p of [1, 2]) r.skip(p, n); while (r.phase !== 'bet' as string) r.tick((n += 100)); expect(v().undo).toBe(false);
    for (let i = 0; i < 120; i++) { r.act(1, { t: 'bet', spot: 'red', amt: 5 }, n); for (const p of [1]) r.act(p, { t: 'ready' }, n); while (r.phase !== 'show' as string) r.tick((n += 1000)); r.skip(1, n); while (r.phase !== 'bet' as string) r.tick((n += 100)); } expect(v().history.length).toBe(100);
  });
});
