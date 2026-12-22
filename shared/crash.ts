/** "81x on crash": the multiplier climbs from 1.00 and never goes past this. */
export const MAX_X = 81;
/** The bigger the bet, the further it can fly: from this many chips, up to this multiplier. There the bet is paid by itself. */
export const TIERS: [number, number][] = [[5, 16], [500, 36], [5000, 62], [10_000, 81]];
export const capOf = (bet: number) => TIERS.reduce((a, [from, x]) => (bet >= from ? x : a), TIERS[0]![1]);
/** The most chips on one flight. */
export const CRASH_BET = 1_000_000;
const K = 0.12;
/** Multiplier after this many milliseconds in the air, cut to two digits. */
export const multAt = (ms: number) => Math.min(MAX_X, Math.floor(Math.exp((K * Math.max(0, ms)) / 1000) * 100 + 1e-6) / 100);
/** When the multiplier first shows m. */
export const timeOf = (m: number) => (Math.log(Math.max(1, m)) / K) * 1000;
/** u is uniform in [0,1). One round in about 33 ends at once; the rest give a 97% return at any target. */
export const crashFrom = (u: number) => Math.min(MAX_X, Math.max(1, Math.floor((0.97 / (1 - u)) * 100) / 100));
