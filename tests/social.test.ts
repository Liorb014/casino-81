import { afterEach, beforeEach, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.ts';
import { FileStore, PgStore, type Store } from '../server/store.ts';
import { Coder } from '../src/voice.ts';

let app: ReturnType<typeof createApp>, base = '', store: Store; const url = process.env['TEST_DB'];
beforeEach(async () => { store = url ? new PgStore(url) : new FileStore(); await store.init(); app = createApp({ store, tickMs: 15 }); await new Promise<void>((r) => app.server.listen(0, r)); base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`; });
afterEach(() => app.stop());
let k = 0; const tag = Date.now().toString(36).slice(-4);
class P {
  m: any[] = []; bin: Buffer[] = []; id = 0; ws!: WebSocket; cookie = ''; social: any; no: string[] = []; name = '';
  async in() { this.name = 'u' + tag + k++; const r = await fetch(`http://${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.1.0.' + k }, body: JSON.stringify({ name: this.name, password: 'secret1' }) }); this.cookie = r.headers.get('set-cookie')!.split(';')[0]!; await this.open(); return this; }
  async open() { this.social = null; this.ws = new WebSocket(`ws://${base}/ws`, { headers: { cookie: this.cookie } }); this.ws.on('message', (d, b) => { if (b) return void this.bin.push(d as Buffer); const m = JSON.parse(String(d)); this.m.push(m); if (m.t === 'hello') this.id = m.me.id; if (m.t === 'social') this.social = m; if (m.t === 'no') this.no.push(m.why); }); await until(() => !!this.social); }
  s(o: unknown) { this.ws.send(JSON.stringify(o)); } f(id: number) { return this.social.friends.find((x: any) => x.id === id)?.s; } last(t: string) { return this.m.filter((x) => x.t === t).at(-1); }
}
const until = async (f: () => boolean, ms = 4000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timeout ' + f); await new Promise((r) => setTimeout(r, 8)); } }, rest = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const befriend = async (a: P, b: P) => { a.s({ t: 'fr_add', name: b.name.toUpperCase() }); await until(() => b.f(a.id) === 'asked'); b.s({ t: 'fr_ok', id: a.id }); await until(() => a.f(b.id) === 'ok' && b.f(a.id) === 'ok'); };

it('makes friends only when both agree, and a block is silent', async () => {
  const [a, b] = [await new P().in(), await new P().in()];
  a.s({ t: 'fr_add', name: 'nobody-here' }); await until(() => a.no.includes('no_user')); a.s({ t: 'fr_add', name: a.name }); await until(() => a.no.includes('self'));
  a.s({ t: 'fr_add', name: b.name }); await until(() => b.f(a.id) === 'asked'); a.s({ t: 'fr_ok', id: b.id }); await rest(); expect(a.f(b.id)).toBe('sent'); // nobody accepts for someone else
  b.s({ t: 'fr_no', id: a.id }); await until(() => a.f(b.id) === undefined); await befriend(a, b);
  a.s({ t: 'goto', game: 'poker' }); await until(() => b.last('friends_on')?.on[0]?.[2] === 'poker', 5000);
  b.s({ t: 'fr_block', id: a.id }); await until(() => b.f(a.id) === 'block' && a.f(b.id) === undefined); const n = b.m.length; a.s({ t: 'fr_add', name: b.name }); await until(() => a.last('ok')?.what === 'asked'); await rest(); expect(b.m.slice(n).some((x) => x.t === 'news')).toBe(false); expect(b.f(a.id)).toBe('block');
  a.s({ t: 'fr_no', id: b.id }); await rest(); expect(b.f(a.id)).toBe('block'); // the blocked one can't undo it
});
it('keeps a group chat inside the group', async () => {
  const [a, b, c, d] = [await new P().in(), await new P().in(), await new P().in(), await new P().in()]; await befriend(a, b); await befriend(a, c);
  a.s({ t: 'gr_new', name: '  חבר\u202eים  ', ids: [b.id, d.id, 'x'] }); await until(() => b.social.groups.length === 1); const g = b.social.groups[0]; expect(g.name).toBe('חבר ים'); expect(g.members.map((x: any) => x.id).sort()).toEqual([a.id, b.id].sort()); // d isn't a friend
  b.s({ t: 'gr_msg', g: g.id, text: '<b>שלום</b>\u0007' }); await until(() => a.last('msg')?.m.text === '<b>שלום</b>'); await rest(); expect(c.last('msg')).toBeUndefined();
  for (const t of [{ t: 'gr_msg', g: g.id, text: 'hi' }, { t: 'gr_hist', g: g.id }, { t: 'v_join', g: g.id }, { t: 'gr_add', g: g.id, id: c.id }, { t: 'gr_name', g: g.id, name: 'x' }, { t: 'gr_leave', g: g.id }]) c.s(t); await until(() => c.no.filter((x) => x === 'no_group').length === 6); expect(c.last('hist')).toBeUndefined();
  a.ws.close(); await rest(); b.s({ t: 'gr_msg', g: g.id, text: 'second' }); await rest(); await a.open(); expect(a.social.groups[0].unread).toBe(2); a.s({ t: 'gr_hist', g: g.id, before: 0 }); await until(() => a.last('hist')?.list.length === 2); expect(a.last('hist').list[1]).toMatchObject({ u: b.id, name: b.name, text: 'second' }); a.s({ t: 'gr_read', g: g.id, id: a.last('hist').list[1].id }); await rest(); expect((await store.unread(a.id))[g.id] ?? 0).toBe(0);
  b.s({ t: 'gr_kick', g: g.id, id: a.id }); await until(() => b.no.includes('not_owner')); a.s({ t: 'gr_add', g: g.id, id: c.id }); await until(() => c.social.groups.length === 1); expect(c.social.groups[0].unread).toBe(0);
  a.s({ t: 'gr_leave', g: g.id }); await until(() => a.social.groups.length === 0 && c.social.groups[0].owner !== a.id && c.social.groups[0].members.length === 2); const boss = b.social.groups[0].owner === b.id ? b : c, other = boss === b ? c : b; boss.s({ t: 'gr_kick', g: g.id, id: other.id }); await until(() => other.social.groups.length === 0); other.s({ t: 'gr_msg', g: g.id, text: 'still here?' }); await until(() => other.no.at(-1) === 'no_group'); boss.s({ t: 'gr_leave', g: g.id }); await rest(); expect(await store.messages(g.id, 0, 10)).toEqual([]);
});
it('carries speech only between people in the same call', async () => {
  const [a, b, c] = [await new P().in(), await new P().in(), await new P().in()]; await befriend(a, b); await befriend(a, c); a.s({ t: 'gr_new', name: 'g', ids: [b.id, c.id] }); await until(() => c.social.groups.length === 1); const g = c.social.groups[0].id;
  a.ws.send(Buffer.from([1, 0, 0, 0, 9])); a.s({ t: 'v_join', g }); await until(() => b.last('voice')?.started === a.name); b.s({ t: 'v_join', g }); await until(() => a.last('voice').on.length === 2); a.ws.send(Buffer.from([1, 0, 0, 0, 7])); await until(() => b.bin.length === 1); await rest(); expect(b.bin[0]!.readUInt32LE(0)).toBe(a.id); expect(b.bin[0]!.at(-1)).toBe(7); expect(c.bin.length + a.bin.length).toBe(0);
  a.s({ t: 'gr_kick', g, id: b.id }); await until(() => !b.social.groups.length); a.ws.send(Buffer.from([1, 0, 0, 0, 8])); await rest(); expect(b.bin.length).toBe(1); a.ws.close(); await until(() => c.last('voice')?.on.length === 0);
});
it('codes speech without spoiling it', () => {
  const c = new Coder(), n = 640; let err = 0, all = 0; for (let p = 0; p < 10; p++) { const f = Float32Array.from({ length: n }, (_, i) => Math.sin(((p * n + i) / 16000) * 2 * Math.PI * 440) * 0.4), b = c.encode(f), o = Coder.decode(b); expect(b.length).toBe(324); if (p) for (let i = 0; i < n; i++) { err += (o[i]! - f[i]!) ** 2; all += f[i]! ** 2; } } expect(10 * Math.log10(all / err)).toBeGreaterThan(22);
});
