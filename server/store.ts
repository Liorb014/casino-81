import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import pg from 'pg';

export interface User { id: number; name: string; pass: string; chips: number; look: unknown }
export type Tie = 'ask' | 'ok' | 'block';
/** `mine`: this user is the one who asked (or blocked). */
export interface Friend { id: number; name: string; state: Tie; mine: boolean }
export interface Group { id: number; name: string; owner: number; members: { id: number; name: string }[] }
export interface Msg { id: number; u: number; name: string; text: string; at: number }
export const KEEP_MESSAGES = 500;
export interface Store {
  friends(id: number): Promise<Friend[]>;
  /** Writes how two users stand; there is one record for a pair. */
  setTie(from: number, to: number, state: Tie): Promise<void>;
  dropTie(a: number, b: number): Promise<void>;
  createGroup(name: string, owner: number, members: number[]): Promise<number>;
  groups(userId: number): Promise<Group[]>;
  /** Unread messages in each of the user's groups. */
  unread(userId: number): Promise<Record<number, number>>;
  addMember(group: number, userId: number): Promise<void>;
  dropMember(group: number, userId: number): Promise<void>;
  setGroup(group: number, name: string, owner: number): Promise<void>;
  dropGroup(group: number): Promise<void>;
  addMessage(group: number, userId: number, text: string): Promise<{ id: number; at: number }>;
  /** The newest messages before `before` (0 for the last ones), oldest first. */
  messages(group: number, before: number, n: number): Promise<Msg[]>;
  setRead(group: number, userId: number, id: number): Promise<void>;
  init(): Promise<void>;
  createUser(name: string, key: string, pass: string, chips: number, look: unknown): Promise<User | null>;
  userByKey(key: string): Promise<User | null>;
  /** Adds (or takes, when negative) chips. Always a difference, so two servers during a deploy can't undo each other. */
  addChips(id: number, delta: number): Promise<void>;
  setLook(id: number, look: unknown): Promise<void>;
  addSession(hash: string, userId: number, expires: number): Promise<void>;
  userBySession(hash: string, now: number): Promise<User | null>;
  dropSession(hash: string): Promise<void>;
  dropUserSessions(userId: number): Promise<void>;
  close(): Promise<void>;
}

/** Postgres, for the live game. */
export class PgStore implements Store {
  private pool: pg.Pool;
  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 20_000 });
    this.pool.on('error', (e) => console.error('[db]', e.message));
  }
  async init() {
    await this.pool.query(`
      create table if not exists users (
        id serial primary key, name text not null, name_key text not null unique, pass text not null,
        chips bigint not null, look jsonb, created_at timestamptz not null default now());
      create table if not exists sessions (
        hash text primary key, user_id int not null references users(id) on delete cascade, expires_at bigint not null);
      create index if not exists sessions_user on sessions(user_id);
      create table if not exists ties (
        a int not null references users(id) on delete cascade, b int not null references users(id) on delete cascade, by_a boolean not null, state text not null, primary key (a, b), check (a < b));
      create index if not exists ties_b on ties(b);
      create table if not exists groups (id serial primary key, name text not null, owner int not null references users(id) on delete cascade, created_at timestamptz not null default now());
      create table if not exists members (
        group_id int not null references groups(id) on delete cascade, user_id int not null references users(id) on delete cascade, read_id bigint not null default 0, primary key (group_id, user_id));
      create index if not exists members_user on members(user_id);
      create table if not exists messages (
        id bigserial primary key, group_id int not null references groups(id) on delete cascade, user_id int not null references users(id) on delete cascade, body text not null, at timestamptz not null default now());
      create index if not exists messages_group on messages(group_id, id);`);
    await this.pool.query('delete from sessions where expires_at < $1', [Date.now()]);
  }
  private row(r: any): User | null { return r ? { id: r.id, name: r.name, pass: r.pass, chips: Number(r.chips), look: r.look } : null; }
  async createUser(name: string, key: string, pass: string, chips: number, look: unknown) {
    const r = await this.pool.query(
      'insert into users(name,name_key,pass,chips,look) values($1,$2,$3,$4,$5) on conflict (name_key) do nothing returning *',
      [name, key, pass, chips, JSON.stringify(look)]);
    return this.row(r.rows[0]);
  }
  async userByKey(key: string) { return this.row((await this.pool.query('select * from users where name_key=$1', [key])).rows[0]); }
  async addChips(id: number, delta: number) { await this.pool.query('update users set chips = greatest(0, chips + $2) where id=$1', [id, delta]); }
  async setLook(id: number, look: unknown) { await this.pool.query('update users set look=$2 where id=$1', [id, JSON.stringify(look)]); }
  async addSession(hash: string, userId: number, expires: number) {
    await this.pool.query('insert into sessions(hash,user_id,expires_at) values($1,$2,$3)', [hash, userId, expires]);
  }
  async userBySession(hash: string, now: number) {
    const r = await this.pool.query('select u.* from sessions s join users u on u.id=s.user_id where s.hash=$1 and s.expires_at>$2', [hash, now]);
    return this.row(r.rows[0]);
  }
  async dropSession(hash: string) { await this.pool.query('delete from sessions where hash=$1', [hash]); }
  async dropUserSessions(userId: number) { await this.pool.query('delete from sessions where user_id=$1', [userId]); }
  async friends(id: number) {
    const r = await this.pool.query('select u.id, u.name, t.state, (t.a=$1)=t.by_a as mine from ties t join users u on u.id = case when t.a=$1 then t.b else t.a end where t.a=$1 or t.b=$1 order by u.name_key', [id]);
    return r.rows as Friend[];
  }
  async setTie(from: number, to: number, state: Tie) {
    await this.pool.query('insert into ties(a,b,by_a,state) values(least($1::int,$2::int),greatest($1::int,$2::int),$1::int<$2::int,$3) on conflict (a,b) do update set by_a=excluded.by_a, state=excluded.state', [from, to, state]);
  }
  async dropTie(a: number, b: number) { await this.pool.query('delete from ties where a=least($1::int,$2::int) and b=greatest($1::int,$2::int)', [a, b]); }
  async createGroup(name: string, owner: number, members: number[]) {
    const r = await this.pool.query('with g as (insert into groups(name,owner) values($1,$2) returning id), m as (insert into members(group_id,user_id) select g.id, x from g, unnest($3::int[]) x) select id from g', [name, owner, members]);
    return r.rows[0].id as number;
  }
  async groups(userId: number) {
    const r = await this.pool.query(`select g.id, g.name, g.owner, json_agg(json_build_object('id', u.id, 'name', u.name) order by u.name_key) as members
      from groups g join members m on m.group_id=g.id join users u on u.id=m.user_id where g.id in (select group_id from members where user_id=$1) group by g.id order by g.id`, [userId]);
    return r.rows as Group[];
  }
  async unread(userId: number) {
    const r = await this.pool.query('select m.group_id g, count(x.id)::int n from members m join messages x on x.group_id=m.group_id and x.id>m.read_id and x.user_id<>m.user_id where m.user_id=$1 group by 1', [userId]);
    return Object.fromEntries(r.rows.map((x) => [x.g, x.n]));
  }
  async addMember(g: number, u: number) { await this.pool.query('insert into members(group_id,user_id,read_id) values($1,$2,coalesce((select max(id) from messages where group_id=$1),0)) on conflict do nothing', [g, u]); }
  async dropMember(g: number, u: number) { await this.pool.query('delete from members where group_id=$1 and user_id=$2', [g, u]); }
  async setGroup(g: number, name: string, owner: number) { await this.pool.query('update groups set name=$2, owner=$3 where id=$1', [g, name, owner]); }
  async dropGroup(g: number) { await this.pool.query('delete from groups where id=$1', [g]); }
  async addMessage(g: number, u: number, text: string) {
    const r = (await this.pool.query('insert into messages(group_id,user_id,body) values($1,$2,$3) returning id, at', [g, u, text])).rows[0], id = Number(r.id);
    if (id % 25 === 0) await this.pool.query('delete from messages where group_id=$1 and id < (select min(id) from (select id from messages where group_id=$1 order by id desc limit $2) x)', [g, KEEP_MESSAGES]);
    return { id, at: +new Date(r.at) };
  }
  async messages(g: number, before: number, n: number) {
    const r = await this.pool.query('select m.id, m.user_id, u.name, m.body, m.at from messages m join users u on u.id=m.user_id where m.group_id=$1 and ($2::bigint=0 or m.id<$2) order by m.id desc limit $3', [g, before, n]);
    return r.rows.reverse().map((x) => ({ id: Number(x.id), u: x.user_id, name: x.name, text: x.body, at: +new Date(x.at) }));
  }
  async setRead(g: number, u: number, id: number) { await this.pool.query('update members set read_id=greatest(read_id,$3) where group_id=$1 and user_id=$2', [g, u, id]); }
  async close() { await this.pool.end(); }
}

interface FileData { next: number; users: (User & { key: string })[]; sessions: Record<string, { u: number; e: number }>;
  ties?: { from: number; to: number; state: Tie }[]; groups?: { id: number; name: string; owner: number; members: { u: number; read: number }[] }[]; msgs?: { id: number; g: number; u: number; text: string; at: number }[] }
/** One JSON file (or only memory, without a path), for running the game on your own computer and for tests. */
export class FileStore implements Store {
  private d: FileData = { next: 1, users: [], sessions: {} };
  private writing: Promise<void> | null = null;
  private again = false;
  constructor(private path?: string) {}
  async init() {
    if (!this.path) return;
    try { this.d = JSON.parse(await readFile(this.path, 'utf8')) as FileData; } catch { /* first run */ }
  }
  private save() {
    if (!this.path) return;
    if (this.writing) { this.again = true; return; }
    this.writing = (async () => {
      await mkdir(dirname(this.path!), { recursive: true });
      await writeFile(this.path + '.tmp', JSON.stringify(this.d));
      await rename(this.path + '.tmp', this.path!);
    })().catch((e) => console.error('[store]', e)).finally(() => { this.writing = null; if (this.again) { this.again = false; this.save(); } });
  }
  async createUser(name: string, key: string, pass: string, chips: number, look: unknown) {
    if (this.d.users.some((u) => u.key === key)) return null;
    const u = { id: this.d.next++, name, key, pass, chips, look };
    this.d.users.push(u); this.save();
    return { ...u };
  }
  async userByKey(key: string) { const u = this.d.users.find((x) => x.key === key); return u ? { ...u } : null; }
  async addChips(id: number, delta: number) { const u = this.d.users.find((x) => x.id === id); if (u) { u.chips = Math.max(0, u.chips + delta); this.save(); } }
  async setLook(id: number, look: unknown) { const u = this.d.users.find((x) => x.id === id); if (u) { u.look = look; this.save(); } }
  async addSession(hash: string, u: number, e: number) { this.d.sessions[hash] = { u, e }; this.save(); }
  async userBySession(hash: string, now: number) {
    const s = this.d.sessions[hash];
    const u = s && s.e > now ? this.d.users.find((x) => x.id === s.u) : undefined;
    return u ? { ...u } : null;
  }
  async dropSession(hash: string) { delete this.d.sessions[hash]; this.save(); }
  async dropUserSessions(userId: number) { for (const h in this.d.sessions) if (this.d.sessions[h]!.u === userId) delete this.d.sessions[h]; this.save(); }
  private get ties() { return (this.d.ties ??= []); } private get gs() { return (this.d.groups ??= []); } private get msgs() { return (this.d.msgs ??= []); }
  private nameOf(id: number) { return this.d.users.find((u) => u.id === id)?.name ?? ''; }
  private pair(a: number, b: number) { return this.ties.findIndex((t) => (t.from === a && t.to === b) || (t.from === b && t.to === a)); }
  async friends(id: number) { return this.ties.filter((t) => t.from === id || t.to === id).map((t) => { const o = t.from === id ? t.to : t.from; return { id: o, name: this.nameOf(o), state: t.state, mine: t.from === id }; }); }
  async setTie(from: number, to: number, state: Tie) { const i = this.pair(from, to), t = { from, to, state }; if (i >= 0) this.ties[i] = t; else this.ties.push(t); this.save(); }
  async dropTie(a: number, b: number) { const i = this.pair(a, b); if (i >= 0) { this.ties.splice(i, 1); this.save(); } }
  async createGroup(name: string, owner: number, members: number[]) { const id = Math.max(0, ...this.gs.map((g) => g.id)) + 1; this.gs.push({ id, name, owner, members: members.map((u) => ({ u, read: 0 })) }); this.save(); return id; }
  async groups(userId: number) { return this.gs.filter((g) => g.members.some((m) => m.u === userId)).map((g) => ({ id: g.id, name: g.name, owner: g.owner, members: g.members.map((m) => ({ id: m.u, name: this.nameOf(m.u) })) })); }
  async unread(userId: number) { const o: Record<number, number> = {}; for (const g of this.gs) { const m = g.members.find((x) => x.u === userId); if (m) { const n = this.msgs.filter((x) => x.g === g.id && x.id > m.read && x.u !== userId).length; if (n) o[g.id] = n; } } return o; }
  async addMember(g: number, u: number) { const x = this.gs.find((q) => q.id === g); if (x && !x.members.some((m) => m.u === u)) { x.members.push({ u, read: this.msgs.at(-1)?.id ?? 0 }); this.save(); } }
  async dropMember(g: number, u: number) { const x = this.gs.find((q) => q.id === g); if (x) { x.members = x.members.filter((m) => m.u !== u); this.save(); } }
  async setGroup(g: number, name: string, owner: number) { const x = this.gs.find((q) => q.id === g); if (x) { x.name = name; x.owner = owner; this.save(); } }
  async dropGroup(g: number) { this.d.groups = this.gs.filter((x) => x.id !== g); this.d.msgs = this.msgs.filter((x) => x.g !== g); this.save(); }
  async addMessage(g: number, u: number, text: string) { const id = (this.msgs.at(-1)?.id ?? 0) + 1, at = Date.now(); this.msgs.push({ id, g, u, text, at }); const mine = this.msgs.filter((x) => x.g === g); if (mine.length > KEEP_MESSAGES) { const cut = mine[mine.length - KEEP_MESSAGES]!.id; this.d.msgs = this.msgs.filter((x) => x.g !== g || x.id >= cut); } this.save(); return { id, at }; }
  async messages(g: number, before: number, n: number) { return this.msgs.filter((x) => x.g === g && (!before || x.id < before)).slice(-n).map((x) => ({ id: x.id, u: x.u, name: this.nameOf(x.u), text: x.text, at: x.at })); }
  async setRead(g: number, u: number, id: number) { const m = this.gs.find((q) => q.id === g)?.members.find((x) => x.u === u); if (m) { m.read = Math.max(m.read, id); this.save(); } }
  async close() { while (this.writing) await this.writing; }
}
