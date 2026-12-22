import { rankOf, suitOf } from './cards.ts';
export const SB = 25, BB = 50, MAX_STACK = 10_000;
/** 0 high card ... 8 straight flush (a royal flush is the best of them). */
export const HAND_NAMES = ['קלף גבוה', 'זוג', 'שני זוגות', 'שלישייה', 'סטרייט', 'פלאש', 'פול האוס', 'רביעייה', 'סטרייט פלאש'];
const high = (c: number) => (rankOf(c) === 0 ? 14 : rankOf(c) + 1);
/** The top card of a straight in a set of ranks (bit r for rank r, 2..14), or 0. The ace also counts as one. */
function straight(m: number) { if (m & (1 << 14)) m |= 2; for (let t = 14; t >= 5; t--) if (((m >> (t - 4)) & 31) === 31) return t; return 0; }
/** Strength of the best five of up to seven cards. A bigger number wins; equal numbers split. */
export function score(cards: number[]): number {
  const n = new Array<number>(15).fill(0), suits = [0, 0, 0, 0], sm = [0, 0, 0, 0]; let m = 0;
  for (const c of cards) { const r = high(c), s = suitOf(c); n[r]!++; suits[s]!++; sm[s]! |= 1 << r; m |= 1 << r; }
  const pack = (cat: number, ...k: number[]) => { let v = cat; for (let i = 0; i < 5; i++) v = v * 15 + (k[i] ?? 0); return v; };
  const tops = (mask: number, k: number, not: number[] = []) => { const o: number[] = []; for (let r = 14; r >= 2 && o.length < k; r--) if (mask & (1 << r) && !not.includes(r)) o.push(r); return o; };
  const f = suits.findIndex((x) => x >= 5);
  if (f >= 0) { const t = straight(sm[f]!); if (t) return pack(8, t); }
  const quad: number[] = [], trip: number[] = [], pair: number[] = [];
  for (let r = 14; r >= 2; r--) if (n[r] === 4) quad.push(r); else if (n[r] === 3) trip.push(r); else if (n[r] === 2) pair.push(r);
  if (quad.length) return pack(7, quad[0]!, ...tops(m, 1, [quad[0]!]));
  if (trip.length && (trip.length > 1 || pair.length)) return pack(6, trip[0]!, Math.max(trip[1] ?? 0, pair[0] ?? 0));
  if (f >= 0) return pack(5, ...tops(sm[f]!, 5));
  const t = straight(m); if (t) return pack(4, t);
  if (trip.length) return pack(3, trip[0]!, ...tops(m, 2, [trip[0]!]));
  if (pair.length > 1) return pack(2, pair[0]!, pair[1]!, ...tops(m, 1, [pair[0]!, pair[1]!]));
  if (pair.length) return pack(1, pair[0]!, ...tops(m, 3, [pair[0]!]));
  return pack(0, ...tops(m, 5));
}
export const category = (s: number) => Math.floor(s / 15 ** 5);
