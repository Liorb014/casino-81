import { Limiter, nameKey } from './auth.ts';
import type { Casino, Player } from './casino.ts';
import type { Friend, Group, Store } from './store.ts';
import { Refuse } from './tables/base.ts';

export const MAX_FRIENDS = 300, MAX_GROUPS = 40, MAX_MEMBERS = 100, MAX_VOICE = 20, MAX_TEXT = 500;
const TYPES = new Set(['fr_add', 'fr_ok', 'fr_no', 'fr_block', 'gr_new', 'gr_add', 'gr_kick', 'gr_leave', 'gr_name', 'gr_msg', 'gr_hist', 'gr_read', 'v_join', 'v_leave']);
/** Friends, groups, their messages and their voice calls. */
export class Social {
  private friends = new Map<number, Friend[]>();
  private groups = new Map<number, Group>();
  /** Who is in each group's call. */
  voice = new Map<number, Set<number>>();
  private asks = new Limiter(30, 10 * 60_000); private made = new Limiter(12, 60 * 60_000); private said = new Limiter(12, 10_000);
  private queue = new Map<number, Promise<void>>();
  private seen = new Map<number, string>(); private lastPresence = 0;
  constructor(private store: Store, private casino: Casino) {}

  private send(id: number, o: unknown) { const p = this.casino.players.get(id); if (p?.conn) p.conn.send(JSON.stringify(o)); }
  /** Everything about friends and groups, again, after something changed. */
  async sync(id: number) {
    if (!this.casino.players.get(id)?.conn) return;
    const [f, g, unread] = await Promise.all([this.store.friends(id), this.store.groups(id), this.store.unread(id)]);
    this.friends.set(id, f); for (const x of g) this.groups.set(x.id, x);
    // Someone who was blocked isn't told.
    const list = f.filter((x) => x.state !== 'block' || x.mine);
    this.seen.delete(id);
    this.send(id, { t: 'social', friends: list.map((x) => ({ id: x.id, name: x.name, s: x.state === 'ok' ? 'ok' : x.state === 'block' ? 'block' : x.mine ? 'sent' : 'asked' })), groups: g.map((x) => ({ ...x, unread: unread[x.id] ?? 0, voice: [...(this.voice.get(x.id) ?? [])] })) });
    this.presenceOf(id);
  }
  private syncAll(ids: Iterable<number>) { return Promise.all([...new Set(ids)].map((i) => this.sync(i))); }
  /** One player's requests run one after another, so that two quick taps can't pass each other. */
  handle(p: Player, m: any): boolean {
    if (!TYPES.has(m?.t)) return false;
    const w = (this.queue.get(p.id) ?? Promise.resolve()).then(() => this.act(p, m)).catch((e) => { if (e instanceof Refuse) this.send(p.id, { t: 'no', why: e.message }); else { console.error('[social]', e?.message ?? e); this.send(p.id, { t: 'no', why: 'server' }); } }).finally(() => { if (this.queue.get(p.id) === w) this.queue.delete(p.id); });
    this.queue.set(p.id, w); return true;
  }
  /** For tests: everything asked so far is finished. */
  async settled() { while (this.queue.size) await Promise.all(this.queue.values()); }
  private tie(a: number, list: Friend[]) { return list.find((x) => x.id === a); }
  private group(p: Player, id: unknown): Group {
    const g = this.groups.get(Number(id)); if (!g || !g.members.some((x) => x.id === p.id)) throw new Refuse('no_group'); return g;
  }
  private title(v: unknown) { const n = typeof v === 'string' ? clean(v).slice(0, 30).trim() : ''; if (!n) throw new Refuse('bad_group_name'); return n; }

  private async act(p: Player, m: any) {
    switch (m.t) {
      case 'fr_add': {
        const u = Number.isInteger(m.id) ? { id: m.id as number } : await this.store.userByKey(nameKey(String(m.name ?? '').trim().slice(0, 40)));
        if (!u || (Number.isInteger(m.id) && !this.casino.players.has(u.id))) throw new Refuse('no_user');
        if (u.id === p.id) throw new Refuse('self');
        if (this.asks.full(String(p.id))) throw new Refuse('slow_down'); this.asks.hit(String(p.id));
        const mine = await this.store.friends(p.id), t = this.tie(u.id, mine);
        if (mine.filter((x) => x.state !== 'block').length >= MAX_FRIENDS) throw new Refuse('too_many');
        if (t?.state === 'ok') throw new Refuse('friends_already');
        if (t?.state === 'block' && !t.mine) { this.send(p.id, { t: 'ok', what: 'asked' }); return; } // the same answer as for anyone else
        await this.store.setTie(p.id, u.id, t?.state === 'ask' && !t.mine ? 'ok' : 'ask'); // both asked: friends
        this.send(p.id, { t: 'ok', what: 'asked' });
        if (t?.state !== 'ask') this.send(u.id, { t: 'news', k: 'ask', name: p.name });
        await this.syncAll([p.id, u.id]); return;
      }
      case 'fr_ok': { const id = Number(m.id), t = this.tie(id, await this.store.friends(p.id)); if (t?.state !== 'ask' || t.mine) throw new Refuse('not_now'); await this.store.setTie(id, p.id, 'ok'); this.send(id, { t: 'news', k: 'friend', name: p.name }); await this.syncAll([p.id, id]); return; }
      case 'fr_no': { const id = Number(m.id), t = this.tie(id, await this.store.friends(p.id)); if (!t || (t.state === 'block' && !t.mine)) return; await this.store.dropTie(p.id, id); await this.syncAll([p.id, id]); return; }
      case 'fr_block': { const id = Number(m.id); if (!Number.isInteger(id) || id === p.id) return; const t = this.tie(id, await this.store.friends(p.id)); if (!t) return; if (t.state === 'block' && !t.mine) return; await this.store.setTie(p.id, id, 'block'); await this.syncAll([p.id, id]); return; }
      case 'gr_new': {
        const name = this.title(m.name), ok = new Set((await this.store.friends(p.id)).filter((x) => x.state === 'ok').map((x) => x.id)), ids = [...new Set((Array.isArray(m.ids) ? m.ids : []).map(Number))].filter((x) => ok.has(x as number)).slice(0, MAX_MEMBERS - 1) as number[];
        if (this.made.full(String(p.id))) throw new Refuse('slow_down'); if ((await this.store.groups(p.id)).length >= MAX_GROUPS) throw new Refuse('too_many'); this.made.hit(String(p.id));
        const g = await this.store.createGroup(name, p.id, [p.id, ...ids]); await this.syncAll([p.id, ...ids]); this.send(p.id, { t: 'ok', what: 'group', g }); for (const i of ids) this.send(i, { t: 'news', k: 'group', name: p.name, group: name }); return;
      }
      case 'gr_add': {
        const g = this.group(p, m.g), id = Number(m.id); if (this.tie(id, await this.store.friends(p.id))?.state !== 'ok') throw new Refuse('not_friend'); if (g.members.some((x) => x.id === id)) return; if (g.members.length >= MAX_MEMBERS || (await this.store.groups(id)).length >= MAX_GROUPS) throw new Refuse('too_many');
        await this.store.addMember(g.id, id); await this.syncAll([...g.members.map((x) => x.id), id]); this.send(id, { t: 'news', k: 'group', name: p.name, group: g.name }); return;
      }
      case 'gr_kick': { const g = this.group(p, m.g), id = Number(m.id); if (g.owner !== p.id || id === p.id) throw new Refuse('not_owner'); await this.remove(g, id); return; }
      case 'gr_leave': { await this.remove(this.group(p, m.g), p.id); return; }
      case 'gr_name': { const g = this.group(p, m.g), n = this.title(m.name); if (g.owner !== p.id) throw new Refuse('not_owner'); await this.store.setGroup(g.id, n, g.owner); await this.syncAll(g.members.map((x) => x.id)); return; }
      case 'gr_msg': {
        const g = this.group(p, m.g), text = typeof m.text === 'string' ? clean(m.text, true).slice(0, MAX_TEXT) : ''; if (!text) return; if (this.said.full(String(p.id))) throw new Refuse('slow_down'); this.said.hit(String(p.id));
        const r = await this.store.addMessage(g.id, p.id, text); await this.store.setRead(g.id, p.id, r.id); for (const x of g.members) this.send(x.id, { t: 'msg', g: g.id, m: { id: r.id, u: p.id, name: p.name, text, at: r.at } }); return;
      }
      case 'gr_hist': { const g = this.group(p, m.g), before = Math.max(0, Math.floor(Number(m.before)) || 0), list = await this.store.messages(g.id, before, 40); this.send(p.id, { t: 'hist', g: g.id, before, list, more: list.length === 40 }); return; }
      case 'gr_read': { const g = this.group(p, m.g), id = Math.floor(Number(m.id)); if (id > 0 && Number.isSafeInteger(id)) await this.store.setRead(g.id, p.id, id); return; }
      case 'v_join': { const g = this.group(p, m.g), s = this.voice.get(g.id) ?? new Set<number>(); if (s.has(p.id)) return this.tellVoice(g); if (s.size >= MAX_VOICE) throw new Refuse('call_full'); this.hangUp(p.id); s.add(p.id); this.voice.set(g.id, s); this.tellVoice(g, s.size === 1 ? p.name : undefined); return; }
      case 'v_leave': this.hangUp(p.id); return;
    }
  }
  private async remove(g: Group, id: number) {
    const left = g.members.filter((x) => x.id !== id); if (left.length === g.members.length) return; if (this.voice.get(g.id)?.has(id)) this.hangUp(id);
    await this.store.dropMember(g.id, id); g.members = left;
    if (!left.length) { await this.store.dropGroup(g.id); this.groups.delete(g.id); } else if (g.owner === id) { g.owner = left[0]!.id; await this.store.setGroup(g.id, g.name, g.owner); }
    await this.syncAll([...left.map((x) => x.id), id]);
  }
  private tellVoice(g: Group, started?: string) { const on = [...(this.voice.get(g.id) ?? [])]; for (const x of g.members) this.send(x.id, { t: 'voice', g: g.id, on, ...(started && x.id !== on[0] ? { started } : {}) }); }
  hangUp(id: number) { for (const [k, s] of this.voice) if (s.delete(id)) { if (!s.size) this.voice.delete(k); const g = this.groups.get(k); if (g) this.tellVoice(g); } }
  /** A piece of speech goes only to the people in the same call. It isn't kept anywhere. */
  speech(p: Player, data: Buffer) {
    for (const s of this.voice.values()) if (s.has(p.id)) { const out = Buffer.allocUnsafe(data.length + 4); out.writeUInt32LE(p.id, 0); data.copy(out, 4); for (const id of s) { const c = id === p.id ? null : this.casino.players.get(id)?.conn; if (c && c.buffered() < 48_000) c.bin(out); } return; }
  }
  left(id: number) { this.hangUp(id); this.friends.delete(id); this.seen.delete(id); }
  /** Which friends are here and at which table. A private table is only called private. */
  private presenceOf(id: number) {
    const on: unknown[] = []; for (const f of this.friends.get(id) ?? []) { if (f.state !== 'ok') continue; const q = this.casino.players.get(f.id); if (q?.conn) on.push([f.id, q.table && q.table.solo === null ? q.table.id : 0, q.table?.game ?? '', q.table?.solo ? 1 : 0]); }
    const k = JSON.stringify(on); if (this.seen.get(id) === k) return; this.seen.set(id, k); this.send(id, { t: 'friends_on', on });
  }
  tick(now: number) { if (now - this.lastPresence < 2000) return; this.lastPresence = now; for (const p of this.casino.players.values()) if (p.conn && this.friends.get(p.id)?.length) this.presenceOf(p.id); }
}
/** Takes out control characters and marks that turn text around. */
const clean = (s: string, lines = false) => s.normalize('NFC').replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]/g : /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
