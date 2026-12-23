/** How many are in the casino now, for the owner: a line in the log whenever it changes, and the same numbers at /api/stats for whoever has the key. Counts only, never a name. */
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

export class Stats {
  private last = 'rooms=0 players=0'; private lastPlayerAt: number | null = null; private readonly startedAt = Date.now(); private here = new Map<string, number>();
  constructor(private casino: Casino) {}
  /** Players: signed in and connected. Rooms: tables with at least one of them. Bots: rounds a bot is finishing for somebody who left. Visitors: people at the sign-in page. */
  now() {
    let players = 0, bots = 0; const rooms = new Set<number>(); for (const p of this.casino.players.values()) { if (p.bot >= 0) bots++; if (!p.conn) continue; players++; if (p.table) rooms.add(p.table.id); }
    const since = Date.now() - HERE_MS; for (const [id, at] of this.here) if (at < since) this.here.delete(id); if (players) this.lastPlayerAt = Date.now(); return { rooms: rooms.size, players, bots, visitors: this.here.size };
  }
  /** Writes "[stats] rooms=N players=M" when either number changed since the last line. */
  log(write: (line: string) => void = console.log) { const { rooms, players } = this.now(), now = `rooms=${rooms} players=${players}`; if (now === this.last) return false; this.last = now; write(`[stats] ${now}`); return true; }
  /** A page at the sign-in form says it is open, or that it has gone in. Only a random id. */
  visitor(id: unknown, gone: boolean) { if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) return false; if (gone) this.here.delete(id); else if (this.here.has(id) || this.here.size < HERE_MAX) this.here.set(id, Date.now()); return true; }
  answer(method: string | undefined, authorization: string | undefined): { status: number; headers: Record<string, string>; body?: string } {
    const c = keyCheck(authorization), headers: Record<string, string> = { ...CORS, 'cache-control': 'no-store' }; if (c === 'off') return { status: 404, headers }; if (method === 'OPTIONS') return { status: 204, headers }; if (method !== 'GET') return { status: 405, headers };
    if (c === 'wrong') return { status: 401, headers: { ...headers, 'www-authenticate': 'Bearer', 'content-type': 'text/plain' }, body: 'Wrong key' };
    const n = this.now(); return { status: 200, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ game: 'Casino 81', ...n, ...memory(), lastPlayerAt: iso(this.lastPlayerAt), startedAt: iso(this.startedAt) }) };
  }
}
