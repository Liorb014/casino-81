import { describe, expect, it } from 'vitest';
import { category, score } from '../shared/poker.ts';
import { SLOT_PAYS, STRIP, slotReturns } from '../shared/slots.ts';
import { GAMES, SEATS, fromWing, inWing, tablePose, toWorld, walkPath, walkable, wingLength, type Game } from '../shared/layout.ts';
import { Poker } from '../server/tables/poker.ts';
import { Slots } from '../server/tables/slots.ts';
import { Purse, rng } from './helpers.ts';

// "As Kh" -> card numbers. Suits: s h d c.
const C = (t: string) => t.split(' ').map((x) => 'A23456789TJQK'.indexOf(x[0]!) + 13 * 'shdc'.indexOf(x[1]!));
const make = (chips: number[], solo: number | null = null) => { const ids = chips.map((_, i) => i + 1), b = new Purse(ids); chips.forEach((c, i) => b.chips.set(i + 1, c)); const t = new Poker(1, 'poker', 0, solo, b, rng); ids.forEach((p) => t.sit(p, p - 1)); return { b, t }; };
const run = (t: Poker, n: number, stop: () => boolean) => { const end = n + 600_000; while (!stop() && n < end) { n += 50; if (t.phase === 'wait') for (const p of t.seats) if (p && !t.out.has(p) && !t.ready.has(p)) t.act(p, { t: 'ready' }, n); t.tick(n); } expect(stop()).toBe(true); return n; };
const who = (t: Poker) => t.hand[t.turn]?.pid ?? -1;

describe('poker hands', () => {
  it('orders the hands', () => {
    const L = ['2s 7h 9d Jc Ks 4h 3d', '2s 2h 9d Jc Ks 4h 7d', '2s 2h 9d 9c Ks 4h 7d', '2s 2h 2d Jc Ks 4h 7d', 'As 2h 3d 4c 5s Kh Kd', '2s 7s 9s Js Ks 4h 3d', '2s 2h 2d Jc Js 4h 7d', '2s 2h 2d 2c Ks 4h 7d', 'As 2s 3s 4s 5s Kh Kd', 'As Ks Qs Js Ts 2h 3d'].map((x) => score(C(x)));
    expect([...L].sort((a, b) => a - b)).toEqual(L); expect(L.map(category)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 8]);
    expect(score(C('Ah Kd Qs Jc 9h 2d 3c'))).toBe(score(C('As Kh Qd Js 9c 3d 2h'))); // suits don't matter, nor do the sixth and seventh cards
    expect(score(C('As Ah Kd Kc Qs Qh 2d'))).toBeGreaterThan(score(C('As Ah Kd Kc Js Jh 2d'))); expect(score(C('2h 3h 4h 5h 6h As Ad'))).toBeGreaterThan(score(C('Ah 2h 3h 4h 5h Ks Kd')));
  });
});
describe('poker table', () => {
  it('plays a hand, hides the cards until hands are compared, and moves the pot', () => {
    const { b, t } = make([1000, 1000, 1000]); let n = run(t, 0, () => t.phase === 'pre');
    // button is seat 0; the small blind (seat 1) gets the first card
    expect(t.hand.map((p) => p.put)).toEqual([0, 25, 50]);
    n = run(t, n, () => t.turn >= 0); expect(who(t)).toBe(1);
    for (const me of [1, 2, 3, 99]) (t.view(me, n) as any).seats.forEach((s: any) => { if (s) expect('cards' in s).toBe(s.p === me); });
    expect(() => t.act(2, { t: 'call' }, n)).toThrow('not_turn'); expect(() => t.act(1, { t: 'raise', to: 60 }, n)).toThrow('min_raise'); expect(() => t.act(1, { t: 'check' }, n)).toThrow('not_now');
    t.act(1, { t: 'raise', to: 150 }, n); n = run(t, n, () => who(t) === 2); t.act(2, { t: 'fold' }, n); n = run(t, n, () => who(t) === 3); t.act(3, { t: 'call' }, n);
    n = run(t, n, () => t.phase === 'flop' && t.turn >= 0); expect(t.board.length).toBe(3); expect(who(t)).toBe(3);
    t.act(3, { t: 'check' }, n); n = run(t, n, () => who(t) === 1); t.act(1, { t: 'raise', to: 200 }, n); n = run(t, n, () => who(t) === 3); t.act(3, { t: 'fold' }, n);
    n = run(t, n, () => t.phase === 'show'); expect(t.shown).toBe(false); for (const s of (t.view(3, n) as any).seats) if (s && s.p !== 3) expect(s.cards).toBeUndefined();
    expect([...b.chips.values()]).toEqual([1175, 975, 850]); expect([...b.play.values()]).toEqual([0, 0, 0]);
  });
  it('pays side pots by what each player put in', () => {
    const { b, t } = make([100, 300, 1000]);
    // order of dealing: seat 1, seat 2, seat 0
    t.rig(C('Kh Qh Ah Kd Qd Ad 2c 7s 9c 3s 4d')); let n = run(t, 0, () => t.turn >= 0);
    t.act(1, { t: 'raise', to: 100 }, n); n = run(t, n, () => who(t) === 2); t.act(2, { t: 'raise', to: 300 }, n); n = run(t, n, () => who(t) === 3); t.act(3, { t: 'call' }, n);
    n = run(t, n, () => t.phase === 'show'); expect(t.shown).toBe(true); expect(t.board.length).toBe(5);
    expect([...b.chips.values()]).toEqual([300, 400, 700]); // aces take 300, kings the 400 on the side
    expect((t.view(99, n) as any).seats[0].cards).toEqual(C('Ah Ad'));
  });
  it('has no clock: the hand, the turn and the results wait, and only an idle player who holds up others is passed over', () => {
    const idle = (t: Poker, n: number, ms: number) => { for (const e = n + ms; n < e; n += 200) t.tick(n); return n; };
    const { t } = make([1000], 1); let n = idle(t, 0, 900_000); expect(t.phase).toBe('wait'); t.act(1, { t: 'ready' }, n); n = run(t, n, () => who(t) === 1); n = idle(t, n, 900_000); expect(who(t)).toBe(1); expect((t.view(1, n) as any).left).toBe(0);
    t.act(1, { t: 'fold' }, n); n = run(t, n, () => t.phase === 'show'); n = idle(t, n, 900_000); expect(t.phase).toBe('show'); t.skip(1, n); n = idle(t, n, 600); expect(t.phase).toBe('pre'); // straight into the next hand
    const { t: u } = make([1000, 1000]); n = idle(u, 0, 900_000); expect(u.phase).toBe('wait'); u.act(1, { t: 'ready' }, n); n = idle(u, n, 100_000); expect(u.phase).toBe('wait'); expect(u.out.size).toBe(0); u.act(2, { t: 'ready' }, n); n = run(u, n, () => u.turn >= 0); const p = who(u); n = idle(u, n, 100_000); expect(who(u)).toBe(p); n = idle(u, n, 30_000); expect(u.out.has(p)).toBe(true);
  });
  it('sits out a player who runs out of time, and folds one who gets up', () => {
    const { t } = make([1000, 1000]); let n = run(t, 0, () => t.turn >= 0); const p = who(t); n = run(t, n, () => t.phase === 'show'); expect(t.out.has(p)).toBe(true);
    for (const x of [1, 2]) t.skip(x, n); n = run(t, n, () => t.phase === 'wait'); for (let i = 0; i < 400; i++) t.tick((n += 50)); expect(t.phase).toBe('wait'); t.act(p, { t: 'ready' }, n);
    n = run(t, n, () => t.turn >= 0); const q = who(t) === 1 ? 2 : 1; t.leave(q, n); n = run(t, n, () => t.phase === 'show'); expect(t.wins.get(q)!.back).toBe(0);
  });
  it('never makes or loses a chip in thousands of random hands, alone against the dealer or with others', () => {
    for (const solo of [null, 1]) {
      const { b, t } = make(solo ? [50_000] : [3000, 5000, 800, 12_000, 2500, 9000], solo); let n = 0, hands = 0, house = 0, last = 0; const total = [...b.chips.values()].reduce((a, c) => a + c, 0), N = solo ? 400 : 2500;
      while (hands < N) {
        n += 400; if (t.phase === 'show') for (const p of b.chips.keys()) t.skip(p, n); const was = t.phase; t.tick(n);
        if (was !== 'show' && t.phase === 'show') { hands++; const s = [...t.wins.values()]; house += s.reduce((a, w) => a + w.stake - w.back, 0); expect(t.board.length === 0 || t.board.length >= 3).toBe(true); expect(new Set([...t.board, ...t.hand.flatMap((p) => p.cards)]).size).toBe(t.board.length + t.hand.length * 2); }
        if (t.phase === 'wait') { if (solo && b.chips.get(1)! < 100) { b.chips.set(1, b.chips.get(1)! + 5000); house -= 5000; } for (const p of b.chips.keys()) t.act(p, { t: 'ready' }, n); if (!solo && [...b.chips.values()].filter((c) => c >= 50).length < 3) break; }
        const p = t.hand[t.turn]; if (p && p.pid > 0 && t.phase !== 'show') { const v = (t.view(p.pid, n) as any).can, r = rng(10); t.act(p.pid, r < 2 && v.max > t.cur ? { t: 'raise', to: r ? v.min : v.max } : v.call ? { t: r > 7 ? 'fold' : 'call' } : { t: 'check' }, n); last = n; }
        if (n - last > 400_000) throw new Error('stuck in ' + t.phase);
      }
      for (const p of b.chips.keys()) t.skip(p, n); n = run(t, n, () => t.phase === 'wait'); expect([...b.chips.values()].reduce((a, c) => a + c, 0)).toBe(total - house); if (!solo) expect(house).toBe(0); expect([...b.play.values()].every((v) => v === 0)).toBe(true);
    }
  });
});
describe('slots', () => {
  it('returns about 95% over every combination', () => {
    let s = 0; const n = STRIP.length; expect(n).toBe(22); for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) for (let d = 0; d < n; d++) s += slotReturns([a, c, d]);
    expect(s / n ** 3).toBeGreaterThan(0.94); expect(s / n ** 3).toBeLessThan(0.97); expect(slotReturns([0, 0, 0])).toBe(SLOT_PAYS.logo);
  });
  it('spins each machine by itself and pays only when the reels stop', () => {
    const b = new Purse([1, 2]), t = new Slots(1, 'slots', 0, null, b, () => 0); t.sit(1, 0); t.sit(2, 3);
    t.act(1, { t: 'spin', amt: 5 }, 0); expect(() => t.act(1, { t: 'spin', amt: 5 }, 100)).toThrow('not_now'); expect(() => t.act(2, { t: 'spin', amt: 5000 }, 0)).toThrow('slot_max');
    expect((t.view(2, 100) as any).m[0].back).toBe(null); expect(b.chips.get(1)).toBe(995); t.leave(1); t.tick(4000); expect(b.chips.get(1)).toBe(995 + 4050); t.act(2, { t: 'spin', amt: 5 }, 4000);
  });
});
describe('the building', () => {
  const places = Object.fromEntries(GAMES.map((g) => [g, 12])) as Record<Game, number>;
  it('keeps every seat inside its own wing and clear of the others', () => {
    const all: { x: number; z: number; k: string }[] = [];
    for (const g of GAMES) for (let i = 0; i < 12; i++) { const p = tablePose(g, i); SEATS[g].forEach((s, k) => { const w = toWorld(p, s.x, s.z), a = inWing(g, w.x, w.z); expect(a.along).toBeGreaterThan(0.3); expect(a.along).toBeLessThan(wingLength(g, 12)); expect(Math.abs(a.lat)).toBeLessThan(8.4); expect(Math.abs(a.lat)).toBeGreaterThan(2.2); all.push({ x: w.x, z: w.z, k: g + i + '.' + k }); }); }
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(all[i]!.x - all[j]!.x, all[i]!.z - all[j]!.z) < 0.55) throw new Error(all[i]!.k + ' touches ' + all[j]!.k);
  });
  it('has walking room between every two wings, and paths that keep away from the middle', () => {
    for (const g of GAMES) { const e = fromWing(g, 6, 0); expect(walkable(e.x, e.z, places)).toBe(true); for (const h of GAMES) { const f = fromWing(h, 5, 0), pts = [f, ...walkPath({ ...f, ry: 0 }, g, 5, SEATS[g][0]!)]; for (let i = 1; i < pts.length - 1; i++) for (let k = 0; k <= 20; k++) { const x = pts[i - 1]!.x + (pts[i]!.x - pts[i - 1]!.x) * (k / 20), z = pts[i - 1]!.z + (pts[i]!.z - pts[i - 1]!.z) * (k / 20); if (!walkable(x, z, places)) throw new Error(`${h} to ${g} at ${x.toFixed(1)},${z.toFixed(1)}`); } } }
  });
});
