import '@fontsource-variable/rubik';
import './style.css';
import * as THREE from 'three';
import { BJ, GAMES, PLAZA_Z, SEATS, WINGS, aisleOf, walkable, type Game } from '../shared/layout.ts';
import { AGES, EYES, EYE_SHAPES, HEIGHTS, BEARDS, BUILDS, CHINS, COLORS, EXTRAS, FACES, HAIRS, HAIR_COLORS, OUTFITS, SKINS, STACHES, randomLook, type Look } from '../shared/look.ts';
import { rankOf } from '../shared/cards.ts';
import { TIERS, capOf, MAX_X } from '../shared/crash.ts';
import { Net, api, type Pub } from './net.ts';
import { callOut, sound, volumes, wake, muffle } from './sound.ts';
import { en, t as tr } from './i18n.ts';
import { save, settings, type Settings } from './settings.ts';
import { SocialUi } from './social.ts';
import { PersonCard } from './person.ts';
import { I, closeSheet, el, esc, say, sheet, toast, ui } from './ui.ts';
import { blackjackHands, cameUp, pokerHands } from './hands.ts';
import { SLICES } from '../shared/wheel.ts';
import { colorOf } from '../shared/roulette.ts';
import { whoWon, whyLost } from './why.ts';
import { staked } from './stake.ts';
import { HAND_NAMES, category, score } from '../shared/poker.ts';
import { SLOT_MAX, SLOT_PAYS } from '../shared/slots.ts';
import { loadPeople } from './three/people.ts';
import { CHIPS, chipName } from './three/pieces.ts';
import { LAST, TOP_Y, money, multiplier, type TableView } from './three/tables.ts';
import { FONT, GAME_COLOR, GAME_NAME } from './three/textures.ts';
import type { Mode } from './three/view.ts';
import { DANCES } from './three/dance.ts';
import { EMOJI, EMOTES, EMOTE_LIST, type Emote } from '../shared/emotes.ts';
import { World } from './three/world.ts';

document.documentElement.lang = en ? 'en' : 'he'; document.documentElement.dir = en ? 'ltr' : 'rtl';
const WHY: Record<string, string> = {
  bad_name: 'שם משתמש: 2 עד 16 אותיות או ספרות', bad_pass: 'סיסמה: לפחות 6 תווים', name_taken: 'השם הזה כבר תפוס', wrong: 'שם המשתמש או הסיסמה לא נכונים', slow_down: 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', server: 'השרת לא עונה כרגע. נסו שוב',
  max_fly: 'ההימור המרבי הוא 1,000,000', no_chips: 'אין מספיק צ\'יפים', closed: 'ההימורים סגורים', max_bet: 'ההימור המרבי הוא 10,000', no_bet_there: 'אפשר לשים צ\'יפים רק על יד שכבר יש עליה הימור', no_bet: 'קודם שמים הימור', seat_taken: 'הכיסא תפוס', full: 'אין מקום לעמוד בשולחן הזה', private: 'זה שולחן פרטי', no_table: 'השולחן כבר נסגר', not_turn: 'זה לא התור שלך', too_late: 'מאוחר מדי, הטיל התרסק', enough: 'יש לך עדיין צ\'יפים', not_now: 'אי אפשר עכשיו', slot_max: 'ההימור המרבי במכונה הוא 1,000', min_raise: 'ההעלאה קטנה מדי',
  bot: 'הבוט מסיים את הסיבוב במקומך',
  slow_fx: 'רגע, לאט יותר',
  no_user: 'אין משתמש כזה', self: 'זה המשתמש שלך', friends_already: 'אתם כבר חברים', too_many: 'הגעתם למספר המרבי', not_friend: 'אפשר להוסיף לקבוצה רק חברים', not_owner: 'רק מי שמנהל את הקבוצה יכול', no_group: 'הקבוצה הזאת כבר לא קיימת', bad_group_name: 'צריך שם לקבוצה', call_full: 'השיחה מלאה',
};
const why = (k: string) => tr(WHY[k] ?? 'אי אפשר עכשיו');

// ---- state
let W: World; const net = new Net();
let chips = 0, inPlay = 0, online = 1, tables: [number, Game, number, number, number, number][] = [], chip = 25, refill = { below: 100, to: 5000 }, signedIn = false, seenMe = false, fresh = false;
let placeAt = 0;
let lastBets: Partial<Record<Game, any[]>> = {}, autoX = localStorage.getItem('auto') ?? '', lastTurn = '', lastBal = 0;
/** From the street through the lobby into the casino. */
const walkIn = () => { const b = me(); if (b && !b.pub.table && b.p.root.position.z > PLAZA_Z + 3) W.view.walkIn(); };
/** Where this player's character was, so that a page that the phone has closed in the background goes on from there. */
let seated = false, resuming = false, hiddenAt = 0;
function keepPlace() {
  const b = me(), t = mine(); if (!b || W.view.intro) return; const p = b.p.root.position, q = t && b.pub.table ? aisleOf(t.info.game, t.info.idx, b.tx, b.tz) : { x: p.x, z: p.z, ry: b.p.root.rotation.y };
  localStorage.setItem('place', JSON.stringify({ id: W.me, x: +q.x.toFixed(2), z: +q.z.toFixed(2), ry: +q.ry.toFixed(2), t: Date.now() }));
}
function resume() {
  try { const q = JSON.parse(localStorage.getItem('place') ?? 'null'), b = me(); if (!q || !b || q.id !== W.me || Date.now() - q.t > 6 * 3600_000) return false; if (b.p.root.position.z < PLAZA_Z + 3) return true; resuming = true; net.send({ t: 'resume', x: q.x, z: q.z, ry: q.ry }); return true; } catch { return false; }
}
const me = () => W.crowd.all.get(W.me);
const mine = () => W.myTable();
const act = (a: any) => net.send({ t: 'act', a });
const social = new SocialUi(net, () => W.me, (id) => go({ table: id }), () => { who.draw(); draw(); });
const who = new PersonCard(social, (m) => net.send(m)), whoAt = new THREE.Vector3();
let raiseTo = 0, raiseKey = '';

// ---- the parts of the screen
const top = el(`<div id="top"><div id="bal" class="glass" aria-live="polite"></div><div id="where"></div><button class="icon glass" id="pals" aria-label="${tr('חברים וקבוצות')}">${I.people}<i class="n" hidden></i></button><button class="icon glass" id="gear" aria-label="${tr('הגדרות')}">${I.gear}</button><button class="icon glass" id="menu" aria-label="${tr('תפריט')}">${I.menu}</button></div>`);
const modes = el(`<div id="modes" class="glass" role="group" aria-label="${tr('מבט')}"><button data-m="eyes">${I.behind}${tr('מאחור')}</button><button data-m="close">${I.zoom}${tr('מקרוב')}</button><button data-m="float">${I.fly}${tr('ריחוף')}</button></div>`);
const bottom = el('<div id="bottom"><div id="panel" class="glass"></div></div>'), panel = bottom.firstElementChild as HTMLElement;
const seats = el('<div id="seats" hidden></div>');
const lineBtn = el(`<div id="line"><button class="glass leave" data-f="leave">${I.exit}${tr('יציאה')}</button><output class="sum" hidden><small>${tr('הימרת בסבב')}</small><b dir="ltr">0</b></output><button class="glass" data-f="puff">${I.puff}${tr('שאיפה')}</button><button class="glass" data-f="ash">${I.ash}${tr('לאפר')}</button><button class="glass" data-f="sip">${I.beer}${tr('לגימה')}</button><button class="glass" data-f="menu" aria-label="${tr('מה הדמות עושה')}">${I.smile}</button></div>`), stick = el('<div id="stick"><i></i></div>'), knob = stick.firstElementChild as HTMLElement;
const updown = el(`<div id="updown"><button class="icon glass" data-u="1" aria-label="${tr('למעלה')}">${I.up}</button><button class="icon glass" data-u="-1" aria-label="${tr('למטה')}">${I.down}</button></div>`);

// ---- sign in
let login: HTMLElement | null = null;
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone || /Casino81App/.test(navigator.userAgent), ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
function showLogin(note = '') {
  signedIn = false; who.close(); ui.replaceChildren(toast); let up = !localStorage.getItem('name');
  const name = localStorage.getItem('name') ?? '';
  login = el(`<div id="login"><form class="glass" autocomplete="on"><h1 dir="ltr">CASINO 81</h1><p class="sub">${tr('קזינו תלת ממדי עם חברים')}</p>
    <label class="f">${tr('שם משתמש')}<input type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" required value="${esc(name)}"></label>
    <label class="f">${tr('סיסמה')}<span class="pw"><input type="password" name="password" minlength="6" maxlength="200" required><button type="button" id="eye">${tr('הצג')}</button></span></label>
    <label class="check"><input type="checkbox" name="remember" checked> ${tr('לזכור אותי במכשיר הזה')}</label><div class="err" role="alert">${esc(note)}</div>
    <button class="btn go" id="send"></button><button type="button" class="swap"></button>
    <p class="small">${tr("משחקים בצ'יפים של משחק בלבד. אין כאן כסף אמיתי, הפקדות או משיכות.")}<br>${tr('18+ · יש במשחק הימורים, אלכוהול, עישון וסמים בדויים')}</p>${standalone ? '' : `<p class="small">${ios ? tr('להתקנה באייפון: לחצו על שיתוף ואז על "הוספה למסך הבית".') : /Android/.test(navigator.userAgent) ? `<a href="/casino-81.apk" download>${tr('הורדת האפליקציה לאנדרואיד')}</a>` : ''}</p>`}</form></div>`);
  const f = login.querySelector('form')!, pw = f.elements.namedItem('password') as HTMLInputElement, err = f.querySelector('.err')!, send = f.querySelector<HTMLButtonElement>('#send')!, swap = f.querySelector('.swap')!;
  const mode = () => { send.textContent = tr(up ? 'הרשמה וכניסה' : 'כניסה לקזינו'); swap.textContent = tr(up ? 'כבר יש לי משתמש' : 'משתמש חדש? להרשמה'); pw.autocomplete = up ? 'new-password' : 'current-password'; };
  mode(); swap.addEventListener('click', () => { up = !up; err.textContent = ''; mode(); });
  f.querySelector('#eye')!.addEventListener('click', (e) => { pw.type = pw.type === 'password' ? 'text' : 'password'; (e.target as HTMLElement).textContent = tr(pw.type === 'password' ? 'הצג' : 'הסתר'); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); wake(); send.disabled = true; err.textContent = '';
    try {
      const r = await api(up ? 'register' : 'login', { name: (f.elements.namedItem('username') as HTMLInputElement).value, password: pw.value, remember: (f.elements.namedItem('remember') as HTMLInputElement).checked });
      localStorage.setItem('name', r.user.name); fresh = up; enter();
    } catch (x) { err.textContent = why((x as Error).message in WHY ? (x as Error).message : 'server'); send.disabled = false; }
  });
  ui.prepend(login); demo(); here();
}
/** The sign-in page tells the server now and then that it is open, with a random id only, so that visitors can be counted. */
const visit = Math.random().toString(36).slice(2, 12) + Date.now().toString(36); let visiting = false;
function here(gone = false) { if (gone && !visiting) return; if (!gone && (signedIn || document.hidden || !login)) return; visiting = !gone; fetch('/api/here', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: visit, gone }), keepalive: true }).catch(() => {}); }
setInterval(() => here(), 30_000);
/** A few made-up guests, so the casino behind the sign-in form isn't empty. They exist only on this screen. */
function demo() {
  W.crowd.clear(); W.me = 0; W.view.drift = true; W.dressing(null); W.view.mode = 'float';
  const list: typeof tables = []; let id = -1; for (const g of GAMES) for (let i = 0; i < WINGS[g].minTables; i++) list.push([id--, g, i, 0, 0, 5]); W.setTables(list);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), p = (n: number, o: Partial<Pub>) => W.crowd.upsert({ id: -100 - n, name: '', look: randomLook(r), x: 0, z: 0, ry: 0, table: 0, seat: -1, stand: -1, mode: 'eyes', away: false, ...o }, false);
  [[4, 3, 1], [4.8, 3.6, -2.2], [-4.2, -3, 0.6], [-3.6, -3.9, -0.8], [5.5, -4.6, 2], [-6, 4, 1.4]].forEach(([x, z, ry], i) => p(i, { x, z, ry })); [[-1, 1], [-1, 3], [-2, 2], [-5, 1], [-5, 3], [-7, 3], [-9, 2], [-10, 4]].forEach(([t, seat], i) => p(20 + i, { table: t, seat }));
}
function enter() {
  login?.remove(); login = null; signedIn = true; here(true); seenMe = false; W.crowd.clear(); W.view.drift = false; W.view.mode = 'eyes'; W.view.yaw = Math.PI; W.view.pitch = -0.02; W.view.intro = 0; W.view.blend(); besideKey = ''; joinBtn.hidden = true; ui.replaceChildren(joinBtn, stick, updown, bottom, lineBtn, seats, top, modes, social.pill, toast, lostBox); net.start();
}

// ---- messages from the server
net.onMessage = (m) => {
  switch (m.t) {
    case 'hello': { if (build && m.v && m.v !== build) return location.reload(); build = m.v; const was = mine()?.info.id ?? 0; W.me = m.me.id; chips = m.me.chips; inPlay = m.me.inPlay; online = m.online; refill = m.refill; lastBal = chips + inPlay; W.crowd.clear(); W.crowd.upsert(m.me, true); if (unsaved && !same(unsaved, m.me.look)) net.send({ t: 'look_as', look: unsaved }); else unsaved = null; dress(); if (!seenMe) { seenMe = true; if (m.me.table) seated = true; else if (fresh) { fresh = false; lookSheet(true); } else if (!resume()) walkIn(); } else if (was && was !== m.me.table) { hideResult(); W.view.yaw = m.me.ry; W.view.pitch = -0.05; if (W.view.mode === 'close') setMode('eyes'); }
      if (document.hidden) net.send({ t: 'away', s: (Date.now() - hiddenAt) / 1000 }); net.send({ t: 'mode', mode: W.view.mode }); draw(); break; }
    case 'bot': say(m.d > 0 ? tr('הבוט סיים את הסיבוב במקומך: זכית ב-{0}', money(m.d)) : m.d < 0 ? tr('הבוט סיים את הסיבוב במקומך: הפסדת {0}', money(-m.d)) : tr('הבוט סיים את הסיבוב במקומך, וההימור חזר'), m.d > 0 ? 'win' : m.d < 0 ? 'lose' : '', 5200); break;
    case 'tables': tables = m.list; if (m.online) online = m.online; W.setTables(m.list); if (seated && mine()) { seated = false; W.view.yaw = me()!.try; if (settings.toClose) setMode('close'); else W.view.pitch = lookDown(); } draw(); break;
    case 'people': for (const p of m.add as Pub[]) { const was = W.crowd.all.get(p.id)?.pub.table; W.crowd.upsert(p, p.id === W.me); if (p.id === W.me && was !== p.table) moved(was ?? 0, p.table); if (p.id === W.me) { if (unsaved && same(unsaved, p.look)) unsaved = null; if (editing) dress(); draw(); } } for (const [i, x, z, r] of m.mv) W.crowd.move(i, x, z, r); for (const i of m.gone) W.crowd.remove(i); break;
    case 'table': remember(m); W.table(m); if (mine()?.info.id === m.id) after(m); break;
    case 'me': chips = m.chips; inPlay = m.inPlay; draw(); break;
    case 'at': { const b = me(); if (b && !b.path.length) { b.p.root.position.x = b.tx = m.x; b.p.root.position.z = b.tz = m.z; if (m.ry !== undefined) { b.p.root.rotation.y = b.try = W.view.yaw = m.ry; W.view.pitch = -0.05; } else if (resuming) walkIn(); } resuming = false; break; }
    case 'fx': W.crowd.fx(m.id, m.e, m.id === W.me); if (m.id === W.me) mineFx(m.e); break;
    case 'no': say(why(m.why)); draw(); break;
    default: social.onMessage(m);
  }
};
net.onState = (s) => {
  document.getElementById('offline')?.remove(); clearTimeout(offT);
  if (s === 'out') { closeSheet(); social.reset(); net.stop(); return showLogin(tr('צריך להיכנס שוב')); }
  if (s === 'on') return; social.lost(); if (s === 'off') { offT = window.setTimeout(offline, document.hidden ? 0 : 900); return; } offline(true);
};
let build = ''; // of the page, as the server named it
let offT = 0, lostGl = 0;
/** Shown while there is no connection. A short break shows nothing, and after a while the player can also start the page again. */
function offline(other = false) {
  document.getElementById('offline')?.remove();
  const s = other ? 'other' : 'off', o = el(`<div id="offline"><div class="glass">${s === 'other' ? `<b>${tr('המשתמש הזה פתוח עכשיו במכשיר אחר')}</b><button class="btn go">${tr('לשחק כאן')}</button>` : `<b>${tr('מתחבר מחדש…')}</b><span class="small">${mine() ? tr('הכיסא שלך נשמר') : tr('עוד רגע חוזרים לקזינו')}</span><button class="btn go" hidden>${tr('לנסות עכשיו')}</button>`}</div></div>`), b = o.querySelector('button')!; let n = 0;
  b.addEventListener('click', () => { if (!other && ++n > 1) return location.reload(); if (other) o.remove(); net.start(); }); if (!other) setTimeout(() => (b.hidden = false), 5000); ui.append(o);
};
/** The message about a round belongs to its table, so it goes when the player leaves it. */
const hideResult = () => { clearTimeout(lostT); lostBox.hidden = true; };
function moved(was: number, now: number) {
  hideResult();
  if (now) { closeSheet(); const b = me()!; setTimeout(() => { if (mine()?.info.id === now && W.view.mode === 'eyes') { W.view.yaw = b.try; if (settings.toClose) setMode('close'); else { W.view.pitch = lookDown(); W.view.blend(); } } }, Math.min(2900, b.path.length ? 2700 : 0)); } else if (was) { if (W.view.mode === 'close') setMode('eyes'); W.view.pitch = -0.03; }
  draw();
}
/** Keeps the bets of the round, for the "same again" button. */
function remember(m: any) {
  const t = W.tables.get(m.id), o = t?.msg; if (!t || t !== mine() || !o || o.s.phase !== 'bet' || m.s.phase === 'bet' || t.info.game === 'poker' || t.info.game === 'slots') return; const g = t.info.game, L: any[] = [];
  if (g === 'blackjack') m.s.spots.forEach((s: any, seat: number) => { if (s?.p === W.me) L.push({ t: 'bet', seat: seat === me()?.pub.seat ? 'own' : seat, own: true, amt: s.hands[0].bet }); }); else if (g === 'crash') for (const [p, a] of m.s.bets) { if (p === W.me) L.push({ t: 'bet', amt: a }); } else for (const [p, spot, a] of m.s.bets) if (p === W.me) L.push({ t: 'bet', spot, amt: a });
  if (L.length) lastBets[g] = L;
}
/** Says how the round ended for this player, in every game alike. After a loss there is a button for the reason, for whoever wants it. */
const lostBox = el<HTMLDivElement>('<div id="lost" class="glass" role="status" hidden></div>'); let lostT = 0;
function result(kind: 'win' | 'lose' | 'push', text: string, ms: number, high = false) {
  toast.classList.remove('on'); lostBox.className = `glass ${kind}`; lostBox.innerHTML = `<b>${text}</b>`; lostBox.classList.toggle('mid', !high && W.view.mode !== 'close'); lostBox.hidden = false; clearTimeout(lostT); lostT = ms > 1e6 ? window.setTimeout(() => lostBox.classList.remove('mid'), 3500) /* it stays until the player goes on, so it moves up and leaves the table in view */ : window.setTimeout(() => (lostBox.hidden = true), ms);
}
function lost(t: TableView, m: any, n: number, ms: number, g: string = t.info.game) {
  const seat = Math.max(0, me()?.pub.seat ?? 0); result('lose', tr('הפסדת {0}', money(n)), ms, g === 'slots'); const b = el<HTMLButtonElement>(`<button class="btn">${tr('למה?')}</button>`); lostBox.append(b);
  b.onclick = () => { sound.tap(); lostBox.hidden = true; sheet(tr('למה הפסדת {0}', money(n)), `<div class="why">${whyLost(m, g, W.me, seat, (p) => esc(W.crowd.all.get(p)?.pub.name ?? tr('שחקן')), money)}</div>`, () => {}, () => {}, { cls: 'whys' }); };
}
/** The end of a round: `stake` was put down and `back` came back. */
function ended(t: TableView, m: any, stake: number, back: number, high = false) {
  const d = back - stake, stay = !high && t.msg?.s.phase === 'show' ? 9e8 : 0; // the table waits for the player, and so does its message
  if (d < 0) lost(t, m, -d, stay || (high ? 5000 : 9500)); else if (d > 0) result('win', tr('זכית ב-{0}', money(d)), stay || (high ? 4500 : 5500), high); else result('push', tr('תיקו, ההימור חזר'), stay || 4000, high);
}
function after(m: any) {
  const s = m.s, t = mine()!, k = t.info.id + ':' + s.round;
  if (t.info.game === 'slots') {
    const x = s.m[me()?.pub.seat ?? 0]; if (x?.p !== W.me) return draw(); if (x.back === null) { lastTurn = 'g' + x.n; lostBox.hidden = true; } else if (lastTurn !== 's' + x.n) { const live = lastTurn === 'g' + x.n; lastTurn = 's' + x.n; if (live) ended(t, m, x.bet, x.back, true); } return draw();
  }
  if (t.info.game === 'poker' && s.turn >= 0 && s.seats[s.turn]?.p === W.me) { const q = 't' + k + s.phase + s.cur + s.pot; if (lastTurn !== q) { lastTurn = q; W.view.cine = false; W.view.self = 0; sound.turn(); if (settings.vibrate) navigator.vibrate?.(60); } }
  if ((s.phase === 'spin' || s.phase === 'deal' || s.phase === 'bet' || s.phase === 'wait' || s.phase === 'pre' || (s.phase === 'fly' && lastTurn[0] !== 'c')) && !lostBox.hidden) lostBox.hidden = true;
  if (s.phase === 'show' && lastTurn !== 'w' + k) {
    if (t.info.game === 'roulette') { const n = s.result as number, c = colorOf(n); setTimeout(() => callOut(n ? `${n}, ${c === 'red' ? 'אדום' : 'שחור'}` : 'אפס', n ? `${n}, ${c}` : 'zero'), 350); }
    if (t.info.game === 'roulette') setTimeout(draw, 6060); lastTurn = 'w' + k; let stake = 0, back = 0; if (t.info.game === 'crash') { const b = s.bets.find((x: any) => x[0] === W.me); if (b && !b[2]) { stake = b[1]; } else stake = back = 0; } else { const w = s.wins.find((x: any) => x[0] === W.me); if (w) { stake = w[1]; back = w[2]; } }
    if (stake) { const g = t.info.game; setTimeout(() => { if (mine() === t) ended(t, m, stake, back); }, g === 'blackjack' ? 900 : g === 'poker' ? 1100 : g === 'crash' ? 500 : g === 'roulette' ? 6100 : 1000); }
  }
  if (t.info.game === 'crash') { const b = s.bets.find((x: any) => x[0] === W.me); if (b?.[2] && lastTurn !== 'c' + k) { lastTurn = 'c' + k; result('win', tr('יצאת ב-{0}, זכית ב-{1}', `<span dir="ltr">${b[2].toFixed(2)}x</span>`, money(b[3] - b[1])), 4500, true); } }
  if (t.info.game === 'blackjack' && s.turn && s.spots[s.turn.seat]?.p === W.me && lastTurn !== 't' + k + s.turn.seat + s.turn.hand) { lastTurn = 't' + k + s.turn.seat + s.turn.hand; W.view.cine = false; W.view.self = 0; sound.turn(); if (settings.vibrate) navigator.vibrate?.(60); }
  draw();
}

// ---- the panel at the bottom
const MONEY = () => chips;
function chipRow(on: boolean, max = Infinity) { return `<div class="row scroll">${CHIPS.filter(([v]) => v <= max).map(([v, c]) => `<button class="chip ${v === chip ? 'on' : ''}" style="--c:${c}" data-chip="${v}" aria-label="${v}" ${!on || v > MONEY() || v > max ? 'disabled' : ''}>${chipName(v)}</button>`).join('')}</div>`; }
const time = (t: TableView) => (t.left() > 0 ? '<span class="time" data-time></span>' : '');
let html = '', drawn = 0, padKey = '', padPx = 0;
/** The numbers that came up in roulette, the newest first. A tap opens all of them. */
let seatsHtml = ''; const pastRow = (h: number[]) => `<button data-past aria-label="${tr('המספרים האחרונים')}">${h.slice(0, 20).map((n) => cameUp('roulette', n)).join('')}</button>`;
function pastSheet() {
  const h: number[] = mine()?.msg?.s.history ?? []; if (!h.length) return; const N = h.length, of = (f: (n: number) => boolean) => h.filter(f).length, times = new Map<number, number>(); for (const n of h) times.set(n, (times.get(n) ?? 0) + 1);
  const cell = (name: string, k: number) => `<div><small>${tr(name)}</small><b>${k}</b><small dir="ltr">${Math.round((k / N) * 100)}%</small></div>`, top = [...times].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  sheet(tr('המספרים האחרונים'), `<p class="small">${tr('{0} סיבובים בשולחן הזה, החדש ביותר ראשון', N)}</p><div class="pastall">${h.map((n) => cameUp('roulette', n)).join('')}</div><div class="paststat">${cell('אדום', of((n) => colorOf(n) === 'red'))}${cell('שחור', of((n) => colorOf(n) === 'black'))}${cell('אפס', of((n) => n === 0))}</div><div class="paststat">${cell('זוגי', of((n) => n > 0 && n % 2 === 0))}${cell('אי זוגי', of((n) => n % 2 === 1))}${cell('1 עד 18', of((n) => n > 0 && n < 19))}${cell('19 עד 36', of((n) => n > 18))}</div>${top.length ? `<h3>${tr('יצאו הכי הרבה')}</h3><div class="pasttop">${top.map(([n, k]) => `<span>${cameUp('roulette', n)}<small dir="ltr">×${k}</small></span>`).join('')}</div>` : ''}<p class="small">${tr('כל סיבוב מוגרל מחדש, והמספרים הקודמים לא משפיעים על הבא.')}</p>`, () => {});
}
seats.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-past]')) { wake(); pastSheet(); } });
/** The counter of everything put down in this round. It runs up with every chip. */
const sumBox = lineBtn.querySelector<HTMLElement>('.sum')!, sumNo = sumBox.querySelector('b')!; let sumTo = 0, sumNow = 0, sumKey = '', sumRun = 0;
function countTo(n: number, key: string) {
  const other = key !== sumKey; if (n === sumTo && !other) return; const up = n > sumTo || (other && n > 0); sumKey = key; sumTo = n; cancelAnimationFrame(sumRun); if (other || n < sumNow) sumNow = other && n ? 0 : n;
  sumBox.classList.toggle('none', !n); if (up) sumBox.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  const from = sumNow, t0 = performance.now(), run = () => { const k = Math.min(1, (performance.now() - t0) / 420), e = 1 - (1 - k) ** 3; sumNow = k < 1 ? Math.round(from + (sumTo - from) * e) : sumTo; sumNo.textContent = money(sumNow); if (k < 1) sumRun = requestAnimationFrame(run); }; run();
}
function draw() { if (!drawn) drawn = requestAnimationFrame(() => { drawn = 0; paint(); }); }
function paint() {
  if (!signedIn) return;
  const t = mine(), b = me(), v = W.view.mode;
  document.getElementById('bal')!.innerHTML = `<i></i>${money(chips)}${inPlay ? `<small>+${money(inPlay)}</small>` : ''}`; const nb = social.badge(), bd = top.querySelector<HTMLElement>('#pals .n')!; bd.hidden = !nb; bd.textContent = nb > 99 ? '99+' : String(nb);
  document.getElementById('where')!.textContent = t ? `${GAME_NAME[t.info.game]} · ${tr(t.info.game === 'slots' ? 'מכונות {0}' : 'שולחן {0}', t.info.idx + 1)}${t.info.solo ? ' · ' + tr('פרטי') : ''}` : tr('{0} בקזינו', online);
  modes.querySelectorAll<HTMLButtonElement>('button').forEach((x) => { x.classList.toggle('on', x.dataset['m'] === v); x.setAttribute('aria-pressed', String(x.dataset['m'] === v)); x.disabled = x.dataset['m'] === 'close' && !t; });
  let h = '';
  const low = chips + inPlay < refill.below ? `<button class="btn green" data-a="refill">${tr("לקבל {0} צ'יפים חינם", money(refill.to))}</button>` : '';
  if (!t || !b) h = `<div class="line">${tr(v === 'float' ? 'העיניים מרחפות והדמות נשארת במקום' : "גררו כדי להסתכל, והזיזו את הג'ויסטיק כדי ללכת")}</div><div class="row fill">${low}<button class="btn go" data-a="games">${tr('לבחור משחק')}</button></div>`;
  else {
    const S = t.msg?.s, g = t.info.game, seat = b.pub.seat, can = S?.phase === 'bet', bar: string[] = [], L = lastBets[g]?.reduce((a, x) => a + x.amt, 0) ?? 0; const big = !S || v === 'close' ? '' : g === 'blackjack' ? blackjackHands(S, W.me) : g === 'poker' ? pokerHands(S, W.me, (p) => esc(W.crowd.all.get(p)?.pub.name ?? tr('שחקן'))) : ''; let line = '', row = '';
    const again = (has: boolean) => (!has && L && L <= chips ? `<button class="btn" data-a="again">${tr('שוב {0}', money(L))}</button>` : ''), ready = S?.ready?.includes(W.me), names = (p: number) => esc(W.crowd.all.get(p)?.pub.name ?? tr('שחקן'));
    if (!S) line = tr('רגע, השולחן נטען…');
    else if (b.pub.bot) line = tr('הבוט מסיים את הסיבוב במקומך');
    else if (g === 'blackjack') {
      const all = S.spots.filter((s: any) => s?.p === W.me) as any[], turn = S.turn && S.spots[S.turn.seat], myTurn = turn?.p === W.me, own = myTurn ? turn : all[0] ?? null, backs = S.spots.flatMap((s: any, i: number) => (s && s.p !== W.me ? [[i, s] as const] : []));
      if (can) {
        const staked = own || backs.some(([, s]: any) => s.hands[0].backs.some((x: any) => x[0] === W.me)); line = own ? (ready ? tr('ממתינים לשאר השחקנים') : tr('אפשר להוסיף עוד, או לחלק קלפים')) : tr(seat >= 0 ? "שימו צ'יפים על עיגול אחד או יותר" : 'אפשר להמר על ידיים של אחרים'); bar.push(chipRow(true)); if (backs.length) bar.push(`<div class="row scroll backs"><span>${tr('להמר {0} על היד של:', money(chip))}</span>${backs.map(([i, s]: any) => `<button class="btn" data-back="${i}">${names(s.p)}</button>`).join('')}</div>`);
        row = (seat >= 0 ? `<button class="btn ${own ? '' : 'go'}" data-a="own">${own ? '+ ' + money(chip) : tr('להמר {0}', money(chip))}</button>` : '') + again(!!staked) + (staked ? `<button class="btn" data-a="clear">${tr('ניקוי')}</button>` : '') + (own ? `<button class="btn go" data-a="ready" ${ready ? 'disabled' : ''}>${tr('לחלק קלפים')}</button>` : '');
      } else {
        const cur = own?.hands[myTurn ? S.turn.hand : 0], hands = own ? (myTurn ? own.hands : all.flatMap((s) => s.hands)).map((x: any) => `${x.total}${x.soft && x.total < 21 ? tr(' רך') : ''}`).join(' / ') : '';
        line = S.phase === 'deal' ? tr('מחלקים קלפים') : (own && !big ? `<span class="hand">${tr(myTurn || all.length < 2 ? 'היד שלך: {0}' : 'הידיים שלך: {0}', `<b dir="ltr">${hands}</b>`)}</span>` : '') + (S.dealer.length && !big ? `<span>${tr('הדילר: {0}', `<b>${S.dealerTotal}</b>`)}</span>` : '') + (big && myTurn ? `<span>${tr('התור שלך')}</span>` : '') + (S.phase === 'play' && !myTurn && turn ? `<span>${tr('התור של {0}', names(turn.p))}</span>` : S.phase === 'dealer' ? `<span>${tr('הדילר משחק')}</span>` : '');
        if (myTurn && S.can && cur) row = `<button class="btn green" data-a="hit">${tr('קלף')}</button><button class="btn red" data-a="stand">${tr('לעצור')}</button><button class="btn" data-a="double" ${S.can.double && chips >= cur.bet ? '' : 'disabled'}>${tr('הכפלה')}</button>${S.can.split ? `<button class="btn" data-a="split" ${chips >= own.hands[S.turn.hand].bet ? '' : 'disabled'}>${tr('פיצול')}</button>` : ''}`;
      }
    } else if (g === 'poker') {
      const my = S.seats.find((q: any) => q?.p === W.me), wait = S.phase === 'wait', others = t.msg!.seats.filter((p) => p !== null && p !== W.me).length, out = S.out.includes(W.me), leave = `<button class="btn" data-a="out">${tr('לשבת בצד')}</button>`;
      if (S.can) {
        const { call, min, max } = S.can as { call: number; min: number; max: number }, key = `${S.round}|${S.phase}|${S.cur}`; if (key !== raiseKey) { raiseKey = key; raiseTo = min; } raiseTo = Math.max(min, Math.min(max || min, raiseTo));
        const half = potBet(S, 0.5), full = potBet(S, 1), first = S.cur === 0;
        if (max > min) bar.push(`<div class="row raise"><button class="btn" data-to="${half}">${tr('חצי קופה')}</button><button class="btn" data-to="${full}">${tr('קופה')}</button><button class="btn" data-to="${max}">${tr('הכול')}</button><input type="range" id="raise" dir="ltr" min="${min}" max="${max}" step="1" value="${raiseTo}" aria-label="${tr('הסכום')}"></div>`);
        row = `<button class="btn red" data-a="fold">${tr('לוותר')}</button><button class="btn green" data-a="${call ? 'call' : 'check'}">${call ? tr('להשוות {0}', money(call)) : tr("צ'ק")}</button>${max ? `<button class="btn go" data-raise data-first="${first ? 1 : ''}">${raiseText(first)}</button>` : ''}`;
      } else if (wait && chips < 50) line = tr("צריך לפחות {0} צ'יפים", 50);
      else if (wait && !out && (t.info.solo || others)) { line = ready ? tr(others ? 'ממתינים לשאר השחקנים' : 'מחלקים קלפים') : tr('היד הבאה'); row = (others ? leave : '') + (ready ? '' : `<button class="btn go" data-a="ready">${tr('לחלק קלפים')}</button>`); }
      else if (out && !(my && !my.fold && !wait)) { line = tr('יושבים בצד'); row = `<button class="btn go" data-a="ready">${tr('לחזור למשחק')}</button>`; }
      else if (wait) { line = tr('ממתינים לעוד שחקן'); row = `<button class="btn go" data-solo="poker">${tr('לשחק מול הדילר')}</button>`; }
      else if (S.phase !== 'show' && S.turn >= 0) line = `<span>${S.turn === 6 ? tr('הדילר משחק') : tr('התור של {0}', names(S.seats[S.turn].p))}</span>`;
      if (my?.cards?.length && !my.fold && !wait) { const all = [...my.cards, ...S.board], n = all.length >= 5 ? tr(HAND_NAMES[category(score(all))]!) : rankOf(my.cards[0]) === rankOf(my.cards[1]) ? tr('זוג') : ''; if (n && !big) line = `<span class="hand">${n}</span>` + line; }
      if (!wait && S.phase !== 'show') line += `<span>${tr('הקופה: {0}', `<b>${money(S.pot)}</b>`)}</span>`;
    } else if (g === 'slots') {
      const x = S.m[seat], own = x?.p === W.me ? x : null, spin = own?.back === null, bet = Math.min(chip, SLOT_MAX); bar.push(chipRow(!spin, SLOT_MAX));
      line = spin ? tr('מסתובב…') : own && own.back > own.bet ? tr('זכית ב-{0}!', `<b>${money(own.back)}</b>`) : own?.back ? tr('ההימור חזר') : own ? tr('לא הפעם') : tr('שלוש זהות בשורה האמצעית זוכות'); row = `<button class="btn go" data-spin ${spin || chips < bet ? 'disabled' : ''}>${tr('לסובב ב-{0}', money(bet))}</button>`;
    } else if (g === 'crash') {
      const x = S.bets.find((q: any) => q[0] === W.me);
      if (can) { line = x ? (ready ? tr('ממתינים לשיגור') : tr('עם ההימור הזה אפשר להגיע עד {0}', `<b dir="ltr">${capOf(x[1])}x</b>`)) : tr('מהמרים לפני השיגור ויוצאים לפני ההתרסקות'); bar.push(`<div class="tiers">${TIERS.map(([n, m]) => `<button data-tier="${n}" aria-pressed="${!!x && capOf(x[1]) === m}" ${n > chips + (x?.[1] ?? 0) ? 'disabled' : ''}><b dir="ltr">${m}x</b><small>${tr('מ-{0}', money(n))}</small></button>`).join('')}</div>`, chipRow(true)); row = `<button class="btn ${x ? '' : 'go'}" data-a="bet">${x ? '+ ' + money(chip) : tr('להמר {0}', money(chip))}</button>${again(!!x)}${x ? `<button class="btn" data-a="clear">${tr('ניקוי')}</button><button class="btn go" data-a="ready" ${ready ? 'disabled' : ''}>${tr('לשגר')}</button>` : ''}<label class="auto">${tr('יציאה אוטומטית ב-')}<input type="number" inputmode="decimal" id="auto" min="1.01" max="${MAX_X}" step="0.01" placeholder="${tr('ללא')}" value="${esc(autoX)}"></label>`; }
      else if (S.phase === 'fly') { line = `<span class="mult" data-mult dir="ltr"></span>${x && !x[2] ? `<span>${tr('עד {0}', `<b dir="ltr">${capOf(x[1])}x</b>`)}</span>` : ''}${x?.[2] ? `<span>${tr('יצאת ב-{0}', `<b dir="ltr">${x[2].toFixed(2)}x</b>`)}</span>` : S.auto ? `<span>${tr('יציאה אוטומטית ב-{0}', `<b dir="ltr">${S.auto}x</b>`)}</span>` : ''}`; if (x && !x[2]) row = '<button class="btn green" data-a="cash" data-cash></button>'; }
      else line = `<span class="mult" dir="ltr">${S.end.toFixed(2)}x</span><span>${tr(S.end >= MAX_X ? 'הגיע לפסגה' : 'התרסק')}</span>`;
    } else {
      const my = S.bets.filter((q: any) => q[0] === W.me).reduce((a: number, q: any) => a + q[2], 0), res = S.result;
      if (can) { line = my ? (ready ? tr('ממתינים לשאר השחקנים') : tr('אפשר להוסיף עוד, או לסובב')) : tr(g === 'roulette' ? "בחרו צ'יפ ולחצו על המקום בשולחן" : "בחרו צ'יפ ולחצו על סמל בשולחן"); bar.push(chipRow(true)); row = again(!!my) + (S.undo ? `<button class="btn" data-a="undo">${I.undo}${tr('חזור')}</button>` : '') + (my ? `<button class="btn" data-a="clear">${tr('ניקוי')}</button><button class="btn go" data-a="ready" ${ready ? 'disabled' : ''}>${tr('לסובב')}</button>` : ''); }
      else line = S.phase === 'spin' ? tr('אין יותר הימורים') : g === 'roulette' ? `<span class="hand">${tr('יצא {0}', cameUp(g, res as number))}</span>` : `<span class="hand">${tr('יצא {0}', cameUp(g, SLICES[res as number]!))}</span>`;
    }
    // Whose chips are whose: everybody at the table with the colour of their chips and what they have put down. After a spin of the roulette, who won and on what.
    const told = g === 'roulette' && S?.phase === 'show' && (t.shown < 0 || t.shown > 6), crew = S && g !== 'poker' && g !== 'slots' ? (t.msg!.tints ?? []).filter(([p]) => [...t.msg!.seats, ...t.msg!.stands].includes(p) || staked(g, S, p, -1) > 0) : [];
    if (told) bar.unshift(whoWon(t.msg!, W.me, names, (p) => t.color(p), money)); else if (crew.length > 1) bar.unshift(`<div class="row scroll crew">${crew.sort((a, b) => Number(b[0] === W.me) - Number(a[0] === W.me)).map(([p]) => { const n = staked(g, S, p, -1); return `<span style="--t:${t.color(p)}"><i></i><b>${p === W.me ? tr('אני') : names(p)}</b>${n ? `<small dir="ltr">${money(n)}</small>` : ''}</span>`; }).join('')}</div>`);
    if (S?.phase === 'show' && g !== 'slots' && (S.wins ?? S.bets).some((w: any) => w[0] === W.me)) if (ready) line = `<span>${line}</span><span>${tr('ממתינים לשאר השחקנים')}</span>`; else row += `<button class="btn go" data-a="next">${tr('לסיבוב הבא')}</button>`;
    h = `${big}<div class="line">${S && g !== 'slots' && S.phase !== 'deal' && S.phase !== 'fly' && S.phase !== 'spin' && !(g === 'poker' && ((S.phase === 'wait' && t.info.solo) || (S.phase !== 'wait' && S.turn < 0) || S.turn === 6)) ? time(t) : ''}${line}</div>${bar.join('')}${row || low ? `<div class="row fill">${can || g === 'slots' || (g === 'poker' && S?.phase === 'wait') ? low : ''}${row}</div>` : ''}`;
  }
  // The number field keeps its text and the keyboard while everything around it changes.
  if (h !== html && !(document.activeElement?.id === 'auto' && h.includes('id="auto"')) && !sliding) { html = h; panel.innerHTML = h; panel.querySelector('.chip.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  panel.classList.toggle('wide', !!t);
  lineBtn.querySelector<HTMLElement>('.leave')!.hidden = sumBox.hidden = !t; if (t && b) countTo(staked(t.info.game, t.msg?.s, W.me, b.pub.seat), `${t.info.id}|${t.info.game === 'slots' ? t.msg?.s.m[b.pub.seat]?.n : t.msg?.s.round}`); const smoking = !!b?.p.smoke && b.p.smoke.end < 0; lineBtn.querySelectorAll<HTMLElement>('[data-f=puff],[data-f=ash]').forEach((x) => (x.hidden = !smoking)); lineBtn.querySelector<HTMLElement>('[data-f=sip]')!.hidden = b?.p.drink?.kind !== 1 || b.p.drink.end >= 0; lineBtn.style.bottom = `calc(${panel.offsetHeight + 18 + (v === 'float' ? 128 : 0)}px + var(--sb))`;
  const walk = (!t && v !== 'float') || v === 'float', ph = panel.offsetHeight + 24; stick.style.display = walk ? '' : 'none'; updown.style.display = v === 'float' ? '' : 'none'; stick.style.bottom = updown.style.bottom = `calc(${ph}px + var(--sb))`;
  // While betting the picture must not move under the finger, so the room kept for the buttons only grows.
  const pk = t ? t.info.id + (t.msg?.s.phase === 'bet' ? 'b' : 'p') + W.view.mode + innerHeight : ''; let px = panel.offsetHeight + 16; if (t && (t.msg?.s.phase === 'bet' || t.info.game === 'poker')) { px = Math.max(px, innerHeight < 520 ? 130 : 188, pk === padKey ? padPx : 0); } padKey = pk; padPx = px;
  // Poker: who is playing, what they have left and what they did.
  const ps = t?.info.game === 'poker' && t.msg ? (t.msg.s.seats as any[]).map((q, i) => (q && q.p !== W.me ? `<span class="${t.msg!.s.turn === i ? 'on' : q.fold ? 'off' : ''}" style="--t:${t.color(q.p)}"><b>${i === 6 ? '' : '<i class="tint"></i>'}${i === 6 ? tr('הדילר') : esc(W.crowd.all.get(q.p)?.pub.name ?? tr('שחקן'))}</b>${t.msg!.s.phase === 'show' && q.won ? `<em>+${money(q.won)}</em>` : `<small>${q.last && LAST[q.last] ? tr(LAST[q.last]!) + (q.bet ? ' ' + money(q.bet) : '') : money(q.stack)}</small>`}</span>` : '')).join('') : t?.info.game === 'roulette' && t.msg?.s.history.length ? pastRow(t.msg.s.history) : '', pk0 = t?.info.game === 'roulette' ? 'past' : ''; if (seats.className !== pk0) seats.className = pk0; if (seatsHtml !== ps) { seatsHtml = ps; seats.innerHTML = ps; if (pk0) seats.scrollLeft = 0; } seats.hidden = !ps; document.getElementById('where')!.style.visibility = ps && innerWidth > innerHeight ? 'hidden' : '';
  if (!W.view.mirror) W.view.pad.bottom = Math.min(0.5, px / innerHeight); W.view.pad.top = Math.min(0.26, ((innerWidth < innerHeight ? 122 : 58) + (ps && innerWidth < innerHeight ? 50 : 0)) / innerHeight); W.view.pad.right = innerWidth > innerHeight ? 0 : 0;
}
/** The total to raise to for a bet of `f` times the pot, after calling. */
function potBet(S: any, f: number) { const { call, min, max } = S.can; return Math.max(min, Math.min(max, Math.round((S.cur + (S.pot + call) * f) / 5) * 5)); }
const raiseText = (first: boolean) => { const S = mine()?.msg?.s; return S?.can?.max === raiseTo ? `${tr('הכול')} ${money(raiseTo)}` : first ? tr('להמר {0}', money(raiseTo)) : tr('להעלות ל-{0}', money(raiseTo)); };
let sliding = false;
// ---- a chip can also be dragged from the row onto the table
let drag: { id: number; x: number; y: number; v: number; on: boolean; spot: { seat?: number; spot?: string } | null } | null = null;
/** What the chip in the hand is over. It is held a little above the finger, so that the finger doesn't cover it. */
function dragTo(x: number, y: number) {
  const t = mine(), h = W.hand; if (!drag || !t || !h) return; ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - ((y - 46) / innerHeight) * 2), W.view.cam);
  const hit = ray.intersectObject(t.hit, false)[0]; let p = hit?.point; if (!p) { const o = ray.ray.origin, d = ray.ray.direction, far = Math.hypot(t.pose.x - o.x, o.y - TOP_Y, t.pose.z - o.z) + 0.8, k = d.y < -0.05 ? (TOP_Y - o.y) / d.y : 99; p = ray.ray.at(Math.min(k, far), new THREE.Vector3()); if (p.y < TOP_Y) p.y = TOP_Y; }
  const s = hit ? t.spotAt(hit.point) : null, S = t.msg?.s, seat = me()!.pub.seat, g = t.info.game; drag.spot = s && S && (g === 'slots' ? s.seat === seat && S.m[seat]?.back !== null : S.phase === 'bet' && (g !== 'blackjack' || canLay(t, s.seat!))) ? s : null; h.move(p, drag.spot ? t.spotPos(drag.spot) : null, W.view.cam);
}
panel.addEventListener('pointerdown', (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-chip]'); if (!b || b.disabled || drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, v: Number(b.dataset['chip']), on: false, spot: null }; });
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) { if (dy > -10 || Math.abs(dx) > -dy * 1.6) return; drag.on = sliding = true; chip = drag.v; panel.setPointerCapture(e.pointerId); W.view.self = 0; W.view.cine = false; W.grab(drag.v); sound.tap(); panel.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset['chip'] === String(chip))); }
  dragAt = [e.clientX, e.clientY]; dragTo(e.clientX, e.clientY);
});
const dropChip = (e: PointerEvent, ok: boolean) => {
  if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!d.on) return; sliding = false; draw(); stopTap = performance.now(); const t = mine(), h = W.hand; if (!h) return; const s = ok ? d.spot : null; h.drop(s && t ? t.spotPos(s) : null); if (!s || !t) return;
  h.onDown = () => { sound.chip(true); if (settings.vibrate) navigator.vibrate?.(12); }; t.onLaid = () => h.taken(); t.byHand = performance.now() + 2500; const g = t.info.game;
  if (g === 'slots') { spin(); h.taken(); } else act(g === 'blackjack' ? { t: 'bet', seat: s.seat, amt: d.v } : g === 'crash' ? { t: 'bet', amt: d.v, auto: Number(autoX) || 0 } : { t: 'bet', spot: s.spot, amt: d.v });
};
let stopTap = 0, dragAt = [0, 0];
addEventListener('pointerup', (e) => dropChip(e, true)); addEventListener('pointercancel', (e) => dropChip(e, false)); panel.addEventListener('click', (e) => { if (performance.now() - stopTap < 350) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
function setRaise(v: number) { const c = mine()?.msg?.s.can; if (!c) return; raiseTo = v >= c.max ? c.max : Math.max(c.min, Math.min(c.max, Math.round(v / (c.max > 1500 ? 25 : 5)) * (c.max > 1500 ? 25 : 5))); const b = panel.querySelector<HTMLElement>('[data-raise]'); if (b) b.textContent = raiseText(!!b.dataset['first']); }
panel.addEventListener('input', (e) => { const i = e.target as HTMLInputElement; if (i.id === 'raise') { sliding = true; setRaise(Number(i.value)); } });
panel.addEventListener('pointerup', () => { if (sliding && !drag) { sliding = false; draw(); } }); panel.addEventListener('pointercancel', () => { sliding = false; });
const spin = () => { const b = Math.min(chip, SLOT_MAX); if (chips >= b) act({ t: 'spin', amt: b }); };
function placeOwn() { const b = me(); if (b) act({ t: 'bet', seat: b.pub.seat, amt: chip }); }
panel.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return; wake(); const d = b.dataset, t = mine();
  if (d['tier']) { // the smallest bet that can fly that far
    const n = Number(d['tier']), x = t?.msg?.s.bets.find((q: any) => q[0] === W.me)?.[1] ?? 0; sound.tap(); if (x && capOf(x) === capOf(n)) return; if (x > n) act({ t: 'clear' }); return act({ t: 'bet', amt: x > n ? n : n - x, auto: Number(autoX) || 0 });
  }
  if (d['chip']) { chip = Number(d['chip']); sound.tap(); return draw(); } if (d['back']) return act({ t: 'bet', seat: Number(d['back']), amt: chip });
  if (d['to']) { setRaise(Number(d['to'])); return draw(); } if ('raise' in d) return act({ t: 'raise', to: raiseTo }); if ('spin' in d) return spin(); if (d['solo']) return go({ game: d['solo'], solo: true });
  switch (d['a']) {
    case 'games': return gamesSheet(); case 'refill': return net.send({ t: 'refill' }); case 'own': return placeOwn(); case 'bet': return act({ t: 'bet', amt: chip, auto: Number(autoX) || 0 });
    case 'again': for (const x of lastBets[t!.info.game] ?? []) act({ ...x, ...(x.seat === 'own' ? { seat: me()!.pub.seat } : {}), ...(t!.info.game === 'crash' ? { auto: Number(autoX) || 0 } : {}) }); return;
    case undefined: return; default: act({ t: d['a'] });
  }
});
panel.addEventListener('change', (e) => { const i = e.target as HTMLInputElement; if (i.id === 'raise') { sliding = false; i.blur(); return draw(); } if (i.id === 'auto') { const n = Number(i.value); autoX = n >= 1.01 ? String(Math.min(MAX_X, n)) : ''; i.value = autoX; localStorage.setItem('auto', autoX); act({ t: 'auto', auto: Number(autoX) || 0 }); i.blur(); draw(); } });

// ---- views
/** How far down the player looks from behind the character: onto the table, or at what stands in front of it. */
const lookDown = () => { const g = mine()?.info.game, [p, f, y] = g === 'wheel' || g === 'crash' ? [0.05, 0, 1.85] : g === 'slots' ? [-0.08, 0, 1.6] : g === 'roulette' ? [-0.62, 0.3, 1.3] : [-0.8, 0.42, 1.2]; W.view.seatAt = [f!, y!]; return p!; };
/** Whether chips of this player can go on a circle: an own hand, an empty chair's circle, or a hand that somebody has bet on. */
const canLay = (t: TableView, seat: number) => { const S = t.msg!.s, seats = t.msg!.seats; return !!S.spots[seat] || seats[seat] === W.me || (seats[seat] === null && seats.includes(W.me)); };
function setMode(m: Mode) { if (m === 'close' && !mine()) return; W.view.seatPitch = lookDown(); W.view.setMode(m, me()); net.send({ t: 'mode', mode: m }); draw(); }
modes.addEventListener('click', (e) => { const m = (e.target as HTMLElement).closest('button')?.dataset['m'] as Mode | undefined; if (m) { wake(); setMode(m); } });
top.querySelector('#pals')!.addEventListener('click', () => { wake(); social.main(); }); top.querySelector('#gear')!.addEventListener('click', () => { wake(); settingsSheet(); });
lineBtn.addEventListener('click', (e) => { const f = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset['f']; if (!f) return; wake(); if (f === 'menu') actSheet(); else if (f === 'leave') leaveSheet();  else net.send({ t: f }); });
/** The table the player has come up to, walking or floating: one tap joins it. */
let beside = 0, besideKey = '';
const joinBtn = el<HTMLButtonElement>('<button id="join" hidden></button>'); joinBtn.addEventListener('click', () => { wake(); const n = W.tables.get(beside); if (n) n.info.free || n.info.solo === W.me ? go({ table: n.info.id }) : tableSheet(n); });
function lookAround() {
  const b = me(), c = W.view.cam, fl = W.view.mode === 'float', at = mine(); let best: TableView | undefined, bd = fl ? 5.2 : 3.9;
  if (b && !W.view.mirror && (fl || (!at && !b.path.length))) { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion).setY(0).normalize(); for (const t of W.tables.values()) { const i = t.info, o = fl ? c.position : b.p.root.position, dx = t.pose.x - o.x, dz = t.pose.z - o.z, d = Math.hypot(dx, dz); if (t === at || (i.solo && i.solo !== W.me) || d > bd || (d > 1.2 && (dx * f.x + dz * f.z) / d < 0.45)) continue; best = t; bd = d; } }
  const i = best?.info, k = i ? [i.id, i.free, i.people].join() : ''; beside = i?.id ?? 0; if (k === besideKey) return; besideKey = k; joinBtn.hidden = !i; if (!i) return;
  joinBtn.style.setProperty('--g', GAME_COLOR[i.game]); joinBtn.innerHTML = `<b>${tr(i.free || i.solo === W.me ? 'להצטרף' : i.game === 'blackjack' ? 'לעמוד ולהמר על אחרים' : 'אין כיסא פנוי')}</b><span>${GAME_NAME[i.game]} · ${tableName(i.game, i.idx + 1)}</span><span>${i.solo ? tr('פרטי') : tr('{0}/{1} שחקנים', i.people, SEATS[i.game].length)}</span>`;
}
/** Out of the game, or straight to another one. With chips on the table it says first what happens to them. */
function leaveSheet() {
  const t = mine(); if (!t) return; const g = t.info.game, p = t.msg?.s.phase, live = inPlay > 0;
  const what = !live ? '' : g === 'poker' ? 'אם תצאו עכשיו, היד תיחשב כקיפול' : g === 'crash' && p === 'fly' ? 'ביציאה מקבלים את ההימור לפי המכפיל של הרגע' : g === 'blackjack' && p !== 'bet' ? 'ההימור נשאר עד סוף היד, והתוצאה תגיע ליתרה' : p === 'bet' && (g === 'blackjack' || g === 'crash') ? 'ההימור יחזור אליכם' : 'ההימור נשאר עד סוף הסיבוב, והזכייה תגיע ליתרה';
  sheet(`${GAME_NAME[g]} · ${tableName(g, t.info.idx + 1)}`, `${what ? `<p class="small">${tr(what)}</p>` : ''}<div class="row fill"><button class="btn go" data-k="up">${tr('לצאת מהמשחק')}</button><button class="btn" data-k="games">${tr('לעבור למשחק אחר')}</button></div>`, (d) => { if (d['k'] === 'games') return gamesSheet(); closeSheet(); net.send({ t: 'getup' }); });
}
/** What the player's own character can do: an emoji over the head, a gesture, a smoke or a line. */
const GEST: Record<Emote, [string, string]> = { wave: ['👋', 'שלום'], clap: ['👏', 'מחיאות כפיים'], cheer: ['🙌', 'ידיים למעלה'], laugh: ['😂', 'צחוק'], facepalm: ['🤦', 'יד על הפנים'], kiss: ['😘', 'נשיקה באוויר'], bow: ['🎩', 'קידה'], bang: ['✊', 'מכה בשולחן'], rage: ['😡', 'דפיקת כעס'], disco: ['🕺', 'דיסקו'], dance: ['👟', 'צעד לצד'], mizrahi: ['💃', 'מזרחית'], trance: ['⚡', 'טראנס'], jump: ['🎉', 'קפיצות'], twist: ['🌀', 'טוויסט'], robot: ['🤖', 'רובוט'], salsa: ['🌶️', 'סלסה'] };
const CIGAR = '<svg viewBox="0 0 24 24" width="22" height="22" style="display:block"><path d="M4 16L17 9" stroke="#9a5a2e" stroke-width="5.5" stroke-linecap="round"/><path d="M8.5 13.6L10 12.800" stroke="#e6bb58" stroke-width="5.700"/><circle cx="18.400" cy="8.300" r="2.400" fill="#ff6a20"/></svg>';
function actSheet() {
  const b = me(); if (!b || document.querySelector('#sheet.look')) return; const on = !!b.p.smoke && b.p.smoke.end < 0, a = (k: string, n: string, e: string) => `<button class="btn" data-f="${k}"><i>${e}</i>${tr(n)}</button>`;
  const smoke = !settings.smoke ? '' : on ? a('puff', 'שאיפה', '💨') + a('ash', 'לאפר', '🫳') + a('out', 'לכבות', '✖️') : '', fresh = settings.smoke ? a('smoke1', 'סיגריה', '🚬') + a('smoke2', 'סיגר', CIGAR) : '', beer = b.p.drink?.kind === 1 && b.p.drink.end < 0, drink = settings.drink ? a('shot', 'שוט', '🥃') + a('beer', 'בירה', '🍺') + (beer ? a('sip', 'לגימה', '😋') : '') : '', line = settings.lines ? a('line', 'שורה עם קשית', '💵') + a('bare', 'שורה ישר מהשולחן', '👃') : '';
  const moves = (d: boolean) => EMOTE_LIST.filter((e) => e in DANCES === d).map((e) => `<button class="btn" data-e="${e}"><i>${GEST[e][0]}</i>${tr(GEST[e][1])}</button>`).join('');
  sheet(tr('הדמות שלי'), `<div class="emo">${EMOJI.map((e) => `<button data-e="${e}">${e}</button>`).join('')}</div><h3>${tr('תנועות')}</h3><div class="acts">${moves(false)}</div><h3>${tr('ריקודים')}</h3><div class="acts">${moves(true)}</div>${fresh || line || drink ? `<h3>${tr('שתייה, עישון וקוק')}</h3><div class="acts two">${drink}</div><div class="acts two">${fresh}</div><div class="acts two">${smoke}</div><div class="acts two">${line}</div>` : ''}`, (d) => {
    closeSheet(); const f = d['f']; if (d['e']) return net.send({ t: 'fx', e: d['e'] }); if (!f) return;
    if (f === 'line' || f === 'bare') { W.view.self = 0; W.view.cine = true; net.send({ t: 'line', bare: f === 'bare' }); }
    else if (f === 'smoke1' || f === 'smoke2') { net.send({ t: 'smoke', k: f === 'smoke1' ? 1 : 2 }); W.view.showMe(4.4); } else if (f === 'shot' || f === 'beer') { net.send({ t: 'drink', k: f === 'beer' ? 1 : 2 }); W.view.showMe(f === 'beer' ? 3.6 : 3.4); } else if (f === 'out') net.send({ t: 'smoke', k: 0 }); else net.send({ t: f });
  }, () => {}, { dim: false, cls: 'act' });
}
/** The player's own emoji isn't in front of their own eyes, so it also rises on the screen; for a gesture the camera turns to the character. */
function mineFx(e: string) {
  if (Object.hasOwn(EMOTES, e)) return W.view.showMe(EMOTES[e as Emote] + (DANCES[e as Emote] ? 1.7 : 0.5)); if (W.view.mode === 'float' || W.view.facing || W.view.third) return;
  const x = el(`<div class="rise">${e}</div>`); x.style.bottom = lineBtn.style.bottom; x.style.setProperty('--dx', Math.round(Math.random() * 60 - 30) + 'px'); ui.append(x); setTimeout(() => x.remove(), 2600);
}
top.querySelector('#menu')!.addEventListener('click', () => { wake(); menuSheet(); });

// ---- sheets
const go = (o: any) => { closeSheet(); if (W.view.mode === 'float') { W.view.mode = 'eyes'; W.view.blend(); net.send({ t: 'mode', mode: 'eyes' }); } net.send({ t: 'goto', ...o }); };
const tableName = (g: Game, n: number) => tr(g === 'slots' ? 'מכונות {0}' : 'שולחן {0}', n);
function gamesSheet() {
  sheet(tr('לאן הולכים?'), GAMES.map((g) => { const L = tables.filter((t) => t[1] === g && !t[3]), n = tables.filter((t) => t[1] === g).reduce((a, t) => a + t[4], 0), busy = L.filter((t) => t[4] > 0), sl = g === 'slots'; return `<div class="game" style="--g:${GAME_COLOR[g]}"><h3><span>${GAME_NAME[g]}</span><small>${n > 1 ? tr('{0} שחקנים עכשיו', n) : tr(n ? 'שחקן אחד עכשיו' : 'פנוי')}</small></h3><div class="row fill"><button class="btn go" data-g="${g}">${tr(sl ? 'למכונה פנויה' : 'לשבת בשולחן')}</button><button class="btn" data-solo="${g}">${tr(sl ? 'פינה פרטית' : 'לבד מול הדילר')}</button></div>${busy.length ? `<div class="tables">${busy.slice(0, 12).map((t) => `<button data-t="${t[0]}">${tableName(g, t[2] + 1)} · ${tr('{0} שחקנים', t[4])}${t[5] ? '' : tr(' · מלא')}</button>`).join('')}</div>` : ''}</div>`; }).join(''),
    (d) => { if (d['g']) go({ game: d['g'] }); else if (d['solo']) go({ game: d['solo'], solo: true }); else if (d['t']) { const t = W.tables.get(Number(d['t'])); if (t) tableSheet(t); } });
}
function tableSheet(t: TableView) {
  const i = t.info, bj = i.game === 'blackjack'; if (i.solo && i.solo !== W.me) return say(tr('זה שולחן פרטי'));
  sheet(`${GAME_NAME[i.game]} · ${tableName(i.game, i.idx + 1)}`, `<div class="row fill"><button class="btn go" data-sit ${i.free ? '' : 'disabled'}>${tr(i.free ? 'לשבת' : 'אין כיסא פנוי')}</button>${bj && !i.solo ? `<button class="btn" data-stand>${tr('לעמוד ולהמר על אחרים')}</button>` : ''}</div>`, (d) => go({ table: i.id, stand: 'stand' in d }));
}
function menuSheet() {
  const t = mine(), b = (k: string, s: string, c = '') => `<button class="btn ${c}" data-k="${k}">${tr(s)}</button>`;
  sheet(esc(me()?.pub.name ?? ''), `<div class="row fill">${b('games', 'לבחור משחק', 'go')}${t ? b('up', 'לצאת מהמשחק') : ''}</div><div class="row fill">${b('pals', 'חברים וקבוצות')}${b('set', 'הגדרות')}</div><div class="row fill">${b('look', 'הדמות שלי')}${b('rules', 'איך משחקים')}</div><div class="row fill">${b('out', 'יציאה מהמשתמש')}${b('all', 'יציאה מכל המכשירים')}</div>`,
    async (d) => { switch (d['k']) { case 'games': return gamesSheet(); case 'up': closeSheet(); return net.send({ t: 'getup' }); case 'pals': return social.main(); case 'set': return settingsSheet(); case 'look': return lookSheet(false); case 'rules': return rulesSheet(); case 'out': case 'all': closeSheet(); social.reset(); net.stop(); await api('logout', { everywhere: d['k'] === 'all' }).catch(() => {}); showLogin(); } });
}
function settingsSheet() {
  const pct = (v: number) => Math.round(v * 100) + '%', range = (k: 'music' | 'fx' | 'voice' | 'look', s: string, max = 1, min = 0) => `<label class="set"><span>${tr(s)}</span><input type="range" data-r="${k}" min="${min}" max="${max}" step="0.05" value="${settings[k]}" dir="ltr"><output>${pct(settings[k])}</output></label>`;
  const pick = (k: 'lang' | 'quality', s: string, o: [string, string][]) => `<div class="set"><span>${tr(s)}</span><div class="seg">${o.map(([v, n]) => `<button data-s="${k}" data-v="${v}" aria-pressed="${settings[k] === v}">${n}</button>`).join('')}</div></div>`;
  const flip = (k: 'vibrate' | 'names' | 'lines' | 'smoke' | 'drink' | 'toClose', s: string) => `<label class="set"><span>${tr(s)}</span><input type="checkbox" class="sw2" data-b="${k}" ${settings[k] ? 'checked' : ''}></label>`;
  const s = sheet(tr('הגדרות'), pick('lang', 'שפה', [['he', 'עברית'], ['en', 'English']]) + range('music', 'מוזיקה') + range('fx', 'צלילי המשחק') + range('voice', 'קול החברים בשיחה') + pick('quality', 'איכות תמונה', [['auto', tr('אוטומטית')], ['low', tr('חסכונית')], ['high', tr('גבוהה')]]) + range('look', 'רגישות מבט', 2, 0.4) + flip('toClose', 'להתקרב לבד כשמתיישבים') + flip('names', 'שמות מעל הדמויות') + flip('vibrate', 'רטט בתור שלי') + flip('drink', 'להציג אלכוהול') + flip('smoke', 'להציג עישון') + flip('lines', 'להציג שורות קוק'),
    (d) => { const k = d['s'] as 'lang' | 'quality' | undefined; if (!k || settings[k] === d['v']) return; save(k, d['v'] as never); location.reload(); }); // both change pictures that are drawn once, when the casino opens
  s.addEventListener('input', (e) => { const i = e.target as HTMLInputElement, k = i.dataset['r'] as 'music' | undefined; if (!k) return; save(k, Number(i.value)); (i.nextElementSibling as HTMLElement).textContent = pct(Number(i.value)); volumes(); social.voice.volume(); if ((k as string) === 'fx') sound.tap(); });
  s.addEventListener('change', (e) => { const i = e.target as HTMLInputElement, k = i.dataset['b'] as keyof Settings | undefined; if (!k) return; save(k, i.checked as never); if (k === 'lines' && !i.checked) for (const b of W.crowd.all.values()) b.p.stopLine(); if (k === 'drink' && !i.checked) for (const b of W.crowd.all.values()) b.p.endDrink(); if (k === 'smoke' && !i.checked) for (const b of W.crowd.all.values()) b.p.endSmoke(); draw(); });
}
const RULES: [string, string][] = en ? [
  ['Chips', 'belong to the game only and have no value in money. When you run out, you get more for free.'], ['Views', '"Behind" shows your character, and dragging turns the camera around it. Pinch all the way in to look through its eyes. "Close" moves up to the game, and "Float" frees your eyes to tour the casino while your character stays put.'],
  ['Blackjack', "get close to 21 without going over. Blackjack pays 3 to 2, and the dealer stands on 17. Only you can see your cards. You can play several hands in one round: put chips on the circles of empty chairs too, a different amount on each. You can also put chips on the hand of another player who has already bet, without seeing that hand's cards: you win or lose together. When they double, your bet doesn't grow, and when they split, it stays on the first hand."],
  ['Poker', "Texas Hold'em without a limit, blinds 25 and 50. Each player gets two cards that only they can see, and five shared cards are opened. The best five cards out of seven take the pot. Alone, you play against the dealer, who sees only their own cards."],
  ['Roulette', 'tap a number, a line between numbers or a corner. One zero. A number pays 35 to 1.'], ['Wheel of Fortune', '54 stops. Each symbol pays its own number, and the star and the crown pay 40 to 1.'], ['81x on crash', 'the multiplier climbs from 1.00. Get out before the crash and you get your bet times the multiplier. How far a bet can fly depends on its size: 16x from 5 chips, 36x from 500, 62x from 5,000 and 81x from 10,000. There it is paid by itself.'],
  ['Slot Machine', `three of a kind on the middle line win: 81 pays ${SLOT_PAYS.logo}, seven ${SLOT_PAYS.seven}, BAR ${SLOT_PAYS.bar}, bell ${SLOT_PAYS.bell}, lemon ${SLOT_PAYS.lemon}, cherry ${SLOT_PAYS.cherry} times the bet. Two cherries give the bet back.`],
] : [
  ["הצ'יפים", 'הם של המשחק בלבד ואין להם ערך בכסף. כשנגמרים, מקבלים עוד בחינם.'], ['מבטים', '"מאחור" מראה את הדמות שלכם, וגרירה באצבע מסובבת את המצלמה סביבה. צביטה לקירוב עד הסוף עוברת למבט מהעיניים. "מקרוב" מתקרב למשחק, ו"ריחוף" משחרר את העיניים לסיור בקזינו בזמן שהדמות נשארת במקום.'],
  ["בלאק ג'ק", "מתקרבים ל-21 בלי לעבור. בלאק ג'ק משלם 3 ל-2, והדילר עוצר ב-17. רק אתם רואים את הקלפים שלכם. אפשר לשחק כמה ידיים באותו סיבוב: שמים צ'יפים גם על עיגולים של כיסאות ריקים, בכל אחד סכום אחר. אפשר לשים צ'יפים גם על יד של שחקן אחר שכבר הימר, בלי לראות את הקלפים שלה: זוכים או מפסידים יחד איתו. בהכפלה ההימור שלכם לא גדל, ובפיצול הוא נשאר על היד הראשונה."],
  ['פוקר', 'טקסס הולדם בלי הגבלה, עם הימורי פתיחה של 25 ו-50. כל שחקן מקבל שני קלפים שרק הוא רואה, ונפתחים חמישה קלפים משותפים. חמשת הקלפים הטובים מתוך שבעה לוקחים את הקופה. לבד משחקים מול הדילר, שרואה רק את הקלפים שלו.'],
  ['רולטה', 'לחיצה על מספר, על קו בין מספרים או על פינה. אפס אחד. מספר משלם 35 ל-1.'], ['גלגל המזל', '54 משבצות. כל סמל משלם פי המספר שלו, והכוכב והכתר משלמים 40 ל-1.'], ['81x on crash', "המכפיל עולה מ-1.00. יוצאים לפני ההתרסקות ומקבלים את ההימור כפול המכפיל. גודל ההימור קובע עד לאן אפשר להגיע: 16x מ-5 צ'יפים, 36x מ-500, 62x מ-5,000 ו-81x מ-10,000. שם ההימור משולם לבד."],
  ['מכונת מזל', `שלוש תמונות זהות בשורה האמצעית זוכות: 81 משלם פי ${SLOT_PAYS.logo}, שבע פי ${SLOT_PAYS.seven}, BAR פי ${SLOT_PAYS.bar}, פעמון פי ${SLOT_PAYS.bell}, לימון פי ${SLOT_PAYS.lemon}, דובדבן פי ${SLOT_PAYS.cherry}. שני דובדבנים מחזירים את ההימור.`],
];
function rulesSheet() { sheet(tr('איך משחקים'), `<div class="rules">${RULES.map(([a, b]) => `<p><b>${a}:</b> ${b}</p>`).join('')}</div>`, () => {}); }
const NAMES = { age: ['צעיר', 'שנות השלושים', 'שנות החמישים', 'מבוגר'], height: ['רגיל', 'נמוך', 'גבוה', 'גבוה מאוד'], build: ['רגיל', 'רזה', 'חטוב', 'שמן'], beard: ['ללא', 'מלא', 'קצוץ', 'סנטר', 'מסביב לפה', 'ארוך', 'פאות לחיים', 'קו לסת', 'צמה', 'זיפים', 'מחודד', 'עוגן', 'זנב ברווז', 'מלא ועגול', 'פס בסנטר', 'מפוצל', 'זיפים עבים'], stache: ['ללא', 'קלאסי', 'מסולסל', 'דק', 'עבה', 'פרסה', 'שופע', 'מחודד למעלה', 'רחב', 'פירמידה', 'נתלה', 'אנגלי', 'חצוי', 'זיפים', 'דאלי'], face: ['רגיל', 'עגול', 'רבוע', 'ארוך', 'מחודד', 'אף גדול', 'מלא', 'עדין', 'קשוח', 'אובלי', 'לב', 'יהלום', 'אף נשרי', 'אף סולד', 'אף רחב', 'לחיים שקועות', 'שפתיים מלאות', 'אף שבור', 'מצח גבוה', 'לסת חזקה'], body: ['גבר', 'אישה'], hair: ['ללא', 'קצר', 'בצד', 'מתולתל', 'ארוך', 'אסוף', 'קוקו', 'קארה', 'אפרו', 'מוהוק', 'קוקס למעלה', 'שתי צמות', 'ראסטות', 'קוצים', 'ארוך גלי', 'מקריח', 'מסורק לאחור', 'מכונה', 'דירוג', 'פומפדור', 'מסורק קדימה', 'ארוך מתולתל', 'ארוך עם פוני', 'חצי אסוף', 'קוקו גבוה', 'צמה בצד', 'צמות צמודות', 'מאלט'], chin: ['לפי הפנים', 'מחודד', 'רחב', 'בולט', 'נסוג', 'ארוך', 'קצר', 'עם גומה', 'כפול', 'חצוי', 'מרובע', 'עגול', 'צר', 'ארוך ומחודד', 'רחב עם גומה', 'מורם'], outfit: ['חליפה', 'וסט', 'חולצה', 'קיץ'], extra: ['ללא', 'משקפיים', 'משקפי שמש', 'כובע'], shape: ['לפי הפנים', 'שקד', 'עגולות', 'צרות', 'מורמות', 'שמוטות', 'עפעף כבד', 'גדולות', 'קטנות', 'עמוקות', 'מרוחקות', 'קרובות', 'עפעף חלק'] };
/** The look being chosen now, and one that was saved while the connection was away. A new connection makes a new body, which has to be dressed again. */
let editing: Look | null = null, unsaved: Look | null = null;
const same = (a: Look, b: Look) => (Object.keys(b) as (keyof Look)[]).every((k) => a[k] === b[k]);
const dress = () => { const b = me(); if (editing) W.fit?.p.setLook({ ...editing }); if (b && unsaved) b.p.setLook({ ...unsaved }); };
function lookSheet(first: boolean) {
  const b = me(); if (!b) return; const L: Look = { ...(unsaved ?? b.pub.look) }, rows: [keyof Look, string, number][] = [['body', 'דמות', 2], ['age', 'גיל', AGES], ['height', 'גובה', HEIGHTS.length], ['build', 'מבנה גוף', BUILDS], ['face', 'פנים', FACES], ['chin', 'סנטר', CHINS], ['shape', 'צורת עיניים', EYE_SHAPES], ['eyes', 'צבע עיניים', EYES.length], ['skin', 'גוון עור', SKINS.length], ['hair', 'שיער', HAIRS], ['hairColor', 'צבע שיער', HAIR_COLORS.length], ['beard', 'זקן', BEARDS], ['stache', 'שפם', STACHES], ['outfit', 'בגדים', OUTFITS], ['color', 'צבע בגדים', COLORS.length], ['extra', 'תוספת', EXTRAS]];
  const val = (k: keyof Look) => (k === 'eyes' ? `<i class="sw" style="background:${EYES[L.eyes]}"></i>` : k === 'skin' ? `<i class="sw" style="background:${SKINS[L.skin]}"></i>` : k === 'hairColor' ? `<i class="sw" style="background:${HAIR_COLORS[L.hairColor]}"></i>` : k === 'color' ? `<i class="sw" style="background:${COLORS[L.color]}"></i>` : tr(k === 'outfit' && L.outfit === 3 && L.body ? 'שמלה' : NAMES[k as 'hair'][L[k]]!)), [pv, nx] = en ? ['‹', '›'] : ['›', '‹'];
  const hide = [bottom, stick, modes, joinBtn, lineBtn, seats, social.pill];
  const s = sheet(tr(first ? 'איך תיראו בקזינו?' : 'הדמות שלי'), rows.map(([k, n]) => `<div class="pick" data-p="${k}"><span>${tr(n)}</span><button class="btn" data-k="${k}" data-d="-1" aria-label="${tr(n)}, ${tr('הקודם')}">${pv}</button><b data-v="${k}">${val(k)}</b><button class="btn" data-k="${k}" data-d="1" aria-label="${tr(n)}, ${tr('הבא')}">${nx}</button></div>`).join('') + `<div class="row stay"><button class="btn" data-rnd>🎲 ${tr('רנדומלי')}</button><button class="btn go" data-ok>${tr(first ? 'להיכנס לקזינו' : 'שמירה')}</button></div>`, (d) => {
    if ('ok' in d) { unsaved = { ...L }; net.send({ t: 'look_as', look: L }); closeSheet(); return; } if ('rnd' in d) { Object.assign(L, randomLook()); W.view.faceUp = false; } else { const k = d['k'] as keyof Look, n = rows.find((r) => r[0] === k)![2]; (L as any)[k] = (L[k] + Number(d['d']) + n) % n; W.view.faceUp = ['face', 'chin', 'beard', 'stache', 'hair', 'hairColor', 'skin', 'extra', 'eyes', 'shape', 'age'].includes(k); if (k === 'eyes' || k === 'shape' || k === 'age' || k === 'face' || k === 'chin' || k === 'beard' || k === 'stache') W.view.front(); } manly(); dress(); s.querySelectorAll<HTMLElement>('[data-v]').forEach((x) => (x.innerHTML = val(x.dataset['v'] as keyof Look)));
  }, () => { editing = null; clearInterval(turning); turner.remove(); dark(); W.dressing(null); W.view.pad.side = 0; for (const x of hide) x.style.visibility = ''; const now = me(); if (now && !same(now.p.look, unsaved ?? now.pub.look)) now.p.setLook({ ...(unsaved ?? now.pub.look) }); if (first) walkIn(); draw(); }, { dim: false, cls: 'look', keep: true });
  function manly() { for (const k of ['beard', 'stache']) s.querySelector<HTMLElement>(`[data-p=${k}]`)!.hidden = L.body === 1; } manly();
  for (const x of hide) x.style.visibility = 'hidden'; editing = L; dark(); W.dressing(L, me()?.pub.name); const shade = s.previousElementSibling as HTMLElement, F = new Map<number, [number, number]>(); let gap = 0; shade.style.touchAction = 'none';
  shade.addEventListener('pointerdown', (e) => { shade.setPointerCapture(e.pointerId); F.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; }); for (const e of ['pointerup', 'pointercancel'] as const) shade.addEventListener(e, (x) => { F.delete(x.pointerId); gap = 0; });
  shade.addEventListener('pointermove', (e) => { const p = F.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0]; p[0] = e.clientX; p[1] = e.clientY; if (F.size === 1) W.view.drag(dx, 0, innerHeight); else { const [a, b] = [...F.values()], d = Math.hypot(a![0] - b![0], a![1] - b![1]); if (gap && Math.abs(gap / d - 1) > 0.06) { W.view.zoom(gap / d); gap = d; } gap ||= d; } });
  shade.addEventListener('wheel', (e) => W.view.zoom(e.deltaY > 0 ? 1.08 : 0.925), { passive: true });
  W.view.pad.side = innerWidth > innerHeight ? 0.2 : 0; W.view.pad.bottom = Math.min(0.55, s.offsetHeight / innerHeight);
  turner.style.setProperty('--up', s.offsetHeight + 'px'); ui.append(turner);
}
/** The picture comes up out of the dark after it has moved to another room. */
const veil = el('<div id="veil"></div>'); document.body.insertBefore(veil, ui); const dark = () => { veil.classList.remove('on'); void veil.offsetWidth; veil.classList.add('on'); };
/** Two buttons beside the character that turn it; holding one keeps turning. */
const turner = el<HTMLDivElement>(`<div id="turner"><button class="icon glass" data-t="-1">${I.turnL}</button><button class="icon glass" data-t="1">${I.turnR}</button></div>`); let turning = 0;
turner.querySelectorAll<HTMLButtonElement>('button').forEach((x) => {
  const d = Number(x.dataset['t']); x.setAttribute('aria-label', tr(d > 0 ? 'לסובב ימינה' : 'לסובב שמאלה')); const stop = () => clearInterval(turning);
  x.addEventListener('pointerdown', () => { sound.tap(); stop(); W.view.spin += d * 0.55; const t0 = performance.now(); turning = window.setInterval(() => { if (performance.now() - t0 > 280) W.view.spin += d * 0.075; }, 30); });
  for (const e of ['pointerup', 'pointercancel', 'pointerleave']) x.addEventListener(e, stop);
  x.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') W.view.spin += d * 0.55; });
});

// ---- fingers, mouse and keys
const P = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>(); let pinch = 0, held = 0;
const gl = document.getElementById('gl') as HTMLCanvasElement;
gl.addEventListener('pointerdown', (e) => { wake(); (document.activeElement as HTMLElement | null)?.blur?.(); W.view.flick(0, 0); swipe = { x: 0, y: 0, at: performance.now() }; gl.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }); pinch = 0; clearTimeout(held); if (P.size === 1 && signedIn) held = window.setTimeout(() => hold(e.pointerId), 480); });
let swipe = { x: 0, y: 0, at: 0 };
gl.addEventListener('pointermove', (e) => {
  const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (P.size === 2) { const [a, b] = [...P.values()]; const d = Math.hypot(a!.x - b!.x, a!.y - b!.y); if (pinch) W.view.zoom(pinch / d); pinch = d; a!.t = b!.t = 0; } else if (Math.hypot(p.x - p.sx, p.y - p.sy) > 6 || !p.t) { p.t = 0; W.view.drag(dx, dy, innerHeight); const now = performance.now(), dt = Math.max(1, now - swipe.at) / 1000, k = Math.min(1, dt / 0.05); if (dt > 0.12) swipe = { x: 0, y: 0, at: now }; else { swipe.x += (dx / dt - swipe.x) * k; swipe.y += (dy / dt - swipe.y) * k; swipe.at = now; } }
});
const lift = (e: PointerEvent) => { clearTimeout(held); const p = P.get(e.pointerId); if (p && !p.t && P.size === 1 && e.type === 'pointerup' && performance.now() - swipe.at < 60) W.view.flick(swipe.x, swipe.y); P.delete(e.pointerId); pinch = 0; if (p && p.t && performance.now() - p.t < 450 && e.type === 'pointerup' && signedIn) tap(e.clientX, e.clientY); };
gl.addEventListener('pointerup', lift); gl.addEventListener('pointercancel', lift); gl.addEventListener('wheel', (e) => { e.preventDefault(); W.view.zoom(e.deltaY > 0 ? 1.08 : 0.925); }, { passive: false });
const ray = new THREE.Raycaster();
/** A long press on the player's own character opens what it can do. Through its own eyes, or close to the table, there is nothing else to press on, so anywhere will do. */
function hold(id: number) {
  const p = P.get(id), b = me(); if (!p || !p.t || P.size !== 1 || !b) return; const other = personAt(p.x, p.y, 99, false); if (W.view.mode === 'float' || W.view.third ? personAt(p.x, p.y, 99, true) !== W.me : other && W.view.mode === 'eyes') return;
  p.t = 0; if (settings.vibrate) navigator.vibrate?.(25); actSheet();
}
/** Who is under the finger: anywhere from the knees to the top of the head, and `wide` metres to each side. */
function personAt(x: number, y: number, far: number, own: boolean, wide = 0.235) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), W.view.cam); let best = 0, bd = far;
  for (const b of W.crowd.all.values()) { if ((b.pub.id === W.me && !own) || !b.p.root.visible) continue; b.p.root.updateWorldMatrix(true, true); const z = b.p.headTop(new THREE.Vector3()), a = new THREE.Vector3(z.x, 0.35, z.z), on = new THREE.Vector3(); if (ray.ray.distanceSqToSegment(a, z, on) < wide * wide) { const d = on.distanceTo(ray.ray.origin); if (d < bd && d < 16) { bd = d; best = b.pub.id; } } }
  return best;
}
function tap(x: number, y: number) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), W.view.cam); const hits = ray.intersectObjects([...W.tables.values()].map((t) => t.hit), false), h = hits[0];
  // A tap on somebody else shows their name over them. A place to bet on comes first: there only somebody who really stands in front of it counts, and close to the table nobody does.
  const T = h?.object.userData['table'] as TableView | undefined, bet = !!T && T === mine() && !!T.spotAt(h!.point) && (T.info.game === 'slots' || T.msg?.s.phase === 'bet'), was = who.id;
  const best = !bet ? personAt(x, y, h ? h.distance + 0.6 : 16, false) : W.view.mode === 'close' ? 0 : personAt(x, y, h!.distance, false, 0.14); who.close(); if (best) { if (best !== was) who.open(best, W.crowd.all.get(best)!.pub.name); return; } if (was && !bet) return;
  if (!h || h.distance > 24) return;
  const t = h.object.userData['table'] as TableView; if (t !== mine()) return tableSheet(t); const s = t.spotAt(h.point), S = t.msg?.s; if (!s || !S) return; if (t.info.game === 'slots') { if (s.seat === me()!.pub.seat && S.m[s.seat!]?.back !== null) spin(); return; } if (S.phase !== 'bet') return;
  if (s.seat !== undefined) { const m = me()!; if (!canLay(t, s.seat)) return m.pub.seat < 0 && t.msg!.seats[s.seat] === null ? undefined : say(why('no_bet_there')); act({ t: 'bet', seat: s.seat, amt: chip }); } else act(t.info.game === 'crash' ? { t: 'bet', amt: chip, auto: Number(autoX) || 0 } : { t: 'bet', spot: s.spot, amt: chip });
}
const setStick = (x: number, y: number) => { const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } W.view.stick.x = x; W.view.stick.y = y; knob.style.transform = `translate(${x * 36}px,${-y * 36}px)`; };
let sid = -1; const sm = (e: PointerEvent) => { const r = stick.getBoundingClientRect(); setStick((e.clientX - r.left - r.width / 2) / 44, -(e.clientY - r.top - r.height / 2) / 44); };
stick.addEventListener('pointerdown', (e) => { wake(); sid = e.pointerId; stick.setPointerCapture(sid); sm(e); }); stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) sm(e); }); for (const n of ['pointerup', 'pointercancel'] as const) stick.addEventListener(n, () => { sid = -1; setStick(0, 0); });
updown.querySelectorAll('button').forEach((b) => { b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); W.view.stick.up = Number(b.dataset['u']); }); for (const n of ['pointerup', 'pointercancel'] as const) b.addEventListener(n, () => (W.view.stick.up = 0)); });
const keys = new Set<string>(); const typing = () => document.activeElement instanceof HTMLInputElement;
addEventListener('keydown', (e) => { if (typing() || !signedIn) return; keys.add(e.code); if (e.code === 'Digit1') setMode('eyes'); if (e.code === 'Digit2') setMode('close'); if (e.code === 'Digit3') setMode('float'); if (e.code === 'Escape') closeSheet(); keysNow(); }); addEventListener('keyup', (e) => { keys.delete(e.code); keysNow(); }); addEventListener('blur', () => { keys.clear(); if (W) { setStick(0, 0); W.view.stick.up = 0; } });
function keysNow() { const k = (...c: string[]) => (c.some((x) => keys.has(x)) ? 1 : 0); setStick(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown')); W.view.stick.up = k('KeyE', 'Space') - k('KeyQ', 'ShiftLeft'); }

// ---- the loop
let last = 0, sentAt = 0, focusAt = 0, sent = [0, 0, 0], lookSent = 0;
function loop(now: number) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; for (const [id, b] of W.crowd.all) b.p.talk = social.voice.group ? social.voice.mouth(id, id === W.me) : 0; W.update(dt, now); muffle(W.view.cam.position.z > PLAZA_Z ? 0.12 + W.lobby.open * 0.88 : 1);
  if (!signedIn) return; if (drag?.on) dragTo(dragAt[0]!, dragAt[1]!); const t = mine(), b = me(), c = W.view.cam.position;
  if (now - focusAt > 400) { focusAt = now; lookAround(); if (now - placeAt > 3000) { placeAt = now; keepPlace(); } net.send({ t: 'focus', x: +c.x.toFixed(1), z: +c.z.toFixed(1) }); if (t && W.view.mode === 'eyes' && !W.view.third && Math.abs(W.view.yaw - lookSent) > 0.12) { lookSent = W.view.yaw; net.send({ t: 'look', ry: +lookSent.toFixed(2) }); } }
  if (t) {
    const e = panel.querySelector<HTMLElement>('[data-time]'); if (e) { const s = Math.ceil(t.left(now) / 1000), S = t.msg?.s; e.textContent = String(s); e.classList.toggle('hot', s <= 5 && (S?.phase === 'bet' || S?.phase === 'play' || !!S?.can)); }
    const m = t.info.game === 'crash' ? panel.querySelector<HTMLElement>('[data-mult]') : null; if (m) { const x = multiplier(t, now); m.textContent = x.toFixed(2) + 'x'; const k = panel.querySelector<HTMLElement>('[data-cash]'), bet = t.msg?.s.bets.find((q: any) => q[0] === W.me); if (k && bet) k.textContent = tr('לצאת עם {0}', money(Math.floor(bet[1] * Math.min(x, capOf(bet[1]))))); }
  }
  if (who.id) { if (editing) who.close(); else { const q = W.crowd.all.get(who.id); who.follow(q, W.view.cam, now, whoAt, q ? W.crowd.tint(q) : ''); } } W.crowd.picked = who.id; social.tick(); void b;
}
addEventListener('resize', () => { if (!W) return; W.resize(); W.update(0.001, performance.now()); html = ''; draw(); }); document.addEventListener('visibilitychange', () => { if (!signedIn) return; if (document.hidden) { hiddenAt = Date.now(); keepPlace(); net.send({ t: 'away' }); } else { net.send({ t: 'back' }); net.nudge(); } }); addEventListener('pageshow', (e) => { if (e.persisted) net.nudge(); }); gl.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lostGl = window.setTimeout(() => location.reload(), 4000); }); gl.addEventListener('webglcontextrestored', () => clearTimeout(lostGl)); addEventListener('online', () => net.nudge()); document.addEventListener('gesturestart', (e) => e.preventDefault());

(async () => {
  const load = el('<div id="load">' + tr('פותחים את הקזינו…') + '</div>'); document.body.append(load);
  try {
    await Promise.all([loadPeople(), document.fonts.load(`700 40px ${FONT}`, 'אב'), document.fonts.load(`700 40px ${FONT}`, 'AB'), document.fonts.load(`800 40px ${FONT}`, 'אב12')]);
    W = new World(gl); W.lobby.onDoor = () => { if (W.view.cam.position.distanceTo(new THREE.Vector3(0, 1.6, PLAZA_Z)) < 9) sound.door(); }; W.view.onIntro = (k) => { if (k === 'greet') { W.lobby.greet(); say(tr('ערב טוב, {0}. ברוכים הבאים!', me()?.pub.name ?? ''), 'win', 3200); } }; W.onWalk = (x, z, ry) => { const n = performance.now(); if (n - sentAt < 110) return; if (Math.hypot(x - sent[0]!, z - sent[1]!) < 0.02 && Math.abs(ry - sent[2]!) < 0.05) return; sentAt = n; sent = [x, z, ry]; const X = +x.toFixed(2), Z = +z.toFixed(2), ok = walkable(X, Z, W.view.places); /* right beside a wall, a rounded place can be just inside it */ net.send({ t: 'move', x: ok ? X : x, z: ok ? Z : z, ry: +ry.toFixed(2) }); };
    (window as any).casino = { W, net, tap, setMode, ray, lost }; const who = await api('me').catch(() => ({ user: null }));
    if (who.user) { demo(); enter(); } else showLogin(); requestAnimationFrame(loop); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); setTimeout(() => { load.style.opacity = '0'; setTimeout(() => load.remove(), 500); }, 150);
  } catch (e) { console.error(e); load.textContent = tr('המכשיר הזה לא מצליח להציג תלת ממד. נסו לעדכן את הדפדפן.'); }
})();
void BJ;
