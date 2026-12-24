import { createHash } from 'node:crypto';
import { EntryLog, type EntryLogOptions } from './entries.ts';
import { loadingFiles } from './loading.ts';
import { isOurProof, makeProof } from './proof.ts';
import { Stats } from './stats.ts';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { Auth, AuthError, REMEMBER_MS } from './auth.ts';
import { Casino, type Conn, type Player } from './casino.ts';
import type { Store } from './store.ts';
import type { Rng } from './tables/base.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.apk': 'application/vnd.android.package-archive',
};
const COOKIE = 'sid';
const cookie = (req: IncomingMessage) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];

export interface AppOptions { store: Store; dist?: string; rng?: Rng; tickMs?: number; entries?: Partial<EntryLogOptions> }
export function createApp({ store, dist, rng, tickMs = 60, entries: entryOptions }: AppOptions) {
  const auth = new Auth(store);
  const casino = new Casino(store, rng);
  const files = new Map<string, { body: Buffer; gz: Buffer | null; type: string }>();
  if (dist && existsSync(dist)) {
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else {
      const body = readFileSync(p), type = TYPES[extname(p)] ?? 'application/octet-stream';
      const gz = /\.(html|js|css|json|svg|bin|webmanifest)$/.test(p) ? gzipSync(body, { level: 9 }) : null;
      files.set('/' + relative(dist, p).split(sep).join('/'), { body, gz, type });
    } } };
    walk(dist); const page = files.get('/index.html'); if (page) casino.version = createHash('sha256').update(page.body).digest('hex').slice(0, 12);
  }

  const loading = loadingFiles();
  files.set('/loading.html', { body: loading.page, gz: gzipSync(loading.page, { level: 9 }), type: TYPES['.html']! });
  files.set('/sw.js', { body: loading.worker, gz: gzipSync(loading.worker, { level: 9 }), type: TYPES['.js']! });

  const ipOf = (req: IncomingMessage) => String(req.headers['x-forwarded-for'] ?? '').split(',')[0]!.trim() || req.socket.remoteAddress || '';
  /** Only the game's own pages may call the server with somebody's cookie. */
  const sameSite = (req: IncomingMessage) => {
    const o = req.headers.origin;
    if (!o) return true;
    try { const h = new URL(o).host; return h === req.headers.host || h === process.env['RENDER_EXTERNAL_HOSTNAME']; } catch { return false; }
  };
  const json = (res: ServerResponse, status: number, o: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(o));
  };
  const setCookie = (req: IncomingMessage, token: string, age: number | null) =>
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}${age === null ? '' : `; Max-Age=${age}`}`;

  const stats = new Stats(casino);
  // The entry history on the owner's activity page: a player is in from signing in until nobody is looking any more.
  const entries = new EntryLog({ game: 'casino', headers: () => ({ 'X-Entry-Proof': makeProof() }), ...entryOptions });
  entries.start(() => ({ players: [...casino.players.values()].filter((p) => p.conn && !p.goneAt).map((p) => ({ key: p.id, seat: {}, name: p.name })), tabs: stats.openPages() }));
  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    if (path === '/api/stats') { const a = await stats.answer(req.method, req.headers.authorization); res.writeHead(a.status, a.headers); res.end(a.body); return; }
    if (path === '/api/entry-proof') { res.writeHead(isOurProof(new URL(req.url!, 'http://localhost').searchParams.get('proof')) ? 204 : 404, { 'cache-control': 'no-store' }); res.end(); return; }
    if (path === '/api/health') return json(res, 200, { ok: true, online: casino.online(), tables: casino.tables.size }, { 'access-control-allow-origin': '*' }); // the loading page asks from its own address
    if (path === '/api/me' && req.method === 'GET') {
      const u = await auth.who(cookie(req));
      return json(res, 200, { user: u ? { name: u.name, chips: u.chips } : null });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'method' });
    if (!sameSite(req) || !String(req.headers['content-type']).startsWith('application/json')) return json(res, 403, { error: 'origin' });
    let text = '';
    for await (const c of req) { text += c; if (text.length > 4000) return json(res, 413, { error: 'big' }); }
    let b: any = {};
    try { b = JSON.parse(text || '{}') ?? {}; } catch { return json(res, 400, { error: 'json' }); }
    if (path === '/api/register' || path === '/api/login') {
      const s = path === '/api/login' ? await auth.login(b, ipOf(req)) : await auth.register(b, ipOf(req));
      // Without "remember me" the cookie goes when the browser closes, and the session ends within a day.
      return json(res, 200, { user: { name: s.user.name } }, { 'set-cookie': setCookie(req, s.token, s.remember ? REMEMBER_MS / 1000 : null) });
    }
    if (path === '/api/here' && b.gone === true && typeof b.id === 'string') entries.wentIn(b.id); // signed in: a player, not a visitor
    if (path === '/api/here') return json(res, stats.visitor(b.id, b.gone === true) ? 200 : 400, {});
    if (path === '/api/logout') {
      const u = await auth.who(cookie(req));
      if (u && b.everywhere) await auth.logoutAll(u.id); else await auth.logout(cookie(req));
      if (u) casino.players.get(u.id)?.conn?.close(4003, 'logout');
      return json(res, 200, { ok: true }, { 'set-cookie': setCookie(req, '', 0) });
    }
    return json(res, 404, { error: 'not_found' });
  }

  const server = createServer((req, res) => {
    res.setHeader('x-game', 'casino-81'); // tells loading/sw.js that the game itself answered, not the host's waking page
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!.replace(/%(?![0-9a-f]{2})/gi, ''));
    if (path.startsWith('/api/')) {
      api(req, res, path).catch((e) => {
        if (e instanceof AuthError) return json(res, e.status, { error: e.code });
        console.error('[api]', e);
        if (!res.headersSent) json(res, 500, { error: 'server' });
      });
      return;
    }
    const f = files.get(path === '/' ? '/index.html' : path) ?? (extname(path) ? undefined : files.get('/index.html'));
    if (!f) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
    const gz = f.gz && /\bgzip\b/.test(String(req.headers['accept-encoding']));
    res.writeHead(200, {
      'content-type': f.type, 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin',
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', vary: 'accept-encoding',
      ...(gz ? { 'content-encoding': 'gzip' } : {}), 'content-length': String(gz ? f.gz!.length : f.body.length),
    });
    res.end(req.method === 'HEAD' ? undefined : gz ? f.gz : f.body);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const alive = new WeakMap<WebSocket, boolean>();
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    if ((req.url ?? '').split('?')[0] !== '/ws' || !sameSite(req)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    casino.settled().then(() => auth.who(cookie(req))).then((u) => {
      if (!u) { socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
      wss.handleUpgrade(req, socket, head, (ws) => {
        const conn: Conn = {
          send: (t) => { if (ws.readyState === ws.OPEN) { if (ws.bufferedAmount > 2_000_000) ws.terminate(); else ws.send(t); } },
          bin: (d) => { if (ws.readyState === ws.OPEN) ws.send(d, { binary: true }); },
          close: (c, w) => ws.close(c, w), buffered: () => ws.bufferedAmount,
        };
        const p: Player = casino.join(u, conn);
        let budget = 60, at = Date.now(), talk = 40, talkAt = at;
        alive.set(ws, true);
        ws.on('pong', () => alive.set(ws, true));
        ws.on('message', (d, binary) => {
          const now = Date.now();
          if (binary) { // speech
            talk = Math.min(40, talk + ((now - talkAt) / 1000) * 32); talkAt = now;
            if (talk >= 1 && p.conn === conn && (d as Buffer).length <= 700) { talk--; casino.social.speech(p, d as Buffer); }
            return;
          }
          budget = Math.min(60, budget + ((now - at) / 1000) * 30); at = now;
          if (budget < 1) return; // too many messages: the rest are ignored
          budget--;
          if (p.conn !== conn) return;
          let m: unknown;
          try { m = JSON.parse(String(d)); } catch { return; }
          try { casino.handle(p, m); } catch (e) { console.error('[game]', e); }
        });
        ws.on('close', () => casino.drop(p, conn));
        ws.on('error', () => {});
      });
    }).catch((e) => { console.error('[ws]', e); socket.destroy(); });
  });
  const timer = setInterval(() => { try { casino.tick(); } catch (e) { console.error('[tick]', e); } }, tickMs);
  const count = setInterval(() => stats.log(), 10_000);
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!alive.get(ws)) { ws.terminate(); continue; } alive.set(ws, false); ws.ping(); } }, 20_000);

  return {
    server, casino, auth, stats,
    async stop() {
      clearInterval(timer); clearInterval(beat); clearInterval(count);
      const told = entries.stop({ carriedOn: false, waitMs: 4000 });
      for (const ws of wss.clients) ws.close(1012, 'restart');
      await casino.flush();
      await new Promise<void>((r) => { server.close(() => r()); setTimeout(() => { server.closeAllConnections(); }, 500); });
      await told;
      await store.close();
    },
  };
}
