import { describe, expect, it } from 'vitest';
import { RBETS, betAt } from '../shared/roulette.ts';
import { PAYS, SLICES, SYMBOLS } from '../shared/wheel.ts';
import { crashFrom, multAt, timeOf } from '../shared/crash.ts';
import { Blackjack } from '../server/tables/blackjack.ts';
import { Crash } from '../server/tables/crash.ts';
import { Roulette } from '../server/tables/roulette.ts';
import { FortuneWheel } from '../server/tables/wheel.ts';
import { Purse, rng } from './helpers.ts';

// Card numbers: 0 ace, 1 two ... 8 nine, 9 ten, 10 jack, 11 queen, 12 king.
const A = 0, _5 = 4, _6 = 5, _7 = 6, _8 = 7, _9 = 8, T = 9, K = 12;
function bj(ids: number[], solo: number | null = null) { const b = new Purse(ids); const t = new Blackjack(1, 'blackjack', 0, solo, b, rng); return { b, t }; }
const until = (t: Blackjack, phase: string, from: number) => { let n = from; while (t.phase !== phase && n < from + 400_000) { n += 50; t.tick(n); } expect(t.phase).toBe(phase); return n; };
const toTurn = (t: Blackjack, from: number) => { let n = from; while (!t.turn && t.phase !== 'show' && n < from + 60_000) { n += 50; t.tick(n); } return n; };

describe('blackjack', () => {
  it('never sends a hand to anyone but its player, not even to people who bet on it or at the end', () => {
    const { t } = bj([1, 2, 3]);
    t.sit(1, 0); t.sit(2, 1); const st = t.stand(3); expect(st).toBe(0);
    t.act(1, { t: 'bet', seat: 0, amt: 100 }, 0); t.act(2, { t: 'bet', seat: 1, amt: 50 }, 0);
    t.act(2, { t: 'bet', seat: 0, amt: 25 }, 0); t.act(3, { t: 'bet', seat: 0, amt: 10 }, 0);
    t.rig([K, _9, _7, _6, _8, T, _5, _5, _5]);
    let n = 0; const phases = new Set<string>();
    for (; n < 900_000 && t.round === 1; n += 50) {
      if (n === 0) for (const p of [1, 2]) t.act(p, { t: 'ready' }, 0);
      t.tick(n); phases.add(t.phase);
      for (const me of [1, 2, 3, 99]) {
        const v = t.view(me, n) as any;
        v.spots.forEach((s: any) => { if (s) for (const h of s.hands) { expect('cards' in h).toBe(s.p === me); expect('total' in h).toBe(s.p === me); } });
        if (!t.holeShown && v.dealer.length > 1) expect(v.dealer[1]).toBe(-1);
      }
    }
    expect([...phases]).toEqual(expect.arrayContaining(['bet', 'deal', 'play', 'dealer', 'show']));
  });
  it('pays people who bet on another hand by how that hand ends', () => {
    const { b, t } = bj([1, 2]);
    t.sit(1, 0); t.sit(2, 1);
    t.act(1, { t: 'bet', seat: 0, amt: 100 }, 0); t.act(2, { t: 'bet', seat: 0, amt: 40 }, 0); t.act(1, { t: 'ready' }, 0);
    t.rig([K, _9, T, _8]); // player 20, dealer 17
    let n = toTurn(t, 0); expect(t.turn).toEqual({ seat: 0, hand: 0 });
    expect(() => t.act(2, { t: 'stand' }, n)).toThrow('not_turn');
    t.act(1, { t: 'stand' }, n); until(t, 'show', n);
    expect(b.chips.get(1)).toBe(1100); expect(b.chips.get(2)).toBe(1040); expect(b.play.get(2)).toBe(0);
  });
  it('lets a player play the circles of empty chairs too, each with its own bet and cards', () => {
    const { b, t } = bj([1, 2, 3]);
    t.sit(1, 0); t.sit(2, 1); t.act(1, { t: 'bet', seat: 0, amt: 100 }, 0); t.act(1, { t: 'bet', seat: 2, amt: 30 }, 0); t.act(1, { t: 'bet', seat: 4, amt: 5 }, 0); t.act(1, { t: 'bet', seat: 4, amt: 5 }, 0);
    expect(() => t.act(1, { t: 'bet', seat: 1, amt: 10 }, 0)).toThrow('no_bet_there'); expect(() => t.act(3, { t: 'bet', seat: 3, amt: 10 }, 0)).toThrow('no_bet_there');
    t.act(2, { t: 'bet', seat: 2, amt: 20 }, 0); expect(() => t.act(2, { t: 'bet', seat: 2, amt: 20, own: true }, 0)).toThrow('no_bet_there');
    expect(t.seatFree(2)).toBe(false); expect(t.seatFree(3)).toBe(true); expect(t.freeSeats()).toBe(1); expect(() => t.sit(3, 2)).toThrow('seat_taken');
    t.act(1, { t: 'ready' }, 0); t.rig([K, _9, _5, T, _8, _6, _6, _7, T]); // 18, 15 and 11 against 17; the 11 draws a ten
    let n = toTurn(t, 0); expect(t.turn).toEqual({ seat: 0, hand: 0 }); const seen = t.view(2, n) as any; for (const i of [0, 2, 4]) expect('cards' in seen.spots[i].hands[0]).toBe(false);
    t.act(1, { t: 'stand' }, n); n = toTurn(t, n); expect(t.turn).toEqual({ seat: 2, hand: 0 }); expect(() => t.act(2, { t: 'hit' }, n)).toThrow('not_turn');
    t.act(1, { t: 'stand' }, n); n = toTurn(t, n); expect(t.turn).toEqual({ seat: 4, hand: 0 }); t.act(1, { t: 'double' }, n); until(t, 'show', n);
    expect([0, 2, 4].map((i) => t.spots[i]!.hands[0]!.result)).toEqual(['win', 'lose', 'win']); expect(b.chips.get(1)).toBe(1000 + 100 - 30 + 20); expect(b.chips.get(2)).toBe(980); expect(b.play.get(1)).toBe(0);
  });
  it('stands on all of a player\'s hands when they get up, and still pays them', () => {
    const { b, t } = bj([1, 2]);
    t.sit(1, 0); t.act(1, { t: 'bet', seat: 0, amt: 10 }, 0); t.act(1, { t: 'bet', seat: 3, amt: 10 }, 0); t.act(1, { t: 'ready' }, 0); t.rig([K, _9, T, T, T, _7]);
    const n = toTurn(t, 0); t.leave(1); until(t, 'show', n); expect(b.play.get(1)).toBe(0); expect(b.chips.get(1)).toBe(1020);
  });
  it('waits for a player who is away for a moment, and lets a bot play the hand of one who stays away', () => {
    const { b, t } = bj([1, 2]); t.sit(1, 0); t.sit(2, 1); for (const p of [1, 2]) { t.act(p, { t: 'bet', seat: p - 1, amt: 100 }, 0); t.act(p, { t: 'ready' }, 0); } t.rig([_5, K, _9, _6, T, _8, T]);
    let n = toTurn(t, 0); b.away.set(1, 9000); const to = n + 100_000; for (; n < to; n += 50) t.tick(n); expect(t.turn).toEqual({ seat: 0, hand: 0 }); expect(t.spots[0]!.hands[0]!.done).toBe(false);
    b.away.clear(); b.off.add(1); expect(t.handOver(1, n)).toBe(true); const m = n; while (t.turn?.seat !== 1 && n < m + 60_000) { n += 50; t.tick(n); } t.act(2, { t: 'stand' }, n); n = until(t, 'dealer', n); expect(n).toBeGreaterThan(m); expect(t.spots[0]!.hands[0]!.cards.length).toBe(3); expect(t.pending(1)).toBe(true); until(t, 'show', n); expect(t.pending(1)).toBe(false); expect(b.chips.get(1)).toBe(1100); expect(b.play.get(1)).toBe(0);
  });
  it('has no clock: the deal, the turn and the results wait for the player, and only an idle player who holds up others is passed over', () => {
    const { t } = bj([1, 2]), run = (from: number, ms: number) => { let n = from; for (; n < from + ms; n += 200) t.tick(n); return n; }; t.sit(1, 0); t.act(1, { t: 'bet', seat: 0, amt: 10 }, 0); let n = run(0, 900_000); expect(t.phase).toBe('bet');
    t.act(1, { t: 'ready' }, n); t.rig([K, _9, _8, _8]); n = toTurn(t, n); n = run(n, 900_000); expect(t.turn).toEqual({ seat: 0, hand: 0 }); expect((t.view(1, n) as any).left).toBe(0); t.act(1, { t: 'stand' }, n); n = until(t, 'show', n); n = run(n, 900_000); expect(t.phase).toBe('show'); t.skip(1, n); n = run(n, 400); expect(t.phase).toBe('bet');
    t.sit(2, 1); for (const p of [1, 2]) t.act(p, { t: 'bet', seat: p - 1, amt: 10 }, n); t.act(1, { t: 'ready' }, n); t.rig([K, K, _9, _8, _8, _8]); n = run(n, 100_000); expect(t.phase).toBe('bet'); n = run(n, 30_000); expect(t.phase).not.toBe('bet'); n = toTurn(t, n); expect(t.turn!.seat).toBe(0); t.act(1, { t: 'stand' }, n); n = toTurn(t, n); expect(t.turn!.seat).toBe(1); n = run(n, 100_000); expect(t.turn!.seat).toBe(1); n = until(t, 'show', n);
    t.skip(1, n); n = run(n, 60_000); expect(t.phase).toBe('show'); t.skip(2, n); run(n, 400); expect(t.phase).toBe('bet');
  });
  it('refuses chips on a hand nobody has bet on, and lets the owner take the bet back with theirs', () => {
    const { b, t } = bj([1, 2]);
    t.sit(1, 0); t.sit(2, 1);
    expect(() => t.act(2, { t: 'bet', seat: 0, amt: 10 }, 0)).toThrow('no_bet_there');
    t.act(1, { t: 'bet', seat: 0, amt: 10 }, 0); t.act(2, { t: 'bet', seat: 0, amt: 10 }, 0); t.act(1, { t: 'clear' }, 0);
    expect([...b.chips.values(), ...b.play.values()]).toEqual([1000, 1000, 0, 0]);
  });
  it('pays 3:2 for blackjack, pushes against a dealer blackjack', () => {
    for (const [cards, want] of [[[A, _9, K, _7], 1150], [[A, A, K, K], 1000]] as const) {
      const { b, t } = bj([1], 1); t.sit(1);
      t.act(1, { t: 'bet', seat: 2, amt: 100 }, 0); t.act(1, { t: 'ready' }, 0); t.rig([...cards]);
      until(t, 'show', 0); expect(b.chips.get(1)).toBe(want);
    }
  });
  it('doubles and splits, and a friend\'s chips stay on the first hand', () => {
    const { b, t } = bj([1, 2]); t.sit(1, 0); t.sit(2, 1);
    t.act(1, { t: 'bet', seat: 0, amt: 100 }, 0); t.act(2, { t: 'bet', seat: 0, amt: 100 }, 0); t.act(1, { t: 'ready' }, 0);
    // 8,8 v 6 + T; split: first gets K (18), second gets 5 then doubles with 8 (21); dealer draws 5 = 21
    t.rig([_8, _6, _8, T, K, _5, _8, _5]);
    let n = toTurn(t, 0);
    t.act(1, { t: 'split' }, n); t.act(1, { t: 'stand' }, n); n = toTurn(t, n + 50);
    expect(t.turn).toEqual({ seat: 0, hand: 1 });
    t.act(1, { t: 'double' }, n); until(t, 'show', n);
    expect(t.spots[0]!.hands.map((h) => h.result)).toEqual(['lose', 'push']);
    expect(b.chips.get(1)).toBe(900); expect(b.chips.get(2)).toBe(900);
  });
  it('stands for a player who gets up', () => {
    const { b, t } = bj([1, 2]); t.sit(1, 0); t.sit(2, 1);
    t.act(1, { t: 'bet', seat: 0, amt: 10 }, 0); t.act(2, { t: 'bet', seat: 1, amt: 10 }, 0); t.act(1, { t: 'ready' }, 0); t.act(2, { t: 'ready' }, 0);
    t.rig([K, K, _9, T, _9, _8]);
    let n = toTurn(t, 0); t.leave(1); expect(t.turn).toBe(null);
    expect(() => t.sit(5, 0)).toThrow('seat_taken');
    n = toTurn(t, n); expect(t.turn!.seat).toBe(1); t.act(2, { t: 'stand' }, n);
    until(t, 'show', n); expect(b.chips.get(1)).toBe(1010); expect(b.chips.get(2)).toBe(1010);
    t.skip(2, n + 9000); until(t, 'bet', n); expect(t.seats[0]).toBe(null); t.sit(5, 0);
  });
  it('keeps every chip accounted for over thousands of random rounds', () => {
    const { b, t } = bj([1, 2, 3, 4]); for (const p of b.chips.keys()) { b.chips.set(p, 1e7); t.sit(p, p); }
    let n = 0, staked = 0, back = 0, rounds = 0;
    while (rounds < 4000 || t.phase !== 'show') {
      n += 200;
      if (t.phase === 'bet' && !t.spots.some(Boolean)) {
        rounds++;
        for (const p of [1, 2, 3, 4]) t.act(p, { t: 'bet', seat: p, amt: 10 }, n);
        t.act(1, { t: 'bet', seat: 2, amt: 5 }, n);
        for (const p of [1, 2, 3, 4]) t.act(p, { t: 'ready' }, n);
      }
      if (t.turn) {
        const h = t.spots[t.turn.seat]!.hands[t.turn.hand]!, v = (t.view(t.turn.seat, n) as any);
        const me = v.spots[t.turn.seat].hands[t.turn.hand];
        const m = v.can.split && rng(2) ? 'split' : v.can.double && me.total >= 9 && me.total <= 11 ? 'double' : me.total < 16 ? 'hit' : 'stand';
        void h; t.act(t.turn.seat, { t: m }, n);
      }
      if (t.phase === 'show') for (const p of [1, 2, 3, 4]) t.skip(p, n);
      const was = t.phase; t.tick(n);
      if (was !== 'show' && t.phase === 'show') for (const w of t.wins.values()) { staked += w.stake; back += w.back; }
      for (const [p, v] of b.play) if (v < 0) throw new Error('negative stake ' + p);
    }
    for (const p of [1, 2, 3, 4]) t.skip(p, n); until(t, 'bet', n);
    expect([...b.play.values()]).toEqual([0, 0, 0, 0]);
    expect([...b.chips.values()].reduce((a, c) => a + c, 0)).toBe(4e7 - staked + back);
    expect(back / staked).toBeGreaterThan(0.9); expect(back / staked).toBeLessThan(1.03);
  });
});

describe('roulette', () => {
  it('has the right bets, each worth 36/37', () => {
    const n = (r: RegExp) => Object.keys(RBETS).filter((k) => r.test(k)).length;
    expect([n(/^n/), n(/^s/), n(/^t/), n(/^c\d/), n(/^l\d/), n(/^col/), n(/^doz/)]).toEqual([37, 60, 12, 22, 11, 3, 3]);
    for (const b of Object.values(RBETS)) { expect((b.pay + 1) * b.nums.length).toBe(36); expect(new Set(b.nums).size).toBe(b.nums.length); }
    for (const [k, b] of Object.entries(RBETS)) expect(betAt(b.u, b.v), k).toBe(k);
  });
  it('hides the number until betting is closed and pays it', () => {
    const b = new Purse([1, 2]); const t = new Roulette(1, 'roulette', 0, null, b, () => 17); t.sit(1); t.sit(2);
    t.act(1, { t: 'bet', spot: 'n17', amt: 10 }, 0); t.act(2, { t: 'bet', spot: 'red', amt: 10 }, 0);
    expect((t.view(1, 0) as any).result).toBe(null);
    expect(() => t.act(1, { t: 'bet', spot: 'constructor', amt: 10 }, 0)).toThrow('bad_bet');
    expect(() => t.act(1, { t: 'bet', spot: 'n1', amt: -10 }, 0)).toThrow('bad_amount');
    t.tick(900_000); expect(t.phase).toBe('bet'); t.act(1, { t: 'ready' }, 900_000); t.tick(1_000_000); expect(t.phase).toBe('bet'); t.tick(1_020_000); expect(t.phase).toBe('spin'); // no clock, except for somebody who keeps others waiting expect(() => t.act(1, { t: 'bet', spot: 'n17', amt: 10 }, 0)).toThrow('closed');
    t.tick(1_040_000); expect(b.chips.get(1)).toBe(1350); expect(b.chips.get(2)).toBe(990); expect(t.phase).toBe('show'); t.skip(1, 1_041_000); t.tick(1_100_000); expect(t.phase).toBe('show'); t.skip(2, 1_100_000); t.tick(1_100_050); expect(t.phase).toBe('bet');
  });
});
describe('wheel of fortune', () => {
  it('has 54 slices, and pays the symbol', () => {
    expect(SLICES.length).toBe(54); expect(SYMBOLS.map((s) => SLICES.filter((x) => x === s).length)).toEqual([24, 15, 7, 4, 2, 1, 1]);
    const i = SLICES.indexOf('20'), b = new Purse([1]); const t = new FortuneWheel(1, 'wheel', 0, 1, b, () => i); t.sit(1);
    t.act(1, { t: 'bet', spot: '20', amt: 10 }, 0); t.tick(99_000); expect(t.phase).toBe('bet'); // alone: waits for the player
    t.act(1, { t: 'ready' }, 0); t.tick(99_000); t.tick(199_000); expect(b.chips.get(1)).toBe(990 + 210); t.tick(9_000_000); expect(t.phase).toBe('show'); t.skip(1, 9_000_000); t.tick(9_000_050); expect(t.phase).toBe('bet'); expect(PAYS['20']).toBe(20);
  });
});
describe('81x on crash', () => {
  const at = (point: number) => { const u = 1 - 0.97 / (point + 0.004); return () => Math.floor(u * 2 ** 40); };
  it('climbs to 81 and no further', () => { expect(multAt(0)).toBe(1); expect(multAt(timeOf(2) + 1)).toBe(2); expect(multAt(1e9)).toBe(81); expect(crashFrom(0.9999999)).toBe(81); expect(crashFrom(0)).toBe(1); });
  it('returns about 97% at any target', () => { for (const x of [1.5, 5, 81]) { let s = 0; const N = 400_000; for (let i = 0; i < N; i++) if (crashFrom((i + 0.5) / N) >= x) s += x; expect(s / N).toBeCloseTo(0.97, 1); } });
  it('pays who got out in time, hides the end, takes the rest', () => {
    const b = new Purse([1, 2, 3]); const t = new Crash(1, 'crash', 0, null, b, at(3)); for (const p of [1, 2, 3]) t.sit(p);
    t.act(1, { t: 'bet', amt: 100 }, 0); t.act(2, { t: 'bet', amt: 100, auto: 2.5 }, 0); t.act(3, { t: 'bet', amt: 100 }, 0);
    t.tick(9_999); expect(t.phase).toBe('bet'); for (const p of [1, 2, 3]) t.act(p, { t: 'ready' }, 9_999); t.tick(10_000); expect(t.phase).toBe('fly'); expect((t.view(1, 10_001) as any).end).toBe(null); expect(JSON.stringify(t.view(1, 10_001))).not.toContain('"point"');
    t.act(1, { t: 'cash' }, 10_000 + timeOf(2) + 1);
    expect(() => t.act(3, { t: 'cash' }, 10_000 + timeOf(3) + 5)).toThrow('too_late');
    t.tick(10_000 + timeOf(3) + 60);
    expect([...b.chips.values()]).toEqual([1100, 1150, 900]); expect((t.view(1, 0) as any).end).toBe(3); t.tick(110_000); expect(t.phase).toBe('show'); for (const p of [1, 2, 3]) t.skip(p, 110_000); t.tick(110_050); expect(t.phase).toBe('bet');
  });
  it('pays everyone 81 times when it reaches the top', () => {
    const b = new Purse([1], 20_000); const t = new Crash(1, 'crash', 0, 1, b, () => 2 ** 40 - 1); t.sit(1);
    t.act(1, { t: 'bet', amt: 10_000 }, 0); t.act(1, { t: 'ready' }, 0); t.tick(0); t.tick(60_000); expect(b.chips.get(1)).toBe(10_000 + 810_000);
  });
  it('lets a bet fly as far as its size allows, and pays it there', () => {
    const L: [number, number][] = [[5, 16], [495, 16], [500, 36], [4995, 36], [5000, 62], [9995, 62], [10_000, 81], [50_000, 81]];
    for (const [amt, x] of L) for (const auto of [0, 80.5]) { const b = new Purse([1], 100_000); const t = new Crash(1, 'crash', 0, 1, b, () => 2 ** 40 - 1); t.sit(1); t.act(1, { t: 'bet', amt, auto }, 0); t.act(1, { t: 'ready' }, 0); for (let n = 0; n < 60_000 && (t.phase as string) !== 'show'; n += 60) t.tick(n); expect(b.chips.get(1), `${amt} ${auto}`).toBe(100_000 - amt + Math.floor(amt * (auto ? Math.min(auto, x) : x) + 1e-6)); }
    const b = new Purse([1], 2_000_000), t = new Crash(1, 'crash', 0, 1, b, at(50)); t.sit(1); t.act(1, { t: 'bet', amt: 100 }, 0); t.act(1, { t: 'bet', amt: 400 }, 0); t.act(1, { t: 'ready' }, 0); t.tick(0); expect(() => t.act(1, { t: 'bet', amt: 5 }, 1)).toThrow('closed'); t.act(1, { t: 'cash' }, timeOf(40)); expect(b.chips.get(1)).toBe(2_000_000 - 500 + 500 * 36); // not above the end of its size, even when the click comes late
    const c = new Crash(1, 'crash', 0, 1, b, at(50)); c.sit(1); expect(() => c.act(1, { t: 'bet', amt: 1_000_005 }, 0)).toThrow('bad_amount'); c.act(1, { t: 'bet', amt: 1_000_000 }, 0); expect(() => c.act(1, { t: 'bet', amt: 5 }, 0)).toThrow('max_fly');
  });
  it('takes the chips out when the player gets up in flight', () => {
    const b = new Purse([1]); const t = new Crash(1, 'crash', 0, null, b, at(50)); t.sit(1);
    t.act(1, { t: 'bet', amt: 100 }, 0); t.act(1, { t: 'ready' }, 0); t.tick(10_000); t.leave(1, 10_000 + timeOf(4) + 1); expect(b.chips.get(1)).toBe(1300);
  });
});
