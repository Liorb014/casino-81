import type { Game } from '../shared/layout.ts';
/** Everything this player has put down in the current round: every spot, every hand, doubles, splits and chips on other people's hands. */
export function staked(g: Game, S: any, me: number, seat: number): number {
  if (!S) return 0; const mine = (L: any[], k: number) => (L ?? []).reduce((a: number, x: any) => a + (x[0] === me ? x[k] : 0), 0);
  const n = g === 'blackjack' ? S.spots.reduce((a: number, s: any) => a + (s ? s.hands.reduce((b: number, h: any) => b + (s.p === me ? h.bet : 0) + mine(h.backs, 1), 0) : 0), 0)
    : g === 'poker' ? (S.phase === 'wait' ? 0 : S.seats.find((q: any) => q?.p === me)?.put ?? 0)
    : g === 'slots' ? (S.m[seat]?.p === me ? S.m[seat].bet : 0)
    : g === 'crash' ? mine(S.bets, 1) : mine(S.bets, 2);
  return n || (S.phase === 'show' ? mine(S.wins, 1) : 0);
}
