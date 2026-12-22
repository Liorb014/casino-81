import '@fontsource-variable/rubik';
import './style.css';
import * as THREE from 'three';
import { BJ, GAMES, WINGS, type Game } from '../shared/layout.ts';
import { COLORS, EXTRAS, HAIRS, HAIR_COLORS, OUTFITS, SKINS, randomLook, type Look } from '../shared/look.ts';
import { MAX_X } from '../shared/crash.ts';
import { Net, api, type Pub } from './net.ts';
import { muted, setMuted, sound, wake } from './sound.ts';
import { loadPeople } from './three/people.ts';
import { CHIPS, chipName } from './three/pieces.ts';
import { money, multiplier, type TableView } from './three/tables.ts';
import { FONT, GAME_COLOR, GAME_NAME } from './three/textures.ts';
import type { Mode } from './three/view.ts';
import { World } from './three/world.ts';

const ui = document.getElementById('ui')!;
const el = <T extends HTMLElement = HTMLElement>(html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as T; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  eye: icon('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), zoom: icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M21 21l-5.6-5.6M10.5 7.8v5.4M7.8 10.5h5.4"/>'),
  fly: icon('<path d="M3 11s3.4-5 9-5 9 5 9 5-3.4 5-9 5-9-5-9-5z"/><circle cx="12" cy="11" r="2.4"/><path d="M7 20c3 1.6 7 1.6 10 0"/>'), menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  on: icon('<path d="M4 9v6h4l5 4V5L8 9H4zM17 9a4 4 0 010 6M19.5 6.5a8 8 0 010 11"/>'), off: icon('<path d="M4 9v6h4l5 4V5L8 9H4zM17 10l4 4M21 10l-4 4"/>'), up: icon('<path d="M12 19V5M6 11l6-6 6 6"/>'), down: icon('<path d="M12 5v14M6 13l6 6 6-6"/>'), x: icon('<path d="M6 6l12 12M18 6L6 18"/>'), table: icon('<ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M12 13v7M8 20h8"/>'),
};
const WHY: Record<string, string> = {
  bad_name: 'שם משתמש: 2 עד 16 אותיות או ספרות', bad_pass: 'סיסמה: לפחות 6 תווים', name_taken: 'השם הזה כבר תפוס', wrong: 'שם המשתמש או הסיסמה לא נכונים', slow_down: 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות', server: 'השרת לא עונה כרגע. נסו שוב',
  no_chips: 'אין מספיק צ\'יפים', closed: 'ההימורים סגורים', max_bet: 'ההימור המרבי הוא 10,000', no_bet_there: 'אפשר לשים צ\'יפים רק על יד שכבר יש עליה הימור', no_bet: 'קודם שמים הימור', seat_taken: 'הכיסא תפוס', full: 'אין מקום לעמוד בשולחן הזה', private: 'זה שולחן פרטי', no_table: 'השולחן כבר נסגר', not_turn: 'זה לא התור שלך', too_late: 'מאוחר מדי, הטיל התרסק', enough: 'יש לך עדיין צ\'יפים', not_now: 'אי אפשר עכשיו',
};

// ---- state
let W: World; const net = new Net();
let chips = 0, inPlay = 0, online = 1, tables: [number, Game, number, number, number, number][] = [], chip = 25, refill = { below: 100, to: 5000 }, signedIn = false, seenMe = false, fresh = false;
let lastBets: Partial<Record<Game, any[]>> = {}, autoX = localStorage.getItem('auto') ?? '', lastTurn = '', lastBal = 0;
const me = () => W.crowd.all.get(W.me);
const mine = () => W.myTable();
const act = (a: any) => net.send({ t: 'act', a });

// ---- the parts of the screen
const top = el(`<div id="top"><div id="bal" class="glass" aria-live="polite"></div><div id="where"></div><button class="icon glass" id="snd" aria-label="צלילים"></button><button class="icon glass" id="menu" aria-label="תפריט">${I.menu}</button></div>`);
const modes = el(`<div id="modes" class="glass" role="group" aria-label="מבט"><button data-m="eyes">${I.eye}עיניים</button><button data-m="close">${I.zoom}מקרוב</button><button data-m="float">${I.fly}ריחוף</button></div>`);
const bottom = el('<div id="bottom"><div id="panel" class="glass"></div></div>'), panel = bottom.firstElementChild as HTMLElement;
const toast = el('<div id="toast" class="glass" role="status"></div>'), stick = el('<div id="stick"><i></i></div>'), knob = stick.firstElementChild as HTMLElement;
const updown = el(`<div id="updown"><button class="icon glass" data-u="1" aria-label="למעלה">${I.up}</button><button class="icon glass" data-u="-1" aria-label="למטה">${I.down}</button></div>`);
let toastT = 0;
function say(text: string, cls = '', ms = 2200) { toast.textContent = text; toast.className = 'glass on ' + cls; clearTimeout(toastT); toastT = window.setTimeout(() => toast.classList.remove('on'), ms); }

// ---- sign in
let login: HTMLElement | null = null;
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone || /Casino81App/.test(navigator.userAgent), ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
function showLogin(note = '') {
  signedIn = false; ui.replaceChildren(toast); let up = !localStorage.getItem('name');
  const name = localStorage.getItem('name') ?? '';
  login = el(`<div id="login"><form class="glass" autocomplete="on"><h1 dir="ltr">CASINO 81</h1><p class="sub">קזינו תלת ממדי עם חברים</p>
    <label class="f">שם משתמש<input type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" required value="${esc(name)}"></label>
    <label class="f">סיסמה<span class="pw"><input type="password" name="password" minlength="6" maxlength="200" required><button type="button" id="eye">הצג</button></span></label>
    <label class="check"><input type="checkbox" name="remember" checked> לזכור אותי במכשיר הזה</label><div class="err" role="alert">${esc(note)}</div>
    <button class="btn go" id="send"></button><button type="button" class="swap"></button>
    <p class="small">משחקים בצ'יפים של משחק בלבד. אין כאן כסף אמיתי, הפקדות או משיכות.</p>${standalone ? '' : `<p class="small">${ios ? 'להתקנה באייפון: לחצו על שיתוף ואז על "הוספה למסך הבית".' : /Android/.test(navigator.userAgent) ? 'להתקנה: בתפריט הדפדפן בחרו "התקנת האפליקציה".' : ''}</p>`}</form></div>`);
  const f = login.querySelector('form')!, pw = f.elements.namedItem('password') as HTMLInputElement, err = f.querySelector('.err')!, send = f.querySelector<HTMLButtonElement>('#send')!, swap = f.querySelector('.swap')!;
  const mode = () => { send.textContent = up ? 'הרשמה וכניסה' : 'כניסה לקזינו'; swap.textContent = up ? 'כבר יש לי משתמש' : 'משתמש חדש? להרשמה'; pw.autocomplete = up ? 'new-password' : 'current-password'; };
  mode(); swap.addEventListener('click', () => { up = !up; err.textContent = ''; mode(); });
  f.querySelector('#eye')!.addEventListener('click', (e) => { pw.type = pw.type === 'password' ? 'text' : 'password'; (e.target as HTMLElement).textContent = pw.type === 'password' ? 'הצג' : 'הסתר'; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); wake(); send.disabled = true; err.textContent = '';
    try {
      const r = await api(up ? 'register' : 'login', { name: (f.elements.namedItem('username') as HTMLInputElement).value, password: pw.value, remember: (f.elements.namedItem('remember') as HTMLInputElement).checked });
      localStorage.setItem('name', r.user.name); fresh = up; enter();
    } catch (x) { err.textContent = WHY[(x as Error).message] ?? WHY['server']!; send.disabled = false; }
  });
  ui.prepend(login); demo();
}
/** A few made-up guests, so the casino behind the sign-in form isn't empty. They exist only on this screen. */
function demo() {
  W.crowd.clear(); W.me = 0; W.view.drift = true; W.view.mirror = false; W.view.mode = 'float';
  const list: typeof tables = []; let id = -1; for (const g of GAMES) for (let i = 0; i < WINGS[g].minTables; i++) list.push([id--, g, i, 0, 0, 5]); W.setTables(list);
  let s = 11; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), p = (n: number, o: Partial<Pub>) => W.crowd.upsert({ id: -100 - n, name: '', look: randomLook(r), x: 0, z: 0, ry: 0, table: 0, seat: -1, stand: -1, mode: 'eyes', away: false, ...o }, false);
  [[4, 3, 1], [4.8, 3.6, -2.2], [-4.2, -3, 0.6], [-3.6, -3.9, -0.8], [5.5, -4.6, 2], [-6, 4, 1.4]].forEach(([x, z, ry], i) => p(i, { x, z, ry })); [[-1, 1], [-1, 3], [-2, 2], [-5, 1], [-5, 3], [-7, 3], [-9, 2], [-10, 4]].forEach(([t, seat], i) => p(20 + i, { table: t, seat }));
}
function enter() {
  login?.remove(); login = null; signedIn = true; seenMe = false; W.crowd.clear(); W.view.drift = false; W.view.mode = 'eyes'; W.view.yaw = Math.PI; W.view.pitch = -0.02; W.view.blend(); ui.replaceChildren(stick, updown, bottom, top, modes, toast); net.start();
}

// ---- messages from the server
net.onMessage = (m) => {
  switch (m.t) {
    case 'hello': W.me = m.me.id; chips = m.me.chips; inPlay = m.me.inPlay; online = m.online; refill = m.refill; lastBal = chips + inPlay; W.crowd.clear(); W.crowd.upsert(m.me, true); if (!seenMe) { seenMe = true; if (m.me.table) { W.view.mode = 'close'; } else if (fresh) { fresh = false; lookSheet(true); } else setTimeout(() => signedIn && !mine() && gamesSheet(), 900); } net.send({ t: 'mode', mode: W.view.mode }); draw(); break;
    case 'tables': tables = m.list; if (m.online) online = m.online; W.setTables(m.list); draw(); break;
    case 'people': for (const p of m.add as Pub[]) { const was = W.crowd.all.get(p.id)?.pub.table; W.crowd.upsert(p, p.id === W.me); if (p.id === W.me && was !== p.table) moved(was ?? 0, p.table); } for (const [i, x, z, r] of m.mv) W.crowd.move(i, x, z, r); for (const i of m.gone) W.crowd.remove(i); break;
    case 'table': remember(m); W.table(m); if (mine()?.info.id === m.id) after(m); break;
    case 'me': chips = m.chips; inPlay = m.inPlay; draw(); break;
    case 'at': { const b = me(); if (b && !b.path.length) { b.p.root.position.x = b.tx = m.x; b.p.root.position.z = b.tz = m.z; } break; }
    case 'no': say(WHY[m.why] ?? 'אי אפשר עכשיו'); draw(); break;
  }
};
net.onState = (s) => {
  document.getElementById('offline')?.remove();
  if (s === 'out') { net.stop(); return showLogin('צריך להיכנס שוב'); }
  if (s === 'on') return;
  const o = el(`<div id="offline"><div class="glass">${s === 'other' ? '<b>המשתמש הזה פתוח עכשיו במכשיר אחר</b><button class="btn go">לשחק כאן</button>' : '<b>מתחבר מחדש…</b><span class="small">הכיסא שלך נשמר</span>'}</div></div>`); o.querySelector('button')?.addEventListener('click', () => { o.remove(); net.start(); }); ui.append(o);
};
function moved(was: number, now: number) {
  if (now) { closeSheet(); const b = me()!; setTimeout(() => { if (mine()?.info.id === now && W.view.mode === 'eyes') { W.view.yaw = b.try; setMode('close'); } }, Math.min(2900, b.path.length ? 2700 : 0)); } else if (was) { if (W.view.mode === 'close') setMode('eyes'); W.view.pitch = -0.03; }
  draw();
}
/** Keeps the bets of the round, for the "same again" button. */
function remember(m: any) {
  const t = W.tables.get(m.id), o = t?.msg; if (!t || t !== mine() || !o || o.s.phase !== 'bet' || m.s.phase === 'bet') return; const g = t.info.game, L: any[] = [];
  if (g === 'blackjack') m.s.spots.forEach((s: any, seat: number) => { if (s?.p === W.me) L.push({ t: 'bet', seat: 'own', amt: s.hands[0].bet }); }); else if (g === 'crash') for (const [p, a] of m.s.bets) { if (p === W.me) L.push({ t: 'bet', amt: a }); } else for (const [p, spot, a] of m.s.bets) if (p === W.me) L.push({ t: 'bet', spot, amt: a });
  if (L.length) lastBets[g] = L;
}
function after(m: any) {
  const s = m.s, t = mine()!, k = t.info.id + ':' + s.round;
  if (s.phase === 'show' && lastTurn !== 'w' + k) {
    lastTurn = 'w' + k; let stake = 0, back = 0; if (t.info.game === 'crash') { const b = s.bets.find((x: any) => x[0] === W.me); if (b && !b[2]) { stake = b[1]; } else stake = back = 0; } else { const w = s.wins.find((x: any) => x[0] === W.me); if (w) { stake = w[1]; back = w[2]; } }
    if (stake) { const d = back - stake; setTimeout(() => say(d > 0 ? `זכית ב-${money(d)}` : d < 0 ? `הפסדת ${money(-d)}` : 'תיקו, ההימור חזר', d > 0 ? 'win' : d < 0 ? 'lose' : '', 2600), t.info.game === 'blackjack' ? 500 : 0); }
  }
  if (t.info.game === 'crash') { const b = s.bets.find((x: any) => x[0] === W.me); if (b?.[2] && lastTurn !== 'c' + k) { lastTurn = 'c' + k; say(`יצאת ב-${b[2].toFixed(2)}x, זכית ב-${money(b[3] - b[1])}`, 'win'); } }
  if (s.turn && s.spots[s.turn.seat]?.p === W.me && lastTurn !== 't' + k + s.turn.hand) { lastTurn = 't' + k + s.turn.hand; sound.turn(); if ('vibrate' in navigator) navigator.vibrate?.(60); }
  draw();
}

// ---- the panel at the bottom
const MONEY = () => chips;
function chipRow(on: boolean) { return `<div class="row scroll">${CHIPS.map(([v, c]) => `<button class="chip ${v === chip ? 'on' : ''}" style="--c:${c}" data-chip="${v}" aria-label="צ'יפ של ${v}" ${!on || v > MONEY() ? 'disabled' : ''}>${chipName(v)}</button>`).join('')}</div>`; }
const time = (t: TableView) => (t.left() > 0 ? '<span class="time" data-time></span>' : '');
let html = '', drawn = 0, padKey = '', padPx = 0;
function draw() { if (!drawn) drawn = requestAnimationFrame(() => { drawn = 0; paint(); }); }
function paint() {
  if (!signedIn) return;
  const t = mine(), b = me(), v = W.view.mode;
  document.getElementById('bal')!.innerHTML = `<i></i>${money(chips)}${inPlay ? `<small>+${money(inPlay)} על השולחן</small>` : ''}`; document.getElementById('snd')!.innerHTML = muted ? I.off : I.on;
  document.getElementById('where')!.textContent = t ? `${GAME_NAME[t.info.game]} · שולחן ${t.info.idx + 1}${t.info.solo ? ' · פרטי' : ''}` : `${online} בקזינו`;
  modes.querySelectorAll<HTMLButtonElement>('button').forEach((x) => { x.classList.toggle('on', x.dataset['m'] === v); x.setAttribute('aria-pressed', String(x.dataset['m'] === v)); x.disabled = x.dataset['m'] === 'close' && !t; });
  let h = '';
  const low = chips + inPlay < refill.below ? `<button class="btn green" data-a="refill">לקבל ${money(refill.to)} צ'יפים חינם</button>` : '';
  if (!t || !b) h = `<div class="line">${v === 'float' ? 'העיניים מרחפות והדמות נשארת במקום' : 'גררו כדי להסתכל, והזיזו את הג\'ויסטיק כדי ללכת'}</div><div class="row fill">${low}<button class="btn go" data-a="games">לבחור משחק</button></div>`;
  else {
    const S = t.msg?.s, g = t.info.game, seat = b.pub.seat, can = S?.phase === 'bet', bar: string[] = [], L = lastBets[g]?.reduce((a, x) => a + x.amt, 0) ?? 0; let line = '', row = '';
    const again = (has: boolean) => (!has && L && L <= chips ? `<button class="btn" data-a="again">שוב ${money(L)}</button>` : ''), ready = S?.ready.includes(W.me), names = (p: number) => esc(W.crowd.all.get(p)?.pub.name ?? 'שחקן');
    if (!S) line = 'רגע, השולחן נטען…';
    else if (g === 'blackjack') {
      const my = seat >= 0 ? S.spots[seat] : null, own = my?.p === W.me ? my : null, turn = S.turn && S.spots[S.turn.seat], myTurn = turn?.p === W.me, backs = S.spots.flatMap((s: any, i: number) => (s && s.p !== W.me ? [[i, s] as const] : []));
      if (can) {
        const staked = own || backs.some(([, s]: any) => s.hands[0].backs.some((x: any) => x[0] === W.me)); line = own ? (ready ? 'ממתינים לשאר השחקנים' : `ההימור שלך: <b>${money(own.hands[0].bet)}</b>`) : seat >= 0 ? 'שימו צ\'יפ על העיגול שלכם' : 'אפשר להמר על ידיים של אחרים'; bar.push(chipRow(true)); if (backs.length) bar.push(`<div class="row scroll backs"><span>להמר ${money(chip)} על היד של:</span>${backs.map(([i, s]: any) => `<button class="btn" data-back="${i}">${names(s.p)}</button>`).join('')}</div>`);
        row = (seat >= 0 ? `<button class="btn ${own ? '' : 'go'}" data-a="own">${own ? '+' : 'להמר'} ${money(chip)}</button>` : '') + again(!!staked) + (staked ? `<button class="btn" data-a="clear">ניקוי</button>` : '') + (own ? `<button class="btn go" data-a="ready" ${ready ? 'disabled' : ''}>לחלק קלפים</button>` : '');
      } else {
        const cur = own?.hands[myTurn ? S.turn.hand : 0], hands = own ? own.hands.map((x: any) => `${x.total}${x.soft && x.total < 21 ? ' רך' : ''}`).join(' / ') : '';
        line = S.phase === 'deal' ? 'מחלקים קלפים' : (own ? `<span class="hand">היד שלך: <b>${hands}</b></span>` : '') + (S.dealer.length ? `<span>הדילר: <b>${S.dealerTotal}</b></span>` : '') + (S.phase === 'play' && !myTurn && turn ? `<span>התור של ${names(turn.p)}</span>` : S.phase === 'dealer' ? '<span>הדילר משחק</span>' : '');
        if (myTurn && S.can && cur) row = `<button class="btn green" data-a="hit">קלף</button><button class="btn red" data-a="stand">לעצור</button><button class="btn" data-a="double" ${S.can.double && chips >= cur.bet ? '' : 'disabled'}>הכפלה</button>${S.can.split ? `<button class="btn" data-a="split" ${chips >= own.hands[S.turn.hand].bet ? '' : 'disabled'}>פיצול</button>` : ''}`;
      }
    } else if (g === 'crash') {
      const x = S.bets.find((q: any) => q[0] === W.me);
      if (can) { line = x ? (ready ? 'ממתינים לשיגור' : `ההימור שלך: <b>${money(x[1])}</b>`) : 'מהמרים לפני השיגור ויוצאים לפני ההתרסקות'; bar.push(chipRow(true)); row = `<button class="btn ${x ? '' : 'go'}" data-a="bet">${x ? '+' : 'להמר'} ${money(chip)}</button>${again(!!x)}${x ? `<button class="btn" data-a="clear">ניקוי</button><button class="btn go" data-a="ready" ${ready ? 'disabled' : ''}>לשגר</button>` : ''}<label class="auto">יציאה אוטומטית ב-<input type="number" inputmode="decimal" id="auto" min="1.01" max="${MAX_X}" step="0.01" placeholder="ללא" value="${esc(autoX)}"></label>`; }
      else if (S.phase === 'fly') { line = `<span class="mult" data-mult dir="ltr"></span>${x?.[2] ? `<span>יצאת ב-<b dir="ltr">${x[2].toFixed(2)}x</b></span>` : S.auto ? `<span>יציאה אוטומטית ב-<b dir="ltr">${S.auto}x</b></span>` : ''}`; if (x && !x[2]) row = '<button class="btn green" data-a="cash" data-cash></button>'; }
      else line = `<span class="mult" dir="ltr">${S.end.toFixed(2)}x</span><span>${S.end >= MAX_X ? 'הגיע לפסגה' : 'התרסק'}</span>`;
    } else {
      const my = S.bets.filter((q: any) => q[0] === W.me).reduce((a: number, q: any) => a + q[2], 0), res = S.result;
      if (can) { line = my ? (ready ? 'ממתינים לשאר השחקנים' : `ההימורים שלך: <b>${money(my)}</b>`) : g === 'roulette' ? 'בחרו צ\'יפ ולחצו על המקום בשולחן' : 'בחרו צ\'יפ ולחצו על סמל בשולחן'; bar.push(chipRow(true)); row = again(!!my) + (my ? `<button class="btn" data-a="clear">ניקוי</button><button class="btn go" data-a="ready" ${ready ? 'disabled' : ''}>לסובב</button>` : ''); }
      else line = S.phase === 'spin' ? 'אין יותר הימורים' : g === 'roulette' ? `יצא <b>${res}</b>` : 'הגלגל נעצר';
    }
    h = `<div class="line">${S && S.phase !== 'deal' && S.phase !== 'fly' ? time(t) : ''}${line}</div>${bar.join('')}${row || low ? `<div class="row fill">${can ? low : ''}${row}</div>` : ''}`;
  }
  // The number field keeps its text and the keyboard while everything around it changes.
  if (h !== html && !(document.activeElement?.id === 'auto' && h.includes('id="auto"'))) { html = h; panel.innerHTML = h; panel.querySelector('.chip.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  panel.classList.toggle('wide', !!t);
  const walk = (!t && v !== 'float') || v === 'float', ph = panel.offsetHeight + 24; stick.style.display = walk ? '' : 'none'; updown.style.display = v === 'float' ? '' : 'none'; stick.style.bottom = updown.style.bottom = `calc(${ph}px + var(--sb))`;
  // While betting the picture must not move under the finger, so the room kept for the buttons only grows.
  const pk = t ? t.info.id + (t.msg?.s.phase === 'bet' ? 'b' : 'p') + W.view.mode + innerHeight : ''; let px = panel.offsetHeight + 16; if (t && t.msg?.s.phase === 'bet') { px = Math.max(px, innerHeight < 520 ? 130 : 188, pk === padKey ? padPx : 0); } padKey = pk; padPx = px;
  if (!W.view.mirror) W.view.pad.bottom = Math.min(0.5, px / innerHeight); W.view.pad.top = Math.min(0.2, (innerWidth < innerHeight ? 122 : 58) / innerHeight); W.view.pad.right = innerWidth > innerHeight ? 0 : 0;
}
function placeOwn() { const b = me(); if (b) act({ t: 'bet', seat: b.pub.seat, amt: chip }); }
panel.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return; wake(); const d = b.dataset, t = mine();
  if (d['chip']) { chip = Number(d['chip']); sound.tap(); return draw(); } if (d['back']) return act({ t: 'bet', seat: Number(d['back']), amt: chip });
  switch (d['a']) {
    case 'games': return gamesSheet(); case 'refill': return net.send({ t: 'refill' }); case 'own': return placeOwn(); case 'bet': return act({ t: 'bet', amt: chip, auto: Number(autoX) || 0 });
    case 'again': for (const x of lastBets[t!.info.game] ?? []) act({ ...x, ...(x.seat === 'own' ? { seat: me()!.pub.seat } : {}), ...(t!.info.game === 'crash' ? { auto: Number(autoX) || 0 } : {}) }); return;
    case undefined: return; default: act({ t: d['a'] });
  }
});
panel.addEventListener('change', (e) => { const i = e.target as HTMLInputElement; if (i.id === 'auto') { const n = Number(i.value); autoX = n >= 1.01 ? String(Math.min(MAX_X, n)) : ''; i.value = autoX; localStorage.setItem('auto', autoX); act({ t: 'auto', auto: Number(autoX) || 0 }); i.blur(); draw(); } });

// ---- views
function setMode(m: Mode) { if (m === 'close' && !mine()) return; const g = mine()?.info.game; W.view.seatPitch = g === 'wheel' ? 0.04 : g === 'crash' ? 0.12 : -0.4; W.view.setMode(m, me()); net.send({ t: 'mode', mode: m }); draw(); }
modes.addEventListener('click', (e) => { const m = (e.target as HTMLElement).closest('button')?.dataset['m'] as Mode | undefined; if (m) { wake(); setMode(m); } });
top.querySelector('#snd')!.addEventListener('click', () => { wake(); setMuted(!muted); draw(); });
top.querySelector('#menu')!.addEventListener('click', () => { wake(); menuSheet(); });

// ---- sheets
let closeSheet = () => {};
function sheet(title: string, body: string, onClick: (d: DOMStringMap) => void, onClose = () => {}, dim = true) {
  closeSheet(); const s = el(`<div id="sheet" class="glass" role="dialog" aria-label="${title}"><div class="head"><h2>${title}</h2><button class="icon" data-x aria-label="סגירה">${I.x}</button></div><div style="display:grid;gap:12px">${body}</div></div>`), sh = el('<div id="shade"></div>'); if (!dim) sh.style.background = 'none';
  closeSheet = () => { s.remove(); sh.remove(); closeSheet = () => {}; onClose(); }; sh.addEventListener('click', () => closeSheet());
  s.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; if ('x' in b.dataset) return closeSheet(); onClick(b.dataset); }); ui.append(sh, s); return s;
}
const go = (o: any) => { closeSheet(); if (W.view.mode === 'float') { W.view.mode = 'eyes'; W.view.blend(); net.send({ t: 'mode', mode: 'eyes' }); } net.send({ t: 'goto', ...o }); };
function gamesSheet() {
  sheet('לאן הולכים?', GAMES.map((g) => { const L = tables.filter((t) => t[1] === g && !t[3]), n = tables.filter((t) => t[1] === g).reduce((a, t) => a + t[4], 0), busy = L.filter((t) => t[4] > 0); return `<div class="game" style="--g:${GAME_COLOR[g]}"><h3><span>${GAME_NAME[g]}</span><small>${n > 1 ? `${n} שחקנים עכשיו` : n ? 'שחקן אחד עכשיו' : 'פנוי'}</small></h3><div class="row fill"><button class="btn go" data-g="${g}">לשבת בשולחן</button><button class="btn" data-solo="${g}">לבד מול הדילר</button></div>${busy.length ? `<div class="tables">${busy.slice(0, 12).map((t) => `<button data-t="${t[0]}" ${t[5] ? '' : 'data-full'}>שולחן ${t[2] + 1} · ${t[4]} שחקנים${t[5] ? '' : ' · מלא'}</button>`).join('')}</div>` : ''}</div>`; }).join(''),
    (d) => { if (d['g']) go({ game: d['g'] }); else if (d['solo']) go({ game: d['solo'], solo: true }); else if (d['t']) { const t = W.tables.get(Number(d['t'])); if (t) tableSheet(t); } });
}
function tableSheet(t: TableView) {
  const i = t.info, bj = i.game === 'blackjack'; if (i.solo && i.solo !== W.me) return say('זה שולחן פרטי');
  sheet(`${GAME_NAME[i.game]} · שולחן ${i.idx + 1}`, `<div class="row fill"><button class="btn go" data-sit ${i.free ? '' : 'disabled'}>${i.free ? 'לשבת' : 'אין כיסא פנוי'}</button>${bj && !i.solo ? '<button class="btn" data-stand>לעמוד ולהמר על אחרים</button>' : ''}</div>`, (d) => go({ table: i.id, stand: 'stand' in d }));
}
function menuSheet() {
  const t = mine();
  sheet(esc(me()?.pub.name ?? ''), `<div class="row fill"><button class="btn go" data-k="games">לבחור משחק</button>${t ? '<button class="btn" data-k="up">לקום מהשולחן</button>' : ''}</div><div class="row fill"><button class="btn" data-k="look">הדמות שלי</button><button class="btn" data-k="rules">איך משחקים</button></div><div class="row fill"><button class="btn" data-k="out">יציאה מהמשתמש</button><button class="btn" data-k="all">יציאה מכל המכשירים</button></div>`,
    async (d) => { switch (d['k']) { case 'games': return gamesSheet(); case 'up': closeSheet(); return net.send({ t: 'getup' }); case 'look': return lookSheet(false); case 'rules': return rulesSheet(); case 'out': case 'all': closeSheet(); net.stop(); await api('logout', { everywhere: d['k'] === 'all' }).catch(() => {}); showLogin(); } });
}
function rulesSheet() {
  sheet('איך משחקים', `<div class="rules"><p><b>הצ'יפים</b> הם של המשחק בלבד ואין להם ערך בכסף. כשנגמרים, מקבלים עוד בחינם.</p><p><b>מבטים:</b> "עיניים" הוא המבט של הדמות, "מקרוב" מתקרב למשחק, ו"ריחוף" משחרר את העיניים לסיור בקזינו בזמן שהדמות נשארת במקום.</p>
  <p><b>בלאק ג'ק:</b> מתקרבים ל-21 בלי לעבור. בלאק ג'ק משלם 3 ל-2, והדילר עוצר ב-17. רק אתם רואים את הקלפים שלכם. אפשר לשים צ'יפים גם על יד של שחקן אחר שכבר הימר, בלי לראות את הקלפים שלה: זוכים או מפסידים יחד איתו. בהכפלה ההימור שלכם לא גדל, ובפיצול הוא נשאר על היד הראשונה.</p>
  <p><b>רולטה:</b> לחיצה על מספר, על קו בין מספרים או על פינה. אפס אחד. מספר משלם 35 ל-1.</p><p><b>גלגל המזל:</b> 54 משבצות. כל סמל משלם פי המספר שלו, והכוכב והכתר משלמים 40 ל-1.</p>
  <p><b>81x on crash:</b> המכפיל עולה מ-1.00 עד 81. יוצאים לפני ההתרסקות ומקבלים את ההימור כפול המכפיל. מי שנשאר עד 81 מקבל פי 81.</p></div>`, () => {});
}
const NAMES = { body: ['גבר', 'אישה'], hair: ['ללא', 'קצר', 'בצד', 'מתולתל', 'ארוך', 'אסוף', 'קוקו'], outfit: ['חליפה', 'וסט', 'חולצה', 'קיץ'], extra: ['ללא', 'משקפיים', 'משקפי שמש', 'כובע'] };
function lookSheet(first: boolean) {
  const b = me(); if (!b) return; const L: Look = { ...b.pub.look }, rows: [keyof Look, string, number][] = [['body', 'דמות', 2], ['skin', 'גוון עור', SKINS.length], ['hair', 'שיער', HAIRS], ['hairColor', 'צבע שיער', HAIR_COLORS.length], ['outfit', 'בגדים', OUTFITS], ['color', 'צבע בגדים', COLORS.length], ['extra', 'תוספת', EXTRAS]];
  const val = (k: keyof Look) => (k === 'skin' ? `<i class="sw" style="background:${SKINS[L.skin]}"></i>` : k === 'hairColor' ? `<i class="sw" style="background:${HAIR_COLORS[L.hairColor]}"></i>` : k === 'color' ? `<i class="sw" style="background:${COLORS[L.color]}"></i>` : k === 'outfit' && L.outfit === 3 && L.body ? 'שמלה' : NAMES[k as 'hair'][L[k]]!);
  if (b.pub.table && !b.path.length) say('הדמות יושבת, רואים אותה מלפנים');
  const s = sheet(first ? 'איך תיראו בקזינו?' : 'הדמות שלי', rows.map(([k, n]) => `<div class="pick"><span>${n}</span><button class="btn" data-k="${k}" data-d="-1" aria-label="${n}, הקודם">›</button><b data-v="${k}">${val(k)}</b><button class="btn" data-k="${k}" data-d="1" aria-label="${n}, הבא">‹</button></div>`).join('') + `<button class="btn go" data-ok>${first ? 'להיכנס לקזינו' : 'שמירה'}</button>`, (d) => {
    if ('ok' in d) { net.send({ t: 'look_as', look: L }); closeSheet(); return; } const k = d['k'] as keyof Look, n = rows.find((r) => r[0] === k)![2]; (L as any)[k] = (L[k] + Number(d['d']) + n) % n; b.p.setLook({ ...L }); s.querySelectorAll<HTMLElement>('[data-v]').forEach((x) => (x.innerHTML = val(x.dataset['v'] as keyof Look)));
  }, () => { W.view.mirror = false; W.view.pad.side = 0; for (const x of [bottom, stick, modes]) x.style.visibility = ''; W.view.blend(); const now = me(); if (now) now.p.setLook(now.pub.look); if (first) setTimeout(gamesSheet, 500); draw(); }, false);
  s.classList.add('look'); for (const x of [bottom, stick, modes]) x.style.visibility = 'hidden'; W.view.mirror = true; W.view.blend(); W.view.pad.side = innerWidth > innerHeight ? 0.2 : 0; W.view.pad.bottom = Math.min(0.55, s.offsetHeight / innerHeight);
}

// ---- fingers, mouse and keys
const P = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>(); let pinch = 0;
const gl = document.getElementById('gl') as HTMLCanvasElement;
gl.addEventListener('pointerdown', (e) => { wake(); (document.activeElement as HTMLElement | null)?.blur?.(); gl.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }); pinch = 0; });
gl.addEventListener('pointermove', (e) => {
  const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (P.size === 2) { const [a, b] = [...P.values()]; const d = Math.hypot(a!.x - b!.x, a!.y - b!.y); if (pinch) W.view.zoom(pinch / d); pinch = d; a!.t = b!.t = 0; } else if (Math.hypot(p.x - p.sx, p.y - p.sy) > 6 || !p.t) { p.t = 0; W.view.drag(dx, dy, innerHeight); }
});
const lift = (e: PointerEvent) => { const p = P.get(e.pointerId); P.delete(e.pointerId); pinch = 0; if (p && p.t && performance.now() - p.t < 450 && e.type === 'pointerup' && signedIn) tap(e.clientX, e.clientY); };
gl.addEventListener('pointerup', lift); gl.addEventListener('pointercancel', lift); gl.addEventListener('wheel', (e) => { e.preventDefault(); W.view.zoom(e.deltaY > 0 ? 1.08 : 0.925); }, { passive: false });
const ray = new THREE.Raycaster();
function tap(x: number, y: number) {
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), W.view.cam); const hits = ray.intersectObjects([...W.tables.values()].map((t) => t.hit), false), h = hits[0]; if (!h || h.distance > 24) return;
  const t = h.object.userData['table'] as TableView; if (t !== mine()) return tableSheet(t); const s = t.spotAt(h.point), S = t.msg?.s; if (!s || !S) return; if (S.phase !== 'bet') return;
  if (s.seat !== undefined) { const m = me()!; if (s.seat !== m.pub.seat && !S.spots[s.seat]) { if (t.msg!.seats[s.seat] === null) return; return say(WHY['no_bet_there']!); } act({ t: 'bet', seat: s.seat, amt: chip }); } else act(t.info.game === 'crash' ? { t: 'bet', amt: chip, auto: Number(autoX) || 0 } : { t: 'bet', spot: s.spot, amt: chip });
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
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; W.update(dt, now);
  if (!signedIn) return; const t = mine(), b = me(), c = W.view.cam.position;
  if (now - focusAt > 400) { focusAt = now; net.send({ t: 'focus', x: +c.x.toFixed(1), z: +c.z.toFixed(1) }); if (t && W.view.mode === 'eyes' && Math.abs(W.view.yaw - lookSent) > 0.12) { lookSent = W.view.yaw; net.send({ t: 'look', ry: +lookSent.toFixed(2) }); } }
  if (t) {
    const e = panel.querySelector<HTMLElement>('[data-time]'); if (e) { const s = Math.ceil(t.left(now) / 1000), S = t.msg?.s; e.textContent = String(s); e.classList.toggle('hot', s <= 5 && (S?.phase === 'bet' || S?.phase === 'play')); }
    const m = t.info.game === 'crash' ? panel.querySelector<HTMLElement>('[data-mult]') : null; if (m) { const x = multiplier(t, now); m.textContent = x.toFixed(2) + 'x'; const k = panel.querySelector<HTMLElement>('[data-cash]'), bet = t.msg?.s.bets.find((q: any) => q[0] === W.me); if (k && bet) k.textContent = `לצאת עם ${money(Math.floor(bet[1] * x))}`; }
  }
  void b;
}
addEventListener('resize', () => { if (!W) return; W.resize(); W.update(0.001, performance.now()); html = ''; draw(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) net.nudge(); }); addEventListener('online', () => net.nudge()); document.addEventListener('gesturestart', (e) => e.preventDefault());

(async () => {
  const load = el('<div id="load">פותחים את הקזינו…</div>'); document.body.append(load);
  try {
    await Promise.all([loadPeople(), document.fonts.load(`700 40px ${FONT}`, 'אב'), document.fonts.load(`700 40px ${FONT}`, 'AB'), document.fonts.load(`800 40px ${FONT}`, 'אב12')]);
    W = new World(gl); W.onWalk = (x, z, ry) => { const n = performance.now(); if (n - sentAt < 110) return; if (Math.hypot(x - sent[0]!, z - sent[1]!) < 0.02 && Math.abs(ry - sent[2]!) < 0.05) return; sentAt = n; sent = [x, z, ry]; net.send({ t: 'move', x: +x.toFixed(2), z: +z.toFixed(2), ry: +ry.toFixed(2) }); };
    (window as any).casino = { W, net, tap, setMode }; const who = await api('me').catch(() => ({ user: null }));
    if (who.user) { demo(); enter(); } else showLogin(); requestAnimationFrame(loop); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); setTimeout(() => { load.style.opacity = '0'; setTimeout(() => load.remove(), 500); }, 150);
  } catch (e) { console.error(e); load.textContent = 'המכשיר הזה לא מצליח להציג תלת ממד. נסו לעדכן את הדפדפן.'; }
})();
void BJ;
