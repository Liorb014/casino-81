/** A card is 0..51: rank = c % 13 (0 = ace, 12 = king), suit = floor(c / 13): spades, hearts, diamonds, clubs. */
export const rankOf = (c: number) => c % 13;
export const suitOf = (c: number) => Math.floor(c / 13);
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['♠', '♥', '♦', '♣'];
export const pointsOf = (c: number) => (rankOf(c) === 0 ? 11 : Math.min(10, rankOf(c) + 1));

export function total(cards: number[]): { total: number; soft: boolean } {
  let t = 0, aces = 0;
  for (const c of cards) { t += pointsOf(c); if (rankOf(c) === 0) aces++; }
  while (t > 21 && aces > 0) { t -= 10; aces--; }
  return { total: t, soft: aces > 0 };
}
export const isBlackjack = (cards: number[]) => cards.length === 2 && total(cards).total === 21;
