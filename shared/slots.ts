export type SlotSym = 'cherry' | 'lemon' | 'bell' | 'bar' | 'seven' | 'logo';
/** The same 22 stops on each of the three reels. */
export const STRIP: SlotSym[] = ['logo', 'cherry', 'lemon', 'bell', 'cherry', 'bar', 'lemon', 'seven', 'cherry', 'bell', 'lemon', 'bar', 'seven', 'cherry', 'bell', 'lemon', 'bar', 'cherry', 'seven', 'lemon', 'bell', 'bar'];
/** Three in a row on the middle line bring back this many times the bet. */
export const SLOT_PAYS: Record<SlotSym, number> = { logo: 810, seven: 81, bar: 35, bell: 20, lemon: 10, cherry: 9 };
/** Exactly two cherries, anywhere on the line, give the bet back. */
export const TWO_CHERRIES = 1;
export const SLOT_MAX = 1000;
export const SPIN_MS = 3600;
export function slotReturns(stops: number[]): number {
  const s = stops.map((i) => STRIP[i]!);
  if (s[0] === s[1] && s[1] === s[2]) return SLOT_PAYS[s[0]!];
  return s.filter((x) => x === 'cherry').length === 2 ? TWO_CHERRIES : 0;
}
