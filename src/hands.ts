import { RANKS, SUITS, rankOf, suitOf } from '../shared/cards.ts';
import { HAND_NAMES, category, score } from '../shared/poker.ts';
import { SYM_COLOR, type Sym } from '../shared/wheel.ts';
import { colorOf } from '../shared/roulette.ts';
import { t as tr } from './i18n.ts';

/** The cards on the table, large and flat over the panel, for when the table itself is seen from further off. */
export const card = (c: number | undefined) => (c === undefined ? '<i class="pc none"></i>' : c < 0 ? '<i class="pc back">81</i>' : `<i class="pc ${suitOf(c) === 1 || suitOf(c) === 2 ? 'red' : ''}"><b>${RANKS[rankOf(c)]}</b><s>${SUITS[suitOf(c)]}</s></i>`);
export const group = (head: string, cards: (number | undefined)[], cls = '', foot = '') => `<div class="hg ${cls}"><span class="ht">${head}</span><span class="cs" dir="ltr">${cards.map(card).join('')}</span>${foot ? `<span class="hf">${foot}</span>` : ''}</div>`;
const RES: Record<string, [string, string]> = { win: ['win', 'ניצחון'], blackjack: ['win', "בלאק ג'ק!"], push: ['push', 'תיקו'], lose: ['lose', 'הפסד'], bust: ['lose', 'נשרף'] };

export function blackjackHands(S: any, me: number): string {
  if (!S.dealer.length || S.phase === 'deal' || S.phase === 'bet') return ''; const show = S.phase === 'show', out: string[] = [], mine: string[] = [];
  S.spots.forEach((s: any, seat: number) => { if (s?.p === me) s.hands.forEach((h: any, i: number) => { const r = show && h.res ? RES[h.res as string]! : null, on = S.turn?.seat === seat && S.turn.hand === i; mine.push(group(`<b>${h.total}</b>`, h.cards, r?.[0] ?? (on ? 'on' : ''), r ? tr(r[1]) : '')); }); });
  out.push(group(`${tr('הדילר')} <b>${S.dealerTotal}</b>`, S.dealer, 'dealer'), ...mine); const n = S.dealer.length + S.spots.filter((s: any) => s?.p === me).reduce((a: number, s: any) => a + s.hands.reduce((b: number, h: any) => b + h.n, 0), 0);
  return `<div class="hands ${n > 6 || mine.length > 1 ? 'many' : ''}">${out.join('')}</div>`;
}
export function pokerHands(S: any, me: number, name: (p: number) => string): string {
  const my = S.seats.find((q: any) => q?.p === me), show = S.phase === 'show'; if (!S.board.length && !my?.cards?.length) return ''; if (S.phase === 'wait') return '';
  const rank = (q: any) => { const a = [...q.cards, ...S.board]; return a.length >= 5 ? tr(HAND_NAMES[category(score(a))]!) : ''; }, out = S.board.length ? [group(tr('על השולחן'), Array.from({ length: 5 }, (_, i) => S.board[i]), 'board')] : [];
  if (my?.cards?.length) out.push(group(`${tr('שלך')}${my.fold ? '' : ` <b>${rank(my)}</b>`}`, my.cards, my.fold ? 'out' : show ? (my.won ? 'win' : 'lose') : S.turn >= 0 && S.seats[S.turn] === my ? 'on' : ''));
  if (show) for (const q of S.seats) if (q && q.p !== me && q.cards?.length === 2) out.push(group(`${q.p === 0 ? tr('הדילר') : name(q.p)} <b>${rank(q)}</b>`, q.cards, q.won ? 'win' : ''));
  return `<div class="hands ${out.length > 2 ? 'many' : ''}">${out.join('')}</div>`;
}
/** The number or the symbol that came up. */
export const cameUp = (g: string, r: number | string) => (g === 'roulette' ? `<i class="ball ${colorOf(r as number)}">${r}</i>` : `<i class="ball" style="background:${SYM_COLOR[r as Sym]};color:${r === 'crown' ? '#3a2a10' : '#fff'}">${r === 'star' ? '★' : r === 'crown' ? '♛' : r}</i>`);
