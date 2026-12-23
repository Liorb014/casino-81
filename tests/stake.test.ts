import { describe, expect, it } from 'vitest';
import { staked } from '../src/stake.ts';
import { Blackjack } from '../server/tables/blackjack.ts';
import { Crash } from '../server/tables/crash.ts';
import { Poker } from '../server/tables/poker.ts';
import { Roulette } from '../server/tables/roulette.ts';
import { Slots } from '../server/tables/slots.ts';
import { columns, split } from '../src/three/pieces.ts';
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
  it('stands what a player has won beside them, takes the next bets out of it, and clears it when they get up', () => {
    const b = new Purse([1, 2, 3], 1e7), t = new Blackjack(1, 'blackjack', 0, null, b, rng); t.sit(1, 1); t.sit(2, 2); t.stand(3); let n = 0; const pile = (p: number) => (t.view(p, n) as any).piles.find((x: any) => x[0] === p)?.[1] ?? 0, G = new Map([[1, 0], [2, 0]]); let grew = 0;
    for (let i = 0; i < 300; i++) {
      for (const p of [1, 2]) { const before = pile(p); t.act(p, { t: 'bet', seat: p, amt: 50 }, n); expect(pile(p)).toBe(Math.max(0, before - 50)); } t.act(3, { t: 'bet', seat: 1, amt: 100 }, n); for (const p of [1, 2]) t.act(p, { t: 'ready' }, n);
      while (t.phase !== 'show' as string) { n += 100; t.tick(n); if (t.turn) t.act(t.spots[t.turn.seat]!.pid, { t: 'stand' }, n); }
      for (const p of [1, 2]) { const w = t.wins.get(p)!, v = Math.max(0, G.get(p)! + w.back - w.stake); if (v > G.get(p)!) grew++; G.set(p, v); expect(pile(p)).toBe(v); } expect(pile(3)).toBe(0); for (const p of [1, 2, 3]) t.skip(p, n); while (t.phase !== 'bet' as string) t.tick((n += 100));
    }
    expect(grew).toBeGreaterThan(100); t.leave(1); t.sit(1, 1); expect(pile(1)).toBe(0);
    const c = new Purse([1, 2, 3], 1e6), q = new Poker(1, 'poker', 0, null, c, rng); for (const p of [1, 2, 3]) q.sit(p); const H = new Map([[1, 0], [2, 0], [3, 0]]); let hands = 0, k = 0;
    while (hands < 100) { k += 400; if (q.phase === 'show') for (const p of [1, 2, 3]) q.skip(p, k); const was = q.phase; q.tick(k); const v = new Map<number, number>((q.view(1, k) as any).piles); if (was !== 'show' && q.phase === 'show') { hands++; for (const [p, w] of q.wins) H.set(p, Math.max(0, H.get(p)! + w.back - w.stake)); } for (const p of [1, 2, 3]) expect(v.get(p) ?? 0).toBe(Math.max(0, H.get(p)! - (q.busy() ? q.hand.find((x) => x.pid === p)?.put ?? 0 : 0)));
      if (q.phase === 'wait') for (const p of [1, 2, 3]) q.act(p, { t: 'ready' }, k); const p = q.hand[q.turn]; if (p && q.phase !== 'show') { const can = (q.view(p.pid, k) as any).can; q.act(p.pid, { t: can.call ? 'call' : 'check' }, k); } }
  });
  it('makes columns of one value each', () => { for (const a of [5, 40, 455, 1230, 26_785, 999_995]) { const c = columns(a); expect(c.reduce((x, y) => x + y, 0)).toBe(Math.min(a, a % 10_000 + 360_000)); for (const x of c) expect(new Set(split(x)).size).toBe(1); } });
});
