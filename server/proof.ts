/**
 * This server doesn't hold the owner's key, so it shows OilToFly in another way that the entries it sends (entries.ts)
 * are its own: each time with a fresh proof that only this casino can make. OilToFly asks back at the casino's own
 * address, GET /api/entry-proof?proof=…, whether the proof is real. The key behind it comes from DATABASE_URL, which
 * never leaves the server and is the same for the old and the new version during a deploy.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const GOOD_FOR_MS = 5 * 60_000;
const key = createHash('sha256').update(`casino-81 entry proof 1 ${process.env['DATABASE_URL'] || randomBytes(32).toString('hex')}`).digest();
const sign = (at: string) => createHmac('sha256', key).update(at).digest('base64url');

export function makeProof(now = Date.now()): string {
  const at = now.toString(36);
  return `${at}.${sign(at)}`;
}

export function isOurProof(proof: string | null, now = Date.now()): boolean {
  const m = /^([0-9a-z]{6,12})\.([\w-]{43})$/.exec(proof ?? '');
  if (!m || !timingSafeEqual(Buffer.from(m[2]!), Buffer.from(sign(m[1]!)))) return false;
  return Math.abs(now - parseInt(m[1]!, 36)) <= GOOD_FOR_MS;
}
