import { EMOJI } from '../shared/emotes.ts';
import type { Game } from '../shared/layout.ts';
import { t } from './i18n.ts';
import type { Net } from './net.ts';
import { sound } from './sound.ts';
import { GAME_NAME } from './three/textures.ts';
import { I, closeSheet, el, esc, say, sheet } from './ui.ts';
import { Voice } from './voice.ts';

interface Friend { id: number; name: string; s: 'ok' | 'sent' | 'asked' | 'block' }
interface Group { id: number; name: string; owner: number; members: { id: number; name: string }[]; unread: number; voice: number[] }
interface Msg { id: number; u: number; name: string; text: string; at: number }
/** Friends, groups, the group chat and its voice call. */
export class SocialUi {
  friends: Friend[] = []; groups: Group[] = []; private on = new Map<number, [number, Game | '', number]>(); private log = new Map<number, { list: Msg[]; more: boolean; loaded: boolean }>();
  private view: { k: 'main' | 'chat' | 'group' | 'person' | 'other'; g: number } | null = null; private s: HTMLElement | null = null; private rejoin = 0;
  readonly voice: Voice; readonly pill = el('<div id="call" class="glass" hidden></div>'); private pillKey = '';
  constructor(private net: Net, private me: () => number, private go: (table: number) => void, private changed: () => void) {
    this.voice = new Voice((b) => net.sendBin(b)); net.onBinary = (b) => this.voice.play(new DataView(b).getUint32(0, true), new Uint8Array(b, 4));
    this.pill.addEventListener('click', (e) => { const k = (e.target as HTMLElement).closest('button')?.dataset['k']; if (k === 'mute') { this.voice.muted = !this.voice.muted; this.pillKey = ''; this.tick(); } else if (k === 'end') this.hangUp(); else if (k === 'open') this.chat(this.voice.group); });
  }
  badge() { return this.friends.filter((f) => f.s === 'asked').length + this.groups.reduce((a, g) => a + g.unread, 0); }
  friend(id: number) { return this.friends.find((f) => f.id === id); }
  private group(id: number) { return this.groups.find((g) => g.id === id); }

  onMessage(m: any): boolean {
    switch (m.t) {
      case 'social': {
        this.friends = m.friends; const had = new Map(this.groups.map((g) => [g.id, g])); this.groups = m.groups; for (const id of this.log.keys()) if (!this.group(id)) this.log.delete(id); void had;
        if (this.voice.group && !this.group(this.voice.group)) this.voice.stop();
        // After a lost connection the call goes on by itself.
        if (this.voice.group && this.rejoin) { this.rejoin = 0; this.net.send({ t: 'v_join', g: this.voice.group }); }
        this.refresh(); break;
      }
      case 'friends_on': this.on = new Map(m.on.map((x: any) => [x[0], [x[1], x[2], x[3]]])); if (this.view?.k === 'main') this.refresh(); break;
      case 'msg': {
        const g = this.group(m.g), L = this.log.get(m.g); if (L?.loaded && !L.list.some((x) => x.id === m.m.id)) L.list.push(m.m); const open = this.view?.k === 'chat' && this.view.g === m.g && !document.hidden;
        if (open) { this.addMsgs([m.m], true); if (m.m.u !== this.me()) this.net.send({ t: 'gr_read', g: m.g, id: m.m.id }); } else if (g && m.m.u !== this.me()) { g.unread++; sound.tap(); say(`${g.name} · ${m.m.name}: ${m.m.text.length > 60 ? m.m.text.slice(0, 60) + '…' : m.m.text}`, '', 3500); if (this.view?.k === 'main') this.refresh(); } break;
      }
      case 'hist': { const L = this.log.get(m.g) ?? { list: [], more: false, loaded: false }; L.list = m.before ? [...m.list, ...L.list] : m.list; L.more = m.more; L.loaded = true; this.log.set(m.g, L); if (this.view?.k === 'chat' && this.view.g === m.g) this.showLog(!m.before); break; }
      case 'voice': { const g = this.group(m.g); if (g) g.voice = m.on; if (m.started && g) say(t('שיחה קולית התחילה ב{1} ({0})', m.started, g.name), '', 3500); if (this.voice.group === m.g && !m.on.includes(this.me())) this.voice.stop(); if (this.view && (this.view.k !== 'chat' || this.view.g === m.g)) this.refresh(); break; }
      case 'news': say(m.k === 'ask' ? t('בקשת חברות מ{0}', m.name) : m.k === 'friend' ? t('{0} ואתם חברים עכשיו', m.name) : t('נוספת לקבוצה {1} ({0})', m.name, m.group), '', 3500); sound.tap(); break;
      case 'ok': if (m.what === 'asked') say(t('בקשת החברות נשלחה')); else if (m.what === 'group') this.chat(m.g); break;
      default: return false;
    }
    this.pillKey = ''; this.tick(); this.changed(); return true;
  }
  lost() { if (this.voice.group) this.rejoin = 1; }
  reset() { this.voice.stop(); this.friends = []; this.groups = []; this.on.clear(); this.log.clear(); this.view = null; this.rejoin = 0; this.pill.hidden = true; }
  private open(k: 'main' | 'chat' | 'group' | 'person' | 'other', g: number, title: string, body: string, click: (d: DOMStringMap, b: HTMLElement) => void, o: Parameters<typeof sheet>[4] = {}) { const v = { k, g }; const s = sheet(title, body, click, () => { if (this.view === v) { this.view = null; this.s = null; } }, o); this.view = v; this.s = s; return s; }
  /** Draws the open list again, keeping what is being typed. */
  private refresh() {
    const v = this.view; if (!v) return; if (v.k === 'main') { const l = this.s?.querySelector('.dyn'); if (l) l.innerHTML = this.lists(); } else if (v.k === 'chat') { if (!this.group(v.g)) return closeSheet(); const b = this.s?.querySelector('.callbar'); if (b) b.innerHTML = this.callBar(v.g); } else if (v.k === 'group') { if (!this.group(v.g)) return this.main(); const l = this.s?.querySelector('.dyn'); if (l) l.innerHTML = this.memberList(v.g); }
  }

  // ---- friends and groups
  private where(id: number) { const o = this.on.get(id); return !o ? t('לא מחובר') : o[1] ? `${GAME_NAME[o[1]]}${o[2] ? ' · ' + t('פרטי') : ''}` : t('בקזינו'); }
  private lists() {
    const asked = this.friends.filter((f) => f.s === 'asked'), ok = this.friends.filter((f) => f.s === 'ok').sort((a, b) => Number(this.on.has(b.id)) - Number(this.on.has(a.id))), sent = this.friends.filter((f) => f.s === 'sent'), blocked = this.friends.filter((f) => f.s === 'block');
    return (asked.length ? `<h3>${t('בקשות חברות')}</h3>` + asked.map((f) => `<div class="who"><b>${esc(f.name)}</b><button class="btn green" data-ok="${f.id}">${t('לאשר')}</button><button class="btn" data-no="${f.id}">${t('לא')}</button></div>`).join('') : '')
      + `<h3>${t('קבוצות')}</h3>` + this.groups.map((g) => `<div class="who tap" data-row data-chat="${g.id}" role="button" tabindex="0"><b>${esc(g.name)}<small>${t('{0} חברים', g.members.length)}${g.voice.length ? ` · <em>${t('{0} בשיחה', g.voice.length)}</em>` : ''}</small></b>${g.unread ? `<i class="n">${g.unread > 99 ? '99+' : g.unread}</i>` : ''}<button class="btn" data-chat="${g.id}">${t("צ'אט")}</button></div>`).join('') + `<button class="btn go" data-new>${t('קבוצה חדשה')}</button>`
      + `<h3>${t('חברים')}</h3>` + (ok.length ? ok.map((f) => { const o = this.on.get(f.id); return `<div class="who"><i class="dot ${o ? 'on' : ''}"></i><b>${esc(f.name)}<small>${this.where(f.id)}</small></b>${o?.[0] ? `<button class="btn go" data-join="${o[0]}">${t('להצטרף')}</button>` : ''}<button class="icon" data-p="${f.id}" aria-label="${t('עוד')}">${I.more}</button></div>`; }).join('') : `<p class="small">${t('עוד אין חברים כאן. כתבו למעלה שם משתמש, או לחצו על דמות בקזינו.')}</p>`)
      + (sent.length ? `<h3>${t('ממתינים לתשובה')}</h3>` + sent.map((f) => `<div class="who"><b>${esc(f.name)}</b><button class="btn" data-no="${f.id}">${t('ביטול')}</button></div>`).join('') : '')
      + (blocked.length ? `<h3>${t('חסומים')}</h3>` + blocked.map((f) => `<div class="who"><b>${esc(f.name)}</b><button class="btn" data-no="${f.id}">${t('להסיר חסימה')}</button></div>`).join('') : '');
  }
  main() {
    const s = this.open('main', 0, t('חברים וקבוצות'), `<form class="add"><input type="text" name="n" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${t('שם משתמש של חבר')}" aria-label="${t('שם משתמש של חבר')}"><button class="btn go">${t('להוסיף חבר')}</button></form><div class="dyn">${this.lists()}</div>`, (d) => {
      if (d['ok']) this.net.send({ t: 'fr_ok', id: Number(d['ok']) }); else if (d['no']) this.net.send({ t: 'fr_no', id: Number(d['no']) }); else if (d['chat']) this.chat(Number(d['chat'])); else if ('new' in d) this.create(); else if (d['join']) this.go(Number(d['join'])); else if (d['p']) this.person(Number(d['p']));
    });
    s.querySelector('form')!.addEventListener('submit', (e) => { e.preventDefault(); const i = s.querySelector<HTMLInputElement>('.add input')!, n = i.value.trim(); if (!n) return; this.net.send({ t: 'fr_add', name: n }); i.value = ''; i.blur(); });
  }
  /** A friend's own page, or somebody who was tapped in the casino. */
  person(id: number, name = this.friend(id)?.name ?? '') {
    const f = this.friend(id), mine = this.groups.filter((g) => !g.members.some((m) => m.id === id));
    this.open('person', 0, esc(name), `<p class="small">${f?.s === 'ok' ? this.where(id) : ''}</p>` + (!f ? `<button class="btn go" data-k="add">${t('להוסיף חבר')}</button>` : f.s === 'sent' ? `<p class="small">${t('בקשת החברות נשלחה')}</p>` : f.s === 'asked' ? `<button class="btn green" data-k="ok">${t('לאשר חברות')}</button>` : '')
      + (f?.s === 'ok' && mine.length ? `<h3>${t('להוסיף לקבוצה')}</h3><div class="row">${mine.map((g) => `<button class="btn" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>` : '') + (f?.s === 'ok' ? `<div class="row fill"><button class="btn" data-k="no">${t('להסיר מהחברים')}</button><button class="btn red" data-k="block">${t('לחסום')}</button></div>` : ''),
      (d) => { if (d['g']) this.net.send({ t: 'gr_add', g: Number(d['g']), id }); else if (d['k'] === 'add') this.net.send({ t: 'fr_add', id }); else if (d['k']) this.net.send({ t: 'fr_' + d['k'], id }); if (f) this.main(); else closeSheet(); }, f ? { back: () => this.main() } : {});
  }
  private pickList(list: { id: number; name: string }[]) { return list.map((f) => `<label class="check"><input type="checkbox" value="${f.id}"> ${esc(f.name)}</label>`).join(''); }
  private create() {
    const ok = this.friends.filter((f) => f.s === 'ok'), s = this.open('other', 0, t('קבוצה חדשה'), `<form class="col"><input type="text" name="n" maxlength="30" autocomplete="off" required placeholder="${t('שם הקבוצה')}" aria-label="${t('שם הקבוצה')}">${ok.length ? `<h3>${t('מי בקבוצה?')}</h3>${this.pickList(ok)}` : `<p class="small">${t('אפשר לפתוח קבוצה עכשיו ולהוסיף חברים אחר כך.')}</p>`}<button class="btn go">${t('ליצור קבוצה')}</button></form>`, () => {}, { back: () => this.main() });
    s.querySelector('form')!.addEventListener('submit', (e) => { e.preventDefault(); this.net.send({ t: 'gr_new', name: s.querySelector<HTMLInputElement>('input[name=n]')!.value, ids: [...s.querySelectorAll<HTMLInputElement>('input:checked')].map((x) => Number(x.value)) }); });
  }
  private memberList(id: number) { const g = this.group(id)!, boss = g.owner === this.me(), can = this.friends.filter((f) => f.s === 'ok' && !g.members.some((m) => m.id === f.id));
    return `<h3>${t('{0} חברים', g.members.length)}</h3>` + g.members.map((m) => `<div class="who"><b>${esc(m.name)}<small>${m.id === g.owner ? t('ניהול הקבוצה') : ''}</small></b>${m.id !== this.me() && !this.friend(m.id) ? `<button class="btn" data-add="${m.id}" data-n="${esc(m.name)}">${t('להוסיף חבר')}</button>` : ''}${boss && m.id !== this.me() ? `<button class="btn" data-kick="${m.id}">${t('להוציא')}</button>` : ''}</div>`).join('') + (can.length ? `<h3>${t('להוסיף לקבוצה')}</h3><div class="row">${can.map((f) => `<button class="btn" data-in="${f.id}">+ ${esc(f.name)}</button>`).join('')}</div>` : ''); }
  private groupSheet(id: number) {
    const g = this.group(id); if (!g) return; const boss = g.owner === this.me(); let sure = false;
    const s = this.open('group', id, esc(g.name), `${boss ? `<form class="add"><input type="text" maxlength="30" value="${esc(g.name)}" aria-label="${t('שם הקבוצה')}"><button class="btn">${t('שינוי שם')}</button></form>` : ''}<div class="dyn">${this.memberList(id)}</div><button class="btn red" data-leave>${t('לעזוב את הקבוצה')}</button>`, (d, b) => {
      if (d['add']) this.net.send({ t: 'fr_add', name: d['n'] }); else if (d['kick']) this.net.send({ t: 'gr_kick', g: id, id: Number(d['kick']) }); else if (d['in']) this.net.send({ t: 'gr_add', g: id, id: Number(d['in']) }); else if ('leave' in d) { if (!sure) { sure = true; b.textContent = t('לחצו שוב כדי לעזוב'); return; } this.net.send({ t: 'gr_leave', g: id }); this.main(); }
    }, { back: () => this.chat(id) });
    s.querySelector('form')?.addEventListener('submit', (e) => { e.preventDefault(); const i = s.querySelector('input')!; this.net.send({ t: 'gr_name', g: id, name: i.value }); i.blur(); say(t('השם שונה')); });
  }

  // ---- the chat
  private callBar(id: number) { const g = this.group(id)!, inn = this.voice.group === id, names = g.voice.map((v) => esc(g.members.find((m) => m.id === v)?.name ?? '')).join(', '); return inn ? `<span>${t('בשיחה: {0}', names)}</span><button class="btn red" data-end>${t('לצאת מהשיחה')}</button>` : g.voice.length ? `<span>${t('בשיחה: {0}', names)}</span><button class="btn green" data-call>${t('להצטרף לשיחה')}</button>` : `<span>${t('שיחה קולית לכל הקבוצה')}</span><button class="btn green" data-call>${t('להתחיל שיחה')}</button>`; }
  chat(id: number) {
    const g = this.group(id); if (!g) return this.main(); g.unread = 0;
    const s = this.open('chat', id, esc(g.name), `<div class="callbar">${this.callBar(id)}</div><div class="log" aria-live="polite"></div><div class="foot"><div class="emo" hidden>${EMOJI.map((e) => `<button data-put="${e}">${e}</button>`).join('')}</div><form class="add"><button type="button" class="btn sq" data-smile aria-label="${t('אימוג\'ים')}">${I.smile}</button><input type="text" name="m" maxlength="500" autocomplete="off" enterkeyhint="send" placeholder="${t('הודעה')}" aria-label="${t('הודעה')}"><button class="btn go sq" aria-label="${t('שליחה')}">${I.send}</button></form></div>`, (d) => { if ('smile' in d) { const e = this.s!.querySelector<HTMLElement>('.emo')!, box = this.s!.querySelector<HTMLElement>('.log')!; e.hidden = !e.hidden; if (!e.hidden) this.s!.querySelector('input')!.blur(); box.scrollTop = box.scrollHeight; } else if (d['put']) { const i = this.s!.querySelector<HTMLInputElement>('input[name=m]')!; if (i.value.length < 490) i.value += d['put']; } else if ('call' in d) void this.join(id); else if ('end' in d) this.hangUp(); else if ('more' in d) this.net.send({ t: 'gr_hist', g: id, before: this.log.get(id)?.list[0]?.id ?? 0 }); else if ('members' in d) this.groupSheet(id); }, { cls: 'chat', back: () => this.main(), head: `<button class="icon" data-members aria-label="${t('חברי הקבוצה')}">${I.people}</button>` });
    s.querySelector('form')!.addEventListener('submit', (e) => { e.preventDefault(); const i = s.querySelector<HTMLInputElement>('input[name=m]')!, text = i.value.trim(); if (!text) return; this.net.send({ t: 'gr_msg', g: id, text }); i.value = ''; });
    if (this.log.get(id)?.loaded) this.showLog(true); this.net.send({ t: 'gr_hist', g: id, before: 0 }); this.changed();
  }
  private msgHtml(m: Msg) { const own = m.u === this.me(), d = new Date(m.at), day = d.toDateString() !== new Date().toDateString(); return `<div class="m ${own ? 'own' : ''}">${own ? '' : `<b>${esc(m.name)}</b>`}<span dir="auto"${/^(\p{Extended_Pictographic}[\u{fe0f}\u{1f3fb}-\u{1f3ff}\u200d]*){1,6}$/u.test(m.text) ? ' class="big"' : ''}>${esc(m.text)}</span><time>${day ? `${d.getDate()}/${d.getMonth() + 1} ` : ''}${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</time></div>`; }
  private showLog(end: boolean) {
    const L = this.log.get(this.view!.g)!, box = this.s?.querySelector<HTMLElement>('.log'); if (!box) return; const from = box.scrollHeight - box.scrollTop; box.innerHTML = (L.more ? `<button class="btn" data-more>${t('הודעות קודמות')}</button>` : '') + (L.list.length ? L.list.map((m) => this.msgHtml(m)).join('') : `<p class="small">${t('עוד אין הודעות. כתבו את הראשונה.')}</p>`); box.scrollTop = end ? box.scrollHeight : box.scrollHeight - from;
    const last = L.list.at(-1); if (last) this.net.send({ t: 'gr_read', g: this.view!.g, id: last.id });
  }
  private addMsgs(list: Msg[], end: boolean) { const box = this.s?.querySelector<HTMLElement>('.log'); if (!box) return; box.querySelector('p.small')?.remove(); const low = box.scrollHeight - box.scrollTop - box.clientHeight < 80; for (const m of list) box.append(el(this.msgHtml(m))); if (end && (low || list.some((m) => m.u === this.me()))) box.scrollTop = box.scrollHeight; }

  // ---- the call
  async join(id: number) {
    try { await this.voice.start(id); this.net.send({ t: 'v_join', g: id }); } catch (e) { say(t({ mic_denied: 'צריך לאשר גישה למיקרופון כדי לדבר', no_mic: 'לא נמצא מיקרופון במכשיר הזה', no_voice: 'המכשיר הזה לא תומך בשיחה קולית' }[(e as Error).message] ?? 'אי אפשר עכשיו'), '', 3500); }
  }
  hangUp() { this.net.send({ t: 'v_leave' }); this.voice.stop(); this.pillKey = ''; this.tick(); this.refresh(); }
  /** The small bar that shows the call while playing, with who is speaking now. */
  tick() {
    const g = this.voice.group ? this.group(this.voice.group) : undefined; if (!g) { if (!this.pill.hidden) this.pill.hidden = true; return; } const now = performance.now(), who = g.voice.filter((v) => now - (this.voice.heard.get(v) ?? -1e4) < 350).map((v) => g.members.find((m) => m.id === v)?.name ?? ''), k = [g.voice.length, who, this.voice.muted, this.voice.level > 0.012].join('|'); if (k === this.pillKey && !this.pill.hidden) return; this.pillKey = k; this.pill.hidden = false;
    this.pill.innerHTML = `<button class="lab" data-k="open"><b>${esc(g.name)}</b><small>${who.length ? t('נשמע עכשיו: {0}', esc(who.join(', '))) : t('{0} בשיחה', g.voice.length)}</small></button><button class="icon ${this.voice.muted ? 'bad' : this.voice.level > 0.012 ? 'live' : ''}" data-k="mute" aria-label="${t(this.voice.muted ? 'להפעיל מיקרופון' : 'להשתיק מיקרופון')}">${this.voice.muted ? I.micOff : I.mic}</button><button class="icon hang" data-k="end" aria-label="${t('לצאת מהשיחה')}">${I.call}</button>`;
  }
}
