import { t } from './i18n.ts';
export const ui = document.getElementById('ui')!;
export const el = <T extends HTMLElement = HTMLElement>(html: string) => { const x = document.createElement('template'); x.innerHTML = html.trim(); return x.content.firstElementChild as T; };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const I = {
  eye: icon('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), zoom: icon('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M21 21l-5.6-5.6M10.5 7.8v5.4M7.8 10.5h5.4"/>'),
  fly: icon('<path d="M3 11s3.4-5 9-5 9 5 9 5-3.4 5-9 5-9-5-9-5z"/><circle cx="12" cy="11" r="2.4"/><path d="M7 20c3 1.6 7 1.6 10 0"/>'), menu: icon('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  up: icon('<path d="M12 19V5M6 11l6-6 6 6"/>'), down: icon('<path d="M12 5v14M6 13l6 6 6-6"/>'), x: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  gear: icon('<path d="M10.3 5.0L10.6 2.5L13.4 2.5L13.7 5.0L15.7 5.8L17.7 4.3L19.7 6.3L18.2 8.3L19.0 10.3L21.5 10.6L21.5 13.4L19.0 13.7L18.2 15.7L19.7 17.7L17.7 19.7L15.7 18.2L13.7 19.0L13.4 21.5L10.6 21.5L10.3 19.0L8.3 18.2L6.3 19.7L4.3 17.7L5.8 15.7L5.0 13.7L2.5 13.4L2.5 10.6L5.0 10.3L5.8 8.3L4.3 6.3L6.3 4.3L8.3 5.8z"/><circle cx="12" cy="12" r="3.1"/>'),
  people: icon('<circle cx="9" cy="8" r="3.4"/><path d="M2.8 19.5c.5-3.6 3-5.6 6.2-5.6s5.7 2 6.2 5.600M15.5 5a3.2 3.2 0 010 6.200M17.5 14.300c2.2.7 3.4 2.5 3.7 5.2"/>'),
  smile: icon('<circle cx="12" cy="12" r="9"/><path d="M8 14c1.8 3 6.2 3 8 0M9 9.300v.4M15 9.300v.4"/>'), ash: icon('<path d="M3 15h18l-2.200 4.500H5.200zM8 15l8-6M18.500 6.500c1.500-1 .2-2.200 1.200-3.500"/>'), puff: icon('<path d="M3 15h12v3.500H3zM18 15v3.500M21 15v3.500M18 12c0-3-4-2-4-5M21 12c0-4.500-3.500-3.500-3.500-7"/>'),
  behind: icon('<circle cx="12" cy="7" r="3.200"/><path d="M6 17.500c0-3.600 2.500-5.500 6-5.500s6 1.900 6 5.500"/><path d="M4 20.500c4.500 1.600 11.500 1.600 16 0M20 20.500l-2.600-.8M20 20.500l-.8 2.400"/>'), exit: icon('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'), beer: icon('<path d="M5 8h11v12H5zM16 11h3.500v6H16M5 8c-1.500-3 1.500-4.500 3-3 1.500-2.500 5-2 5 .5 2-.8 4 .8 3 2.500M8.500 12v4M12.500 12v4"/>'),
  turnL: icon('<path d="M20 12a8 4 0 10-9 3.970M8 13l3.500 3-3.500 3"/>'), turnR: icon('<path d="M4 12a8 4 0 119 3.970M16 13l-3.500 3 3.500 3"/>'),
  undo: icon('<path d="M8 5L4 9l4 4M4 9h10a5.500 5.500 0 010 11h-3"/>'), line: icon('<path d="M3 17h18M6 13.500l9-7.500M15 6l3.5-1.500L17.5 8"/>'), mic: icon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.500a6.5 6.5 0 0013 0M12 18v3"/>'), micOff: icon('<path d="M9 9v2a3 3 0 005 2.200M15 10V6a3 3 0 00-5.7-1.300M5.5 11.500a6.5 6.5 0 0010.5 5M18.5 11.500a6 6 0 01-.4 2.200M12 18v3M4 4l16 16"/>'),
  call: icon('<path d="M5 4h4l1.7 4.5-2.2 1.600a11 11 0 005.4 5.400l1.6-2.200L20 15v4a1.5 1.5 0 01-1.6 1.500A15.5 15.5 0 013.5 5.6 1.5 1.5 0 015 4z"/>'), send: icon('<path d="M4 12l16-8-5 16-3.5-6.500z"/>'), back: icon('<path d="M9 5l7 7-7 7"/>'), more: icon('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>'),
};
export const toast = el('<div id="toast" class="glass" role="status"></div>');
let toastT = 0;
export function say(text: string, cls = '', ms = 2200) { toast.textContent = text; toast.className = 'glass on ' + cls; clearTimeout(toastT); toastT = window.setTimeout(() => toast.classList.remove('on'), ms); }

let shut = () => {};
export const closeSheet = () => shut();
/** A panel that comes up from the bottom. `title` is already safe HTML. */
export function sheet(title: string, body: string, onClick: (d: DOMStringMap, b: HTMLElement) => void, onClose = () => {}, o: { dim?: boolean; cls?: string; head?: string; back?: () => void; keep?: boolean } = {}) {
  shut(); const s = el(`<div id="sheet" class="glass ${o.cls ?? ''}" role="dialog" aria-label="${title}"><div class="head">${o.back ? `<button class="icon turn" data-back aria-label="${t('חזרה')}">${I.back}</button>` : ''}<h2>${title}</h2>${o.head ?? ''}<button class="icon" data-x aria-label="${t('סגירה')}">${I.x}</button></div><div class="body">${body}</div></div>`), sh = el('<div id="shade"></div>'); if (o.dim === false) sh.style.background = 'none';
  const mine = () => { s.remove(); sh.remove(); shut = () => {}; onClose(); }; shut = mine; if (!o.keep) sh.addEventListener('click', () => mine());
  s.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button,[data-row]'); if (!b) return; if ('x' in b.dataset) return mine(); if ('back' in b.dataset) return o.back!(); onClick(b.dataset, b); }); ui.append(sh, s); return s;
}
// The keyboard of an iPhone covers the page instead of making it smaller.
visualViewport?.addEventListener('resize', () => { const v = visualViewport!; document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - v.height - v.offsetTop) + 'px'); });
