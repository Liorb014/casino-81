import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.ts';
import { isOurProof, makeProof } from '../server/proof.ts';
import { FileStore } from '../server/store.ts';

it('proves its entries with something only this casino can make, for five minutes', () => {
  const p = makeProof(1_800_000_000_000);
  expect(p).toMatch(/^[\w.-]{20,120}$/); expect(isOurProof(p, 1_800_000_000_000)).toBe(true); expect(isOurProof(p, 1_800_000_299_000)).toBe(true); expect(isOurProof(p, 1_800_000_301_000)).toBe(false);
  for (const bad of [null, '', 'x', p + 'x', p.replace(/^./, 'z'), p.slice(0, -1) + (p.endsWith('A') ? 'B' : 'A')]) expect(isOurProof(bad, 1_800_000_000_000)).toBe(false);
});
it('tells the history when someone came in and for how long, with their name apart for the owner', async () => {
  const rows = new Map<string, any>(), proofs: string[] = []; let all = '';
  const keeper = createServer((q, r) => { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => { all += b; proofs.push(String(q.headers['x-entry-proof'])); for (const e of JSON.parse(b).entries) if (e.drop) rows.delete(e.id); else rows.set(e.id, e); r.writeHead(204).end(); }); });
  await new Promise<void>((r) => keeper.listen(0, '127.0.0.1', r));
  const store = new FileStore(); await store.init(); const app = createApp({ store, tickMs: 15, entries: { url: `http://127.0.0.1:${(keeper.address() as AddressInfo).port}/entries`, sendEveryMs: 50 } });
  await new Promise<void>((r) => app.server.listen(0, r)); const base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = (p: string, b: unknown) => fetch(`http://${base}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), of = (kind: string) => [...rows.values()].filter((r) => r.kind === kind);
  const until = async (f: () => boolean) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 6000) throw new Error('timeout ' + f); await new Promise((r) => setTimeout(r, 20)); } };
  await post('/api/here', { id: 'page-looks-1' }); await post('/api/here', { id: 'page-signs-in' }); await until(() => of('visitor').length === 2);
  const r = await post('/api/register', { name: 'EntryLior', password: 'secret1' }); await post('/api/here', { id: 'page-signs-in', gone: true });
  const ws = new WebSocket(`ws://${base}/ws`, { headers: { cookie: r.headers.get('set-cookie')!.split(';')[0]! } }); await new Promise((d) => ws.on('open', d));
  await until(() => of('player').length === 1 && of('visitor').length === 1); expect(of('player')[0]).toMatchObject({ game: 'casino', inside: true });
  ws.send(JSON.stringify({ t: 'away' })); await until(() => !of('player')[0].inside); ws.send(JSON.stringify({ t: 'back' })); await until(() => of('player').length === 1 && of('player')[0].inside);
  expect((await fetch(`http://${base}/api/entry-proof?proof=${proofs[0]}`)).status).toBe(204); expect((await fetch(`http://${base}/api/entry-proof?proof=made-up`)).status).toBe(404); expect((await fetch(`http://${base}/api/entry-proof`)).status).toBe(404);
  await app.stop(); expect([...rows.values()].map((x) => x.inside)).toEqual([false, false]); expect(of('player')[0].end).toBeGreaterThan(of('player')[0].start);
  expect([...rows.values()].map((x) => x.name).filter(Boolean)).toEqual(['EntryLior']); // for the notification on the owner's phone
  for (const secret of ['page-looks-1', 'page-signs-in']) expect(all).not.toContain(secret); keeper.close();
}, 20_000);
