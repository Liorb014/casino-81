import type { TableMsg } from './three/tables.ts';
import { isBlackjack, pointsOf, rankOf, total } from '../shared/cards.ts';
import { RBETS, colorOf } from '../shared/roulette.ts';
import { PAYS, SLICES, type Sym } from '../shared/wheel.ts';
import { SLOT_PAYS, STRIP, type SlotSym } from '../shared/slots.ts';
import { HAND_NAMES, category, score } from '../shared/poker.ts';
import { capOf } from '../shared/crash.ts';
import { cameUp, group } from './hands.ts';
import { en, t as tr } from './i18n.ts';

const SYM: Record<Sym, [string, string]> = { '1': ['1', '1'], '2': ['2', '2'], '5': ['5', '5'], '10': ['10', '10'], '20': ['20', '20'], star: ['כוכב', 'star'], crown: ['כתר', 'crown'] };
const SLOT: Record<SlotSym, [string, string]> = { cherry: ['דובדבן 🍒', 'cherry 🍒'], lemon: ['לימון 🍋', 'lemon 🍋'], bell: ['פעמון 🔔', 'bell 🔔'], bar: ['BAR', 'BAR'], seven: ['7', '7'], logo: ['81', '81'] };
const OUT: Record<string, [string, string]> = { low: ['1 עד 18', '1 to 18'], high: ['19 עד 36', '19 to 36'], even: ['זוגי', 'even'], odd: ['אי זוגי', 'odd'], red: ['אדום', 'red'], black: ['שחור', 'black'], doz1: ['1 עד 12', '1 to 12'], doz2: ['13 עד 24', '13 to 24'], doz3: ['25 עד 36', '25 to 36'] };
const L = (h: string, e: string) => (en ? e : h), pct = (x: number) => (x * 100 < 10 ? (x * 100).toFixed(1) : String(Math.round(x * 100))) + '%', ltr = (s: string | number) => `<span dir="ltr">${s}</span>`;
const P = (h: string, e: string, cls = '') => `<p class="${cls}">${L(h, e)}</p>`;
const spot = (s: string) => (OUT[s] ? L(...OUT[s]!) : s.startsWith('col') ? L('טור שלם', 'a whole column') : ltr(RBETS[s]!.nums.join('-')));
/** A roulette bet in words, for whoever doesn't know what the places on the table are called. */
const bet = (s: string) => { const n = RBETS[s]!.nums, l = ltr(n.join('-')); return OUT[s] ? L(...OUT[s]!) : s.startsWith('col') ? L(`הטור של ${ltr(n[0]!)}`, `the column of ${n[0]}`) : n.length === 1 ? L(`המספר ${l}`, `number ${l}`) : n.length === 2 ? L(`שני מספרים ${l}`, `two numbers ${l}`) : n.length === 3 ? L(`שלושה מספרים ${l}`, `three numbers ${l}`) : n.length === 4 ? L(`ארבעה מספרים ${l}`, `four numbers ${l}`) : L(`שישה מספרים ${ltr(n[0] + '-' + n.at(-1))}`, `six numbers ${ltr(n[0] + '-' + n.at(-1))}`); };
/** Who won in this spin of the roulette, on which bets, and what each of them paid. HTML; '' when nobody had a bet. */
export function whoWon(m: TableMsg, me: number, name: (p: number) => string, color: (p: number) => string, money: (n: number) => string): string {
  const r = m.s.result as number, by = new Map<number, [string, number][]>(); for (const [p, s, a] of m.s.bets as [number, string, number][]) by.set(p, [...(by.get(p) ?? []), [s, a]]); if (!by.size) return '';
  const o = [...by].map(([p, bets]): [number, string] => {
    const hit = bets.filter(([s]) => RBETS[s]!.nums.includes(r)).sort((a, b) => b[1] * RBETS[b[0]]!.pay - a[1] * RBETS[a[0]]!.pay), miss = bets.filter(([s]) => !RBETS[s]!.nums.includes(r)).reduce((a, b) => a + b[1], 0); if (!hit.length) return [0, ''];
    const net = hit.reduce((a, [s, v]) => a + v * RBETS[s]!.pay, 0) - miss;
    const line = p === me ? [] : [...hit.map(([s, v]) => `<span>${bet(s)}: ${ltr(money(v) + ' × ' + RBETS[s]!.pay)} <em dir="ltr">+${money(v * RBETS[s]!.pay)}</em></span>`), ...(miss ? [`<span class="off">${L('לא זכו', 'did not win')}: <em dir="ltr">-${money(miss)}</em></span>`] : [])]; // the others in short, the player's own win in full
    return [p === me ? 1e12 : net, `<div class="w1"><i style="--t:${color(p)}"></i><b>${p === me ? tr('אני') : name(p)}</b><em class="${net < 0 ? 'minus' : ''}" dir="ltr">${net < 0 ? '-' : '+'}${money(Math.abs(net))}</em></div>${line.length ? `<div class="w3">${line.join('')}</div>` : hit.map(([s, v]) => `<div class="w2"><span>${bet(s)}</span><span>${ltr(money(v) + ' × ' + RBETS[s]!.pay)}</span><em dir="ltr">+${money(v * RBETS[s]!.pay)}</em></div>`).join('') + (miss ? `<div class="w2 off"><span>${L('הימורים שלא זכו', 'bets that did not win')}</span><span></span><em dir="ltr">-${money(miss)}</em></div>` : '')}`];
  }).filter((x) => x[1]).sort((a, b) => b[0] - a[0]).map((x) => x[1]).join('');
  return `<div class="won">${o || `<p>${L(`אף הימור לא היה על ${ltr(r)} הפעם`, `Nobody had a bet on ${r} this time`)}</p>`}</div>`;
}
const row = (name: string, amt: string, odds: string, won: boolean, back: string) => `<div class="wr ${won ? 'win' : 'lose'}"><b>${name}</b><span>${L('הימור', 'bet')} ${amt}</span><span>${odds}</span><em>${won ? '+' + back : L('הפסיד', 'lost')}</em></div>`;
/** "K 10 + 6 + 8 = 24" */
const sum = (cards: number[]) => { const t = total(cards).total; let aces = cards.filter((c) => rankOf(c) === 0).length, over = cards.reduce((a, c) => a + pointsOf(c), 0); while (over > 21 && aces > 0 && over > t) { over -= 10; aces--; } let elevens = aces; return ltr(cards.map((c) => (rankOf(c) === 0 ? (elevens-- > 0 ? 11 : 1) : pointsOf(c))).join(' + ') + ' = ' + t); };
/** How many of the 13 ranks would take this hand over 21. */
const risky = (cards: number[]) => Array.from({ length: 13 }, (_, r) => r).filter((r) => total([...cards, r]).total > 21).length;
/** The best five of up to seven cards. */
const best = (c: number[]) => { let b = c.slice(0, 5), v = -1; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length || (c.length === 5 && j === i + 1); j++) { const f = c.length === 7 ? c.filter((_, k) => k !== i && k !== j) : c.length === 6 ? c.filter((_, k) => k !== i) : c, s = score(f); if (s > v) { v = s; b = f; } } return b; };

/** Why the player lost this round: what came up, how it was counted, what the chances were. HTML; `name` gives names that are safe to show. */
export function whyLost(m: TableMsg, game: string, me: number, seat: number, name: (p: number) => string, money: (n: number) => string): string {
  const S = m.s, o: string[] = [];
  if (game === 'blackjack') {
    const mine = S.spots.filter((s: any) => s?.p === me).flatMap((s: any) => s.hands) as any[], D = S.dealer as number[], dbj = isBlackjack(D), d = total(D).total;
    if (mine.length) o.push(`<div class="hands">${group(`${tr('הדילר')} <b>${d}</b>`, D, d > 21 ? 'out' : '')}</div>`);
    mine.forEach((h, i) => {
      const c = h.cards as number[], bad = h.res === 'bust' || h.res === 'lose', n = mine.length > 1 ? L(`יד ${i + 1}`, `Hand ${i + 1}`) : tr('שלך');
      o.push(`<div class="wh"><div class="hands">${group(`${n} <b>${h.total}</b>`, c, bad ? 'lose' : h.res === 'push' ? 'push' : 'win', `${bad ? '-' : h.res === 'push' ? '' : '+'}${money(h.res === 'blackjack' ? Math.floor(h.bet * 1.5) : h.bet)}`)}</div><div>`);
      if (h.res === 'bust') {
        const before = c.slice(0, -1), t = total(before).total, r = risky(before);
        o.push(P(`הסכום היה ${sum(c)}, כלומר ${h.total - 21} מעל 21. מי שעובר את 21 מפסיד מיד, גם אם הדילר עובר אחריו.`, `The total was ${sum(c)}, ${h.total - 21} over 21. Going over 21 loses at once, even if the dealer goes over later.`),
          P(`לפני הקלף האחרון היה לך ${t}. הסיכוי לעבור את 21 בקלף אחד נוסף היה ${ltr(pct(r / 13))}.`, `Before the last card you had ${t}. The chance of going over with one more card was ${pct(r / 13)}.`, 'dim'));
      } else if (h.res === 'lose' && dbj) o.push(P("לדילר היה בלאק ג'ק: אס וקלף ששווה 10 בשני הקלפים הראשונים. הוא מנצח כל יד אחרת, גם 21 שנאסף משלושה קלפים.", 'The dealer had blackjack: an ace and a card worth 10 as the first two cards. It beats every other hand, even a 21 made of three cards.'), P('לא היה אפשר למנוע את זה. זה קורה בערך פעם ב-21 ידיים.', 'Nothing could have prevented it. It happens about once in 21 hands.', 'dim'));
      else if (h.res === 'lose') {
        o.push(P(`היה לך ${sum(c)}, ולדילר ${sum(D)}. שניכם מתחת ל-21 או בדיוק עליו, ומנצח מי שקרוב יותר. חסרו לך ${d - h.total + 1} כדי לנצח.`, `You had ${sum(c)} and the dealer had ${sum(D)}. Neither went over 21, so the closer one wins. You were ${d - h.total + 1} short of winning.`));
        o.push(h.dbl ? P('הכפלת, ולכן קיבלת קלף אחד בלבד וההימור היה כפול.', 'You doubled, so you got just one card and the bet was twice as big.', 'dim') : h.total < 17 ? P(`עצרת על ${h.total}. הדילר חייב לקחת קלפים עד 17 לפחות, ולכן עצירה מתחת ל-17 מנצחת רק כשהדילר עובר את 21.`, `You stood on ${h.total}. The dealer has to draw up to at least 17, so standing below 17 wins only when the dealer goes over 21.`, 'dim') : P(`עוד קלף היה מעביר אותך את 21 בסיכוי של ${ltr(pct(risky(c) / 13))}, אז העצירה הייתה סבירה.`, `One more card would have taken you over 21 with a chance of ${pct(risky(c) / 13)}, so standing was reasonable.`, 'dim'));
      } else o.push(P(h.res === 'push' ? 'אותו סכום כמו לדילר, וההימור חזר.' : d > 21 ? 'הדילר עבר את 21, והיד ניצחה.' : 'היד הזאת ניצחה.', h.res === 'push' ? 'The same total as the dealer, so the bet came back.' : d > 21 ? 'The dealer went over 21, and this hand won.' : 'This hand won.'));
      o.push('</div></div>');
    });
    for (const s of S.spots) if (s && s.p !== me) for (const h of s.hands) for (const [p, a] of h.backs) if (p === me && (h.res === 'lose' || h.res === 'bust')) o.push(P(`שמת ${money(a)} על היד של ${name(s.p)}. ${h.res === 'bust' ? 'היד עברה את 21' : `היד הפסידה לדילר, שהיה לו ${d}`}, וההימור שלך הלך יחד איתה. את הקלפים שם רואה רק מי שמשחק ביד.`, `You put ${money(a)} on ${name(s.p)}'s hand. It ${h.res === 'bust' ? 'went over 21' : `lost to the dealer's ${d}`}, and your bet went with it. Only the one who plays that hand sees its cards.`));
  } else if (game === 'roulette') {
    const r = S.result as number, my = S.bets.filter((b: any) => b[0] === me) as [number, string, number][], c = colorOf(r), dozen = Math.ceil(r / 12);
    o.push(`<div class="wc">${cameUp(game, r)}</div>`, r === 0 ? P('הכדור נעצר על 0. אפס הוא ירוק, ולא נחשב אדום, שחור, זוגי או אי זוגי. כל ההימורים האלה מפסידים.', 'The ball stopped on 0. Zero is green and doesn\'t count as red, black, even or odd. All of those bets lose.') : P(`הכדור נעצר על ${r}: ${L(...OUT[c]!)}, ${r % 2 ? 'אי זוגי' : 'זוגי'}, בין ${r < 19 ? '1 ל-18' : '19 ל-36'}, ובשורה של ${L(...OUT['doz' + dozen]!)}.`, `The ball stopped on ${r}: ${c}, ${r % 2 ? 'odd' : 'even'}, in ${r < 19 ? '1 to 18' : '19 to 36'} and in ${OUT['doz' + dozen]![1]}.`));
    let lose = 1; const cover = new Set(my.flatMap((b) => RBETS[b[1]]!.nums)); lose = 1 - cover.size / 37;
    for (const [, s, a] of my) { const b = RBETS[s]!, w = b.nums.includes(r); o.push(row(spot(s), money(a), `${ltr(b.nums.length + '/37')} · ${ltr(pct(b.nums.length / 37))}`, w, money(a * b.pay))); }
    o.push(P(`כיסית ${cover.size} מתוך 37 מספרים, ולכן ב-${ltr(pct(lose))} מהסיבובים אף הימור כזה לא זוכה.${my.some((b) => RBETS[b[1]]!.nums.includes(r)) ? ' הפעם אחד ההימורים זכה, אבל הוא שילם פחות ממה ששמת בסך הכול.' : ''}`, `You covered ${cover.size} of 37 numbers, so in ${pct(lose)} of the spins no such bet wins.${my.some((b) => RBETS[b[1]]!.nums.includes(r)) ? ' This time one of the bets won, but it paid less than you put down in all.' : ''}`, 'dim'));
  } else if (game === 'wheel') {
    const r = SLICES[S.result]!, my = S.bets.filter((b: any) => b[0] === me) as [number, Sym, number][], n = (s: Sym) => SLICES.filter((x) => x === s).length;
    o.push(`<div class="wc">${cameUp(game, r)}</div>`, P(`המחט עצרה על ${SYM[r][0]}. רק מי ששם על הסמל הזה זוכה.`, `The pointer stopped on ${SYM[r][1]}. Only bets on that symbol win.`));
    for (const [, s, a] of my) o.push(row(L(...SYM[s]), money(a), `${ltr(n(s) + '/54')} · ${ltr(pct(n(s) / 54))}`, s === r, money(a * PAYS[s])));
    const c = my.reduce((a, b) => a + n(b[1]), 0); o.push(P(`הסמלים שבחרת תופסים ${c} מתוך 54 המקומות בגלגל. סמל שמשלם יותר מופיע פחות פעמים.`, `The symbols you chose take up ${c} of the 54 places on the wheel. A symbol that pays more is there fewer times.`, 'dim'));
  } else if (game === 'crash') {
    const e = Number(S.end), b = S.bets.find((x: any) => x[0] === me), a = b?.[1] ?? 0, near = Math.floor((e - 0.01) * 100) / 100;
    o.push(`<div class="wc"><span class="mult" dir="ltr">${e.toFixed(2)}x</span></div>`, P(`הטיל התרסק ב-${ltr(e.toFixed(2) + 'x')} כשההימור של ${money(a)} עוד היה בפנים. מי שלא יוצא לפני ההתרסקות מפסיד את כל ההימור.`, `The rocket crashed at ${e.toFixed(2)}x with your ${money(a)} still in. Whoever doesn't get out before the crash loses the whole bet.`),
      e < 1.02 ? P('הפעם הוא התרסק כמעט מיד, ולא היה זמן לצאת.', 'This time it crashed almost at once, and there was no time to get out.') : P(`יציאה עד ${ltr(near.toFixed(2) + 'x')} הייתה מחזירה לך עד ${money(Math.floor(a * near))}.`, `Getting out by ${near.toFixed(2)}x would have brought back up to ${money(Math.floor(a * near))}.`),
      P(`הנקודה נקבעת מראש ואי אפשר לנחש אותה. הסיכוי להגיע ל-${ltr('2x')} הוא בערך חצי. אפשר לקבוע מראש יציאה אוטומטית, ובהימור כזה אפשר להגיע עד ${ltr(capOf(a) + 'x')}.`, `The point is set beforehand and can't be guessed. The chance of reaching 2x is about a half. You can set an automatic way out, and a bet of this size can go up to ${capOf(a)}x.`, 'dim'));
  } else if (game === 'poker') {
    const my = S.seats.find((q: any) => q?.p === me), win = S.seats.filter((q: any) => q && q.p !== me && q.won > 0) as any[], w = win[0], who = win.map((q) => (q.p === 0 ? tr('הדילר') : name(q.p))).join(', ');
    if (!my || my.fold) o.push(P(`ויתרת על היד. מי שמוותר מאבד את מה שכבר שם בקופה, גם אם היד שלו הייתה מנצחת בסוף.`, 'You folded. Whoever folds loses what they already put in the pot, even if their hand would have won in the end.'), P(`מי שלקח את הקופה: ${who}.`, `The pot went to: ${who}.`));
    else if (w?.rank !== undefined && my.cards && w.cards?.length) {
      const A = best([...my.cards, ...S.board]), B = best([...w.cards, ...S.board]), a = category(score(A)), b = category(score(B)), nm = (k: number) => tr(HAND_NAMES[k]!);
      o.push(`<div class="hands">${group(`${tr('שלך')}: <b>${nm(a)}</b>`, A, 'lose')}${group(`${who}: <b>${nm(b)}</b>`, B, 'win')}</div>`, P('אלה חמשת הקלפים הטובים ביותר של כל אחד, מתוך השניים שביד והחמישה שעל השולחן.', 'These are each player\'s best five cards, out of the two in hand and the five on the table.', 'dim'));
      o.push(a === b ? P(`לשניכם היה ${nm(a)}. כשהיד זהה משווים את הקלפים עצמם מהגבוה לנמוך, ושם הקלפים היו גבוהים יותר.`, `You both had ${nm(a)}. With the same kind of hand the cards themselves are compared from the highest down, and those were higher.`) : P(`${nm(b)} חזק יותר מ${nm(a)}.`, `${nm(b)} is stronger than ${nm(a)}.`));
      o.push(`<div class="rank">${HAND_NAMES.map((h, i) => `<span class="${i === a ? 'me' : ''} ${i === b ? 'it' : ''}">${tr(h)}</span>`).reverse().join('')}</div>`);
    } else o.push(P(`הקופה הלכה אל: ${who}.`, `The pot went to: ${who}.`));
  } else {
    const x = S.m[seat], s = (x?.stops ?? []).map((i: number) => STRIP[i]!) as SlotSym[], two = s.find((q, i) => s.indexOf(q) !== i);
    o.push(`<div class="wc"><b class="reels">${s.map((q) => `<i>${{ cherry: '🍒', lemon: '🍋', bell: '🔔', bar: 'BAR', seven: '7', logo: '81' }[q]}</i>`).join('')}</b></div>`, P('זוכים רק כששלושת הסמלים בשורה האמצעית זהים. הפעם הם לא היו זהים.', 'You win only when the three symbols on the middle line are the same. This time they were not.'));
    if (two && two !== 'cherry') o.push(P(`היו שניים מתוך שלושה: ${SLOT[two][0]}. שלישי כזה היה משלם פי ${SLOT_PAYS[two]}.`, `There were two out of three: ${SLOT[two][1]}. A third one would have paid ${SLOT_PAYS[two]} times the bet.`)); o.push(P('שני דובדבנים מחזירים את ההימור.', 'Two cherries give the bet back.', 'dim'));
  }
  return o.join('');
}

