/** Who is in the casino now, for the owner: a line in the log, which only the owner can read, whenever it changes, and the same numbers, never the names, at /api/stats for whoever has the key. */
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Casino } from './casino.ts';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET', 'access-control-allow-headers': 'Authorization', 'access-control-max-age': '600' };
const HERE_MS = 75_000, HERE_MAX = 5_000;
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
/** 'off' without STATS_KEY (the address then answers 404), 'wrong' for any other key. */
export function keyCheck(authorization: string | undefined, key = process.env['STATS_KEY']?.trim()): 'off' | 'wrong' | 'ok' {
  if (!key) return 'off'; const given = /^bearer /i.test(authorization ?? '') ? authorization!.slice(7).trim() : '', h = (s: string) => createHash('sha256').update(s).digest(); return timingSafeEqual(h(given), h(key)) ? 'ok' : 'wrong';
}
function memory() {
  const read = (...f: string[]) => { for (const x of f) try { const v = readFileSync(x, 'utf8').trim(); if (/^\d+$/.test(v) && Number(v) < 2 ** 50) return Number(v); } catch { /* not this kind of machine */ } return null; }, mb = (b: number) => Math.round(b / 1048576);
  const used = read('/sys/fs/cgroup/memory.current', '/sys/fs/cgroup/memory/memory.usage_in_bytes'), limit = read('/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes'); return { memoryMb: mb(used ?? process.memoryUsage().rss), memoryLimitMb: limit === null ? null : mb(limit) };
}

/** Names for the log, as a JSON list, 50 at most. Quotes in a name are escaped, and so is everything invisible (line breaks, right-to-left marks), so no name can break the line or look like another part of it. */
export const logNames = (names: string[]) => JSON.stringify(names.slice(0, 50)).replace(/(?! )[\p{C}\p{Z}]/gu, (c) => [...Array(c.length).keys()].map((i) => '\\u' + c.charCodeAt(i).toString(16).padStart(4, '0')).join(''));

const digest = (s: string) => createHash('sha256').update(s).digest('hex');
/** Without a key of its own, this server asks OilToFly, which has it (STATS_FROM), whether a key is the owner's, and remembers the answer for a while. Nothing is stored but a hash in memory. */
export class Gate {
  private known = new Map<string, { ok: boolean; until: number }>(); private asked: number[] = [];
  constructor(private from: string, private ask: (url: string, authorization: string) => Promise<number> = async (u, a) => (await fetch(u, { headers: { authorization: a }, redirect: 'error', signal: AbortSignal.timeout(20_000) })).status) {}
  async check(authorization: string | undefined): Promise<'wrong' | 'ok' | 'later'> {
    const key = /^bearer /i.test(authorization ?? '') ? authorization!.slice(7).trim() : ''; if (!key || key.length > 200 || /[^\x21-\x7e]/.test(key)) return 'wrong';
    const h = digest(key), now = Date.now(), k = this.known.get(h); if (k && k.until > now) return k.ok ? 'ok' : 'wrong';
    this.asked = this.asked.filter((t) => t > now - 60_000); if (this.asked.length >= 10) return 'later'; this.asked.push(now); // guessing keys here can't be used to flood the other server
    try { const st = await this.ask(this.from, 'Bearer ' + key); if (st !== 200 && st !== 401 && st !== 403) return 'later'; if (this.known.size > 200) this.known.clear(); this.known.set(h, { ok: st === 200, until: now + (st === 200 ? 600_000 : 60_000) }); return st === 200 ? 'ok' : 'wrong'; } catch { return 'later'; }
  }
}

export class Stats {
  private last = 'rooms=0 players=0'; private lastPlayerAt: number | null = null; private readonly startedAt = Date.now(); private here = new Map<string, number>();
  constructor(private casino: Casino, private gate: Gate | null = process.env['STATS_FROM'] || process.env['RENDER'] ? new Gate(process.env['STATS_FROM'] ?? 'https://oiltofly-qgyt.onrender.com/stats') : null) {}
  /** Players: signed in and connected. Rooms: tables with at least one of them. Bots: rounds a bot is finishing for somebody who left. Visitors: people at the sign-in page. */
  now() {
    let players = 0, bots = 0; const rooms = new Set<number>(); for (const p of this.casino.players.values()) { if (p.bot >= 0) bots++; if (!p.conn) continue; players++; if (p.table) rooms.add(p.table.id); }
    const since = Date.now() - HERE_MS; for (const [id, at] of this.here) if (at < since) this.here.delete(id); if (players) this.lastPlayerAt = Date.now(); return { rooms: rooms.size, players, bots, visitors: this.here.size };
  }
  /** The sign-in pages open now, by their random ids, and when each last said so. */
  openPages(): ReadonlyMap<string, number> { this.now(); return this.here; }
  /** Writes `[stats] rooms=N players=M names=["Ann","Ben"]` when a number or a name changed since the last line. */
  log(write: (line: string) => void = console.log) {
    const { rooms, players } = this.now(), names = [...this.casino.players.values()].filter((p) => p.conn).map((p) => p.name).sort(), now = `rooms=${rooms} players=${players}` + (players ? ` names=${logNames(names)}` : ''); if (now === this.last) return false; this.last = now; write(`[stats] ${now}`); return true;
  }
  /** A page at the sign-in form says it is open, or that it has gone in. Only a random id. */
  visitor(id: unknown, gone: boolean) { if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) return false; if (gone) this.here.delete(id); else if (this.here.has(id) || this.here.size < HERE_MAX) this.here.set(id, Date.now()); return true; }
  async answer(method: string | undefined, authorization: string | undefined): Promise<{ status: number; headers: Record<string, string>; body?: string }> {
    let c: 'off' | 'wrong' | 'ok' | 'later' = keyCheck(authorization); if (c === 'off' && this.gate) c = method === 'GET' ? await this.gate.check(authorization) : 'wrong'; const headers: Record<string, string> = { ...CORS, 'cache-control': 'no-store' }; if (c === 'off') return { status: 404, headers }; if (method === 'OPTIONS') return { status: 204, headers }; if (method !== 'GET') return { status: 405, headers };
    if (c === 'later') return { status: 503, headers: { ...headers, 'retry-after': '20' } };
    if (c === 'wrong') return { status: 401, headers: { ...headers, 'www-authenticate': 'Bearer', 'content-type': 'text/plain' }, body: 'Wrong key' };
    const n = this.now(); return { status: 200, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ game: 'Casino 81', ...n, ...memory(), lastPlayerAt: iso(this.lastPlayerAt), startedAt: iso(this.startedAt) }) };
  }
}
