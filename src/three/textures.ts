import * as THREE from 'three';
import { RANKS, SUITS, rankOf, suitOf } from '../../shared/cards.ts';
import { t } from '../i18n.ts';
import { SLOT_PAYS, STRIP, type SlotSym } from '../../shared/slots.ts';
import { BJ, PK, RL, bjPoint, pkPoint, type Game } from '../../shared/layout.ts';
import { WHEEL_ORDER, colorOf } from '../../shared/roulette.ts';
import { PAYS, SLICES, SYMBOLS, SYM_COLOR, type Sym } from '../../shared/wheel.ts';

export const FONT = '"Rubik Variable", Rubik, Arial, sans-serif';
export const GOLD = '#d8b25c';
export const GAME_COLOR: Record<Game, string> = { blackjack: '#2ee08a', poker: '#ffa03c', roulette: '#ff4d5e', wheel: '#c77dff', crash: '#3cc8ff', slots: '#ff5fc8' };
export const GAME_NAME: Record<Game, string> = { blackjack: t("בלאק ג'ק"), poker: t('פוקר'), roulette: t('רולטה'), wheel: t('גלגל המזל'), crash: '81x on crash', slots: t('מכונת מזל') };

let anis = 4, half = false;
export function textureQuality(maxAniso: number, low: boolean) { anis = low ? Math.min(4, maxAniso) : Math.min(8, maxAniso); half = low; }
/** Every picture that is drawn here is kept in the phone's own memory. Left to the graphics chip, it is wiped when the phone takes that memory back (another app, a call, low memory), and every board in the casino would come back black. */
export const pen = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;
let first: HTMLCanvasElement | null = null;
/** False when the drawn pictures were wiped after all. */
export const kept = () => !first || pen(first).getImageData(first.width >> 1, first.height >> 1, 1, 1).data[3]! > 0;
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
export function canvas(w: number, h: number, draw: Draw, scale = 1) {
  const k = (half && w >= 1024 ? 0.5 : 1) * scale;
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = pen(c);
  x.scale(k, k);
  draw(x, w, h);
  return c;
}
export function tex(w: number, h: number, draw: Draw, o: { repeat?: boolean; srgb?: boolean } = {}) {
  const c = canvas(w, h, draw), t = new THREE.CanvasTexture(c); if (o.repeat) first ??= c; /* a carpet: painted all over */
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anis;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function noise(c: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, seed = 3) {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) { c.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a * r()})` : `rgba(255,255,255,${a * 0.7 * r()})`; c.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
}
function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, weight = 700, rot = 0) {
  c.save(); c.translate(x, y); c.rotate(rot); c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 0); c.restore();
}

// ---- the building
export const carpet = (bg: string, a: string, b: string) => tex(512, 512, (c, w, h) => {
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const flower = (x: number, y: number, r: number, col: string, n: number, inner: string) => {
    c.save(); c.translate(x, y);
    for (let i = 0; i < n; i++) { c.rotate((Math.PI * 2) / n); c.beginPath(); c.ellipse(0, -r * 0.58, r * 0.2, r * 0.42, 0, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = inner; c.stroke(); }
    c.beginPath(); c.arc(0, 0, r * 0.2, 0, 7); c.fillStyle = inner; c.fill(); c.restore();
  };
  c.lineWidth = 9; c.strokeStyle = b;
  for (const [x, y] of [[0, 0], [512, 0], [0, 512], [512, 512], [256, 256]] as const) {
    c.beginPath(); c.arc(x, y, 158, 0, 7); c.stroke(); c.save(); c.lineWidth = 3; c.beginPath(); c.arc(x, y, 140, 0, 7); c.stroke(); c.restore();
    flower(x, y, 112, a, 10, b);
  }
  for (const [x, y] of [[256, 0], [256, 512], [0, 256], [512, 256]] as const) flower(x, y, 58, b, 6, a);
  noise(c, w, h, 26000, 0.16);
}, { repeat: true });
export const plazaFloor = () => tex(2048, 2048, (c, w) => {
  const m = w / 2; c.fillStyle = '#1b1518'; c.fillRect(0, 0, w, w); c.translate(m, m);
  const ring = (r: number, col: string) => { c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = col; c.fill(); };
  // checkered marble outside, a star inside
  c.save(); c.beginPath(); c.rect(-m, -m, w, w); c.clip();
  for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { c.fillStyle = (i + j) & 1 ? '#e6ddcf' : '#2a2022'; c.fillRect(i * 128, j * 128, 128, 128); }
  c.restore();
  ring(860, GOLD); ring(842, '#3d0f1c'); ring(700, GOLD); ring(686, '#ece4d6');
  for (let i = 0; i < 16; i++) { c.save(); c.rotate((i * Math.PI) / 8); const L = i % 2 ? 560 : 676, W = i % 2 ? 80 : 110; for (const s of [1, -1]) { c.beginPath(); c.moveTo(0, -L); c.lineTo(s * W, -240); c.lineTo(0, 0); c.fillStyle = i % 2 ? (s > 0 ? '#b08a3e' : '#dcbc72') : s > 0 ? '#54101f' : '#7d1b30'; c.fill(); } c.restore(); }
  for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; text(c, '♠♥♦♣'[i % 4]!, Math.sin(a) * 772, -Math.cos(a) * 772, 88, '#d8b25c', 400, a); }
  ring(330, GOLD); ring(318, '#1b1518');
  const r = rnd(9); c.globalAlpha = 0.05; for (let i = 0; i < 260; i++) { c.beginPath(); let x = (r() - 0.5) * w, y = (r() - 0.5) * w; c.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 160; y += (r() - 0.5) * 160; c.lineTo(x, y); } c.strokeStyle = r() < 0.5 ? '#fff' : '#000'; c.lineWidth = 1 + r() * 3; c.stroke(); } c.globalAlpha = 1;
});
/** Two by two marble tiles, for the ends of the plaza. */
export const checker = () => tex(256, 256, (c) => { for (const i of [0, 1]) for (const j of [0, 1]) { c.fillStyle = (i + j) & 1 ? '#2a2022' : '#e6ddcf'; c.fillRect(i * 128, j * 128, 128, 128); } }, { repeat: true });
export const wall = (hue: string) => tex(512, 768, (c, w, h) => {
  c.fillStyle = hue; c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.2; for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) text(c, '⚜', x * 96 + (y & 1 ? 48 : 0), y * 58 + 20, 52, '#e8c878', 400); c.globalAlpha = 1;
  const g = c.createLinearGradient(0, 0, 0, h * 0.7); g.addColorStop(0, 'rgba(0,0,0,.72)'); g.addColorStop(0.45, 'rgba(0,0,0,.05)'); g.addColorStop(1, 'rgba(0,0,0,.35)'); c.fillStyle = g; c.fillRect(0, 0, w, h * 0.7);
  // wood below
  const y0 = h * 0.68; const wd = c.createLinearGradient(0, y0, 0, h); wd.addColorStop(0, '#4a2817'); wd.addColorStop(1, '#22110a'); c.fillStyle = wd; c.fillRect(0, y0, w, h - y0);
  c.fillStyle = GOLD; c.fillRect(0, y0 - 9, w, 7); c.fillRect(0, h - 20, w, 4); c.fillRect(0, 6, w, 10);
  for (const x of [22, 278]) { c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 8; c.strokeRect(x, y0 + 26, 212, h - y0 - 66); c.strokeStyle = 'rgba(216,178,92,.75)'; c.lineWidth = 2.5; c.strokeRect(x + 7, y0 + 33, 198, h - y0 - 80); }
  // a pilaster at the tile's edge
  for (const x of [0, w - 26]) { const p = c.createLinearGradient(x, 0, x + 26, 0); p.addColorStop(0, '#6d5325'); p.addColorStop(0.5, '#e3c47c'); p.addColorStop(1, '#6d5325'); c.fillStyle = p; c.fillRect(x, 0, 26, h); }
  noise(c, w, h, 9000, 0.1);
}, { repeat: true });
export const ceiling = () => tex(512, 512, (c, w, h) => {
  c.fillStyle = '#17100f'; c.fillRect(0, 0, w, h); c.fillStyle = '#2a1b18'; c.fillRect(26, 26, w - 52, h - 52);
  c.strokeStyle = '#8d6f35'; c.lineWidth = 8; c.strokeRect(26, 26, w - 52, h - 52); c.lineWidth = 3; c.strokeRect(58, 58, w - 116, h - 116);
  c.fillStyle = '#1d1213'; c.fillRect(74, 74, w - 148, h - 148); text(c, '❋', w / 2, h / 2 + 10, 230, '#6e5529', 400);
}, { repeat: true });
export const glow = () => tex(256, 256, (c, w) => { const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.42)'); g.addColorStop(0.65, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); });
/** Light on the felt around a stack of chips: strongest right beside it, with a hole for the chips themselves. The picture is 4.6 radii of a chip wide. */
export const halo = () => tex(256, 256, (c, w) => { const m = w / 2, g = c.createRadialGradient(m, m, 0, m, m, m), e = 1 / 2.3; g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(e * 1.02, 'rgba(255,255,255,.95)'); g.addColorStop(e * 1.32, 'rgba(255,255,255,.85)'); g.addColorStop(e * 1.4, 'rgba(255,255,255,.42)'); g.addColorStop(e * 1.8, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w); });
export function neon(s: string, color: string, w = 1024, h = 256, size = 150) {
  return tex(w, h, (c) => {
    c.font = `700 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const [b, a] of [[70, 0.55], [34, 0.8], [14, 1]] as const) { c.shadowColor = color; c.shadowBlur = b; c.globalAlpha = a; c.strokeStyle = color; c.lineWidth = 9; c.strokeText(s, w / 2, h / 2 + 6); }
    c.shadowBlur = 0; c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 3.5; c.strokeText(s, w / 2, h / 2 + 6);
  });
}
export const wood = (a = '#4b2716', b = '#2a140b') => tex(512, 128, (c, w, h) => {
  c.fillStyle = a; c.fillRect(0, 0, w, h); const r = rnd(5);
  for (let i = 0; i < 90; i++) { c.beginPath(); const y = r() * h; c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 16, w * 0.7, y + (r() - 0.5) * 16, w, y); c.strokeStyle = r() < 0.6 ? b : '#6b3a20'; c.globalAlpha = 0.35 * r(); c.lineWidth = 1 + r() * 3; c.stroke(); } c.globalAlpha = 1;
}, { repeat: true });

// ---- cards: 52 faces and the back on one sheet
const COLS = 10, CW = 204, CH = 286;
export const CARD_W = 0.094, CARD_H = (CARD_W * CH) / CW;
export const cardSheet = () => {
  const t = new THREE.CanvasTexture(canvas(2040, 1716, (c) => {
    const pips: Record<number, [number, number][]> = {
      2: [[0, -1], [0, 1]], 3: [[0, -1], [0, 0], [0, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
      6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]], 7: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]], 8: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
      9: [[-1, -1], [1, -1], [-1, -0.34], [1, -0.34], [0, 0], [-1, 0.34], [1, 0.34], [-1, 1], [1, 1]], 10: [[-1, -1], [1, -1], [0, -0.67], [-1, -0.34], [1, -0.34], [-1, 0.34], [1, 0.34], [0, 0.67], [-1, 1], [1, 1]],
    };
    for (let i = 0; i < 53; i++) {
      const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH;
      c.save(); c.translate(x, y); c.beginPath(); c.roundRect(4, 4, CW - 8, CH - 8, 15); c.clip();
      if (i === 52) {
        c.fillStyle = '#f7f3ea'; c.fillRect(0, 0, CW, CH); c.fillStyle = '#7a1026'; c.beginPath(); c.roundRect(15, 15, CW - 30, CH - 30, 9); c.fill(); c.clip();
        c.strokeStyle = 'rgba(224,186,100,.55)'; c.lineWidth = 2; for (let k = -CH; k < CW + CH; k += 26) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + CH, CH); c.moveTo(k, CH); c.lineTo(k + CH, 0); c.stroke(); }
        c.beginPath(); c.arc(CW / 2, CH / 2, 42, 0, 7); c.fillStyle = '#7a1026'; c.fill(); c.lineWidth = 4; c.stroke(); text(c, '81', CW / 2, CH / 2 + 3, 44, '#e6c574', 800);
      } else {
        const r = rankOf(i), s = SUITS[suitOf(i)]! + '\uFE0E', red = suitOf(i) === 1 || suitOf(i) === 2, col = red ? '#c4162e' : '#14151a';
        c.fillStyle = '#fdfbf6'; c.fillRect(0, 0, CW, CH);
        for (const f of [0, 1]) { c.save(); if (f) { c.translate(CW, CH); c.rotate(Math.PI); } text(c, RANKS[r]!, 31, 38, r === 9 ? 42 : 50, col, 700); text(c, s, 31, 79, 40, col, 400); c.restore(); }
        if (r === 0) text(c, s, CW / 2, CH / 2 + 6, 142, col, 400);
        else if (r < 10) for (const [px, py] of pips[r + 1]!) text(c, s, CW / 2 + px * 34, CH / 2 + py * 88 + 3, 43, col, 400, py > 0.01 ? Math.PI : 0);
        else {
          c.save(); c.beginPath(); c.rect(56, 30, CW - 112, CH - 60); c.fillStyle = red ? '#fbe9d8' : '#e9edf6'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#b08a3e'; c.stroke(); c.clip();
          for (const f of [0, 1]) { c.save(); if (f) { c.translate(CW, CH); c.rotate(Math.PI); }
            c.beginPath(); c.moveTo(56, CH / 2); c.lineTo(56, 150); c.lineTo(CW / 2, 112); c.lineTo(CW - 56, 150); c.lineTo(CW - 56, CH / 2); c.fillStyle = red ? '#b3202f' : '#1f3f86'; c.fill();
            c.beginPath(); c.moveTo(CW / 2 - 13, 112); c.lineTo(CW / 2, CH / 2); c.lineTo(CW / 2 + 13, 112); c.fillStyle = '#e5bf62'; c.fill();
            c.beginPath(); c.ellipse(CW / 2, 88, 20, 26, 0, 0, 7); c.fillStyle = '#f1c8a4'; c.fill();
            c.fillStyle = r === 10 ? '#6b3a1c' : r === 11 ? '#d59b3c' : '#4a2b19'; c.beginPath(); c.ellipse(CW / 2, 74, 24, 16, 0, Math.PI, 0); c.fill(); if (r === 11) { c.fillRect(CW / 2 - 25, 72, 9, 44); c.fillRect(CW / 2 + 16, 72, 9, 44); } if (r === 12) { c.beginPath(); c.ellipse(CW / 2, 106, 15, 13, 0, 0, Math.PI); c.fill(); }
            c.fillStyle = '#e5bf62'; if (r > 10) { c.beginPath(); c.moveTo(CW / 2 - 23, 66); for (const [a, b] of [[-23, 42], [-11, 55], [0, 36], [11, 55], [23, 42], [23, 66]]) c.lineTo(CW / 2 + a!, b!); c.fill(); } else { c.beginPath(); c.ellipse(CW / 2, 62, 28, 8, -0.15, 0, 7); c.fill(); }
            c.fillStyle = '#22160f'; c.fillRect(CW / 2 - 9, 85, 4, 4); c.fillRect(CW / 2 + 5, 85, 4, 4); c.restore(); }
          c.restore(); text(c, s, 74, 52, 30, col, 400); text(c, s, CW - 74, CH - 50, 30, col, 400, Math.PI);
        }
        c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.roundRect(5, 5, CW - 10, CH - 10, 14); c.stroke();
      }
      c.restore();
    }
  }));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};
export function cardUv(code: number) {
  const i = code < 0 ? 52 : code, x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH;
  return { u0: (x + 4) / 2040, u1: (x + CW - 4) / 2040, v1: 1 - (y + 4) / 1716, v0: 1 - (y + CH - 4) / 1716 };
}

// ---- table tops. PX pixels to a metre; (x0, z0) is the top left corner of the picture.
export interface Top { t: THREE.CanvasTexture; x0: number; z0: number; w: number; h: number }
function top(x0: number, z0: number, w: number, h: number, px: number, draw: (c: CanvasRenderingContext2D) => void): Top {
  return { x0, z0, w, h, t: tex(Math.round(w * px), Math.round(h * px), (c) => { c.scale(px, px); c.translate(-x0, -z0); draw(c); }) };
}
function felt(c: CanvasRenderingContext2D, x0: number, z0: number, w: number, h: number, a: string, b: string, cx = 0, cz = 0) {
  const g = c.createRadialGradient(cx, cz, 0, cx, cz, Math.max(w, h) * 0.62); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(x0, z0, w, h);
  const r = rnd(11); for (let i = 0; i < 16000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.06)'; c.fillRect(x0 + r() * w, z0 + r() * h, 0.004, 0.002); }
}
function arcText(c: CanvasRenderingContext2D, s: string, cx: number, cz: number, r: number, size: number, color: string) {
  c.save(); c.font = `800 100px ${FONT}`; const k = size / 100, W = [...s].map((ch) => c.measureText(ch).width * k + size * 0.05); let a = -W.reduce((p, q) => p + q, 0) / 2 / r;
  c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
  [...s].forEach((ch, i) => { const m = a + W[i]! / 2 / r; c.save(); c.translate(cx + Math.sin(m) * r, cz + Math.cos(m) * r); c.rotate(-m); c.scale(k, k); c.fillText(ch, 0, 0); c.restore(); a += W[i]! / r; });
  c.restore();
}
function ftext(c: CanvasRenderingContext2D, s: string, x: number, z: number, size: number, color: string, rot = 0, weight = 800) { c.save(); c.translate(x, z); c.rotate(rot); c.scale(size / 100, size / 100); text(c, s, 0, 0, 100, color, weight); c.restore(); }
export const bjTop = () => top(-1.62, -0.86, 3.24, 1.86, 620, (c) => {
  felt(c, -1.62, -0.86, 3.24, 1.86, '#15794a', '#07351f', 0, -0.2);
  c.strokeStyle = 'rgba(240,206,120,.9)'; c.lineWidth = 0.006; for (const r of [0.985, 0.60]) { c.beginPath(); c.arc(0, BJ.cz, r, 0.06, Math.PI - 0.06); c.stroke(); }
  arcText(c, 'BLACKJACK PAYS 3 TO 2', 0, BJ.cz, 0.5, 0.075, '#f3d27e');
  for (let i = 0; i < BJ.seats; i++) {
    const p = bjPoint(i, BJ.betR), q = bjPoint(i, BJ.cardR); c.save(); c.translate(p.x, p.z); c.rotate(-p.a);
    c.beginPath(); c.arc(0, 0, 0.082, 0, 7); c.fillStyle = 'rgba(0,0,0,.2)'; c.fill(); c.lineWidth = 0.008; c.strokeStyle = '#f3d27e'; c.stroke(); c.lineWidth = 0.003; c.beginPath(); c.arc(0, 0, 0.066, 0, 7); c.stroke();
    // places for other people's chips, on both sides
    c.setLineDash([0.012, 0.01]); c.lineWidth = 0.004; c.strokeStyle = 'rgba(255,255,255,.55)'; for (const s of [-1, 1]) { c.beginPath(); c.roundRect(s * 0.165 - 0.06, -0.05, 0.12, 0.1, 0.02); c.stroke(); } c.setLineDash([]); c.restore();
    c.save(); c.translate(q.x, q.z); c.rotate(-q.a); c.lineWidth = 0.004; c.strokeStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.roundRect(-0.085, -0.075, 0.17, 0.15, 0.012); c.stroke(); c.restore();
  }
});
export const rlTop = () => top(-RL.halfL, -RL.halfW, RL.halfL * 2, RL.halfW * 2, 500, (c) => {
  felt(c, -RL.halfL, -RL.halfW, RL.halfL * 2, RL.halfW * 2, '#0f6b43', '#06331f', 0.4, 0);
  const X = (u: number) => RL.gridX + u * RL.cell, Z = (v: number) => RL.gridZ + v * RL.cellH, cw = RL.cell, ch = RL.cellH;
  const cell = (u: number, v: number, w: number, h: number, fill: string | null) => { if (fill) { c.fillStyle = fill; c.fillRect(X(u) + 0.006, Z(v) + 0.006, w * cw - 0.012, h * ch - 0.012); } c.strokeStyle = '#f4ead2'; c.lineWidth = 0.006; c.strokeRect(X(u), Z(v), w * cw, h * ch); };
  const F = { red: '#b3152b', black: '#15161a', green: '#0b8a4c' };
  c.beginPath(); c.moveTo(X(0), Z(0)); c.lineTo(X(-0.55), Z(0)); c.lineTo(X(-1), Z(1.5)); c.lineTo(X(-0.55), Z(3)); c.lineTo(X(0), Z(3)); c.closePath(); c.fillStyle = F.green; c.fill(); c.strokeStyle = '#f4ead2'; c.lineWidth = 0.006; c.stroke(); ftext(c, '0', X(-0.45), Z(1.5), 0.11, '#fff');
  for (let i = 0; i < 12; i++) for (let r = 0; r < 3; r++) { const n = i * 3 + 3 - r; cell(i, r, 1, 1, F[colorOf(n) as 'red']); ftext(c, String(n), X(i + 0.5), Z(r + 0.5), 0.092, '#fff'); }
  for (let r = 0; r < 3; r++) { cell(12, r, 1, 1, null); ftext(c, '2:1', X(12.5), Z(r + 0.5), 0.066, '#f3d27e'); }
  ['1-12', '13-24', '25-36'].forEach((s, i) => { cell(i * 4, 3, 4, 1, null); ftext(c, s, X(i * 4 + 2), Z(3.5), 0.085, '#f3d27e'); });
  ['1-18', t('זוגי'), '', '', t('אי זוגי'), '19-36'].forEach((s, i) => { cell(i * 2, 4, 2, 1, i === 2 ? F.red : i === 3 ? F.black : null); if (s) ftext(c, s, X(i * 2 + 1), Z(4.5), 0.078, '#f3d27e'); else { c.save(); c.translate(X(i * 2 + 1), Z(4.5)); c.rotate(Math.PI / 4); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(-0.045, -0.045, 0.09, 0.09); c.restore(); } });
});
/** The counter in front of the wheel of fortune: seven fields along an arc. */
export const ARC = { cz: -1.15, r0: 1.42, r1: 2.12, step: (17.5 * Math.PI) / 180, betR: 1.80 };
export const SYM_ICON: Record<Sym, string> = { '1': '1', '2': '2', '5': '5', '10': '10', '20': '20', star: '★', crown: '♛' };
export const wheelTop = () => top(-2.0, -0.6, 4.0, 1.62, 480, (c) => {
  felt(c, -2.0, -0.6, 4.0, 1.62, '#4b2380', '#1c0a38', 0, 0.3);
  SYMBOLS.forEach((s, i) => {
    const a = (i - 3) * ARC.step; c.save(); c.translate(0, ARC.cz); c.rotate(-a);
    c.beginPath(); const h = ARC.step * 0.46, A = Math.PI / 2; c.arc(0, 0, 2.02, A - h, A + h); c.arc(0, 0, 1.5, A + h, A - h, true); c.closePath(); c.fillStyle = SYM_COLOR[s]; c.fill(); c.lineWidth = 0.008; c.strokeStyle = '#f3d27e'; c.stroke();
    const dark = s === 'crown' || s === '1'; ftext(c, SYM_ICON[s], 0, 1.60, 0.15, dark ? '#1a1206' : '#fff'); ftext(c, t('פי {0}', PAYS[s]), 0, 1.965, 0.062, dark ? '#1a1206' : '#ffe9b0');
    c.beginPath(); c.arc(0, ARC.betR, 0.085, 0, 7); c.fillStyle = 'rgba(0,0,0,.25)'; c.fill(); c.lineWidth = 0.004; c.strokeStyle = 'rgba(255,255,255,.6)'; c.stroke(); c.restore();
  });
});
export const crashTop = () => top(-2.0, -0.6, 4.0, 1.62, 420, (c) => {
  felt(c, -2.0, -0.6, 4.0, 1.62, '#0b3a5e', '#04121f', 0, 0.3); c.strokeStyle = 'rgba(80,210,255,.5)'; c.lineWidth = 0.005;
  for (const r of [1.5, 2.02]) { c.beginPath(); c.arc(0, ARC.cz, r, 0.4, Math.PI - 0.4); c.stroke(); }
  for (let i = 0; i < 7; i++) { const a = (i - 3) * ARC.step; c.save(); c.translate(0, ARC.cz); c.rotate(-a); c.beginPath(); c.arc(0, ARC.betR, 0.1, 0, 7); c.fillStyle = 'rgba(60,200,255,.12)'; c.fill(); c.strokeStyle = '#3cc8ff'; c.lineWidth = 0.007; c.stroke(); ftext(c, '81x', 0, 1.585, 0.085, '#7fe0ff'); c.restore(); }
});
export const pkTop = () => top(-PK.a - 0.05, -PK.b - 0.05, PK.a * 2 + 0.1, PK.b * 2 + 0.1, 560, (c) => {
  felt(c, -PK.a - 0.05, -PK.b - 0.05, PK.a * 2 + 0.1, PK.b * 2 + 0.1, '#8a2433', '#3a0a14');
  c.strokeStyle = 'rgba(240,206,120,.85)'; c.lineWidth = 0.007; c.beginPath(); c.ellipse(0, 0, PK.a * 0.63, PK.b * 0.52, 0, 0, 7); c.stroke();
  ftext(c, "TEXAS HOLD'EM", 0, -0.4, 0.075, 'rgba(243,210,126,.75)');
  for (let i = 0; i < 6; i++) { const p = pkPoint(i, 0.27); c.save(); c.translate(p.x, p.z); c.rotate(-p.a); c.lineWidth = 0.004; c.strokeStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.roundRect(-0.115, -0.075, 0.23, 0.15, 0.012); c.stroke(); c.restore(); }
});
/** The strip around each reel of a slot machine, one picture for each stop. */
const symbol = (c: CanvasRenderingContext2D, s: SlotSym) => { // drawn around 0,0 in a box of about 200 by 110
  const ball = (x: number, y: number, r: number, a: string, b: string) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(0.22, a); g.addColorStop(1, b); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  if (s === 'cherry') { c.strokeStyle = '#2f7d2f'; c.lineWidth = 5; c.beginPath(); c.moveTo(-24, 14); c.quadraticCurveTo(-8, -30, 16, -44); c.moveTo(26, 18); c.quadraticCurveTo(24, -18, 16, -44); c.stroke(); c.fillStyle = '#3f9d3f'; c.beginPath(); c.ellipse(36, -40, 20, 9, 0.3, 0, 7); c.fill(); ball(-26, 24, 24, '#ff5a6a', '#8d0b1e'); ball(28, 26, 24, '#ff5a6a', '#8d0b1e'); }
  else if (s === 'lemon') { c.save(); c.rotate(-0.35); c.scale(1.35, 1); ball(0, 0, 36, '#ffe95a', '#d69a08'); c.beginPath(); c.ellipse(36, 0, 9, 7, 0, 0, 7); c.fillStyle = '#d9a514'; c.fill(); c.restore(); }
  else if (s === 'bell') { c.fillStyle = '#c98512'; c.beginPath(); c.arc(0, 38, 11, 0, 7); c.fill(); const g = c.createLinearGradient(-44, 0, 44, 0); g.addColorStop(0, '#b8790e'); g.addColorStop(0.4, '#ffe58a'); g.addColorStop(1, '#a5660a'); c.fillStyle = g; c.beginPath(); c.moveTo(-46, 32); c.quadraticCurveTo(-26, 12, -26, -12); c.quadraticCurveTo(-24, -46, 0, -46); c.quadraticCurveTo(24, -46, 26, -12); c.quadraticCurveTo(26, 12, 46, 32); c.closePath(); c.fill(); }
  else if (s === 'bar') { c.fillStyle = '#15161c'; c.beginPath(); c.roundRect(-82, -30, 164, 60, 10); c.fill(); c.lineWidth = 5; c.strokeStyle = '#d8b25c'; c.stroke(); text(c, 'BAR', 0, 3, 48, '#ffe9b0', 900); }
  else if (s === 'seven') { c.lineJoin = 'round'; c.font = `900 104px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 12; c.strokeStyle = '#ffd76a'; c.strokeText('7', 0, 6); c.fillStyle = '#d0122c'; c.fillText('7', 0, 6); }
  else { ball(0, 0, 50, '#b0203c', '#5c0a1c'); c.lineWidth = 6; c.strokeStyle = '#e8c878'; c.setLineDash([14, 9]); c.beginPath(); c.arc(0, 0, 45, 0, 7); c.stroke(); c.setLineDash([]); text(c, '81', 0, 3, 50, '#ffe9b0', 900); }
};
export const reelStrip = () => { const n = STRIP.length, t = tex(224, 128 * n, (c) => { const g = c.createLinearGradient(0, 0, 224, 0); g.addColorStop(0, '#cfc6b4'); g.addColorStop(0.2, '#fffdf6'); g.addColorStop(0.8, '#fffdf6'); g.addColorStop(1, '#cfc6b4'); c.fillStyle = g; c.fillRect(0, 0, 224, 128 * n); STRIP.forEach((s, i) => { c.save(); c.translate(112, 128 * (i + 0.5)); symbol(c, s); c.restore(); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, 128 * i, 224, 2); }); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const payGlass = () => tex(512, 384, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5c0d3f'); g.addColorStop(1, '#1d0318'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = GOLD; c.lineWidth = 8; c.strokeRect(6, 6, w - 12, h - 12); (Object.keys(SLOT_PAYS) as SlotSym[]).forEach((s, i) => { const x = i % 2 ? 380 : 126, y = 74 + Math.floor(i / 2) * 116; c.save(); c.translate(x - 46, y); c.scale(0.68, 0.68); symbol(c, s); c.restore(); text(c, 'x' + SLOT_PAYS[s], x + 62, y + 3, 44, '#ffe9b0', 800); }); });
export const slotArt = () => tex(672, 230, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#2b0722'); g.addColorStop(0.5, '#8c1457'); g.addColorStop(1, '#2b0722'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = GOLD; c.lineWidth = 7; c.strokeRect(5, 5, w - 10, h - 10); for (const [x, r] of [[110, -0.25], [w - 110, 0.25]] as const) { c.save(); c.translate(x, h / 2); c.rotate(r); symbol(c, 'logo'); c.restore(); } c.shadowColor = '#ff5fc8'; c.shadowBlur = 24; text(c, 'CASINO', w / 2, h / 2 - 34, 62, '#ffe9b0', 900); text(c, 'LUCKY 81', w / 2, h / 2 + 34, 52, '#fff', 800); });
export const topper = () => tex(512, 224, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ff5fc8'); g.addColorStop(1, '#7a0f58'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.save(); c.translate(w / 2, h / 2); for (let i = 0; i < 24; i++) { c.rotate(Math.PI / 12); c.fillStyle = i % 2 ? 'rgba(255,230,140,.28)' : 'rgba(255,255,255,.05)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-44, -340); c.lineTo(44, -340); c.fill(); } c.restore(); c.font = `900 150px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 18; c.strokeStyle = '#5a0a3e'; c.strokeText('81', w / 2, h / 2 + 8); const q = c.createLinearGradient(0, 40, 0, 190); q.addColorStop(0, '#fff6d0'); q.addColorStop(1, '#f0b437'); c.fillStyle = q; c.fillText('81', w / 2, h / 2 + 8); });
export const wheelFace = () => tex(1536, 1536, (c, w) => {
  const m = w / 2, n = SLICES.length; c.translate(m, m); c.beginPath(); c.arc(0, 0, m - 2, 0, 7); c.fillStyle = '#3a200f'; c.fill();
  SLICES.forEach((s, i) => {
    c.save(); c.rotate((i * 2 * Math.PI) / n); const h = Math.PI / n; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, m * 0.93, -Math.PI / 2 - h, -Math.PI / 2 + h); c.closePath(); c.fillStyle = SYM_COLOR[s]; c.fill(); c.strokeStyle = '#f0d58c'; c.lineWidth = 3; c.stroke();
    const dark = s === 'crown' || s === '1'; text(c, SYM_ICON[s], 0, -m * 0.84, s === '20' || s === '10' ? 54 : 66, dark ? '#1a1206' : '#fff', 800); c.restore();
  });
  const ring = (r: number, col: string) => { c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = col; c.fill(); };
  ring(m * 0.5, '#f0d58c'); ring(m * 0.485, '#2b0d45'); for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * Math.PI) / 6); c.beginPath(); c.moveTo(0, -m * 0.46); c.lineTo(m * 0.06, -m * 0.2); c.lineTo(-m * 0.06, -m * 0.2); c.fillStyle = i % 2 ? '#d8b25c' : '#8f5fd0'; c.fill(); c.restore(); } ring(m * 0.2, '#d8b25c');
});
/** The ring of numbers of the roulette wheel, drawn flat. */
export const rouletteRing = () => tex(1024, 1024, (c, w) => {
  const m = w / 2; c.translate(m, m); const n = 37, F: Record<string, string> = { red: '#b3152b', black: '#121317', green: '#0b8a4c' };
  WHEEL_ORDER.forEach((v, i) => { c.save(); c.rotate((i * 2 * Math.PI) / n); const h = Math.PI / n; c.beginPath(); c.arc(0, 0, m, -Math.PI / 2 - h, -Math.PI / 2 + h); c.arc(0, 0, m * 0.5, -Math.PI / 2 + h, -Math.PI / 2 - h, true); c.closePath(); c.fillStyle = F[colorOf(v)]!; c.fill(); c.strokeStyle = '#d8b25c'; c.lineWidth = 3; c.stroke(); text(c, String(v), 0, -m * 0.9, 50, '#fff', 700); c.restore(); });
});
export const chipFace = (color: string, value: string) => tex(256, 256, (c, w) => {
  const m = w / 2; c.translate(m, m); c.beginPath(); c.arc(0, 0, m, 0, 7); c.fillStyle = color; c.fill();
  for (let i = 0; i < 8; i++) { c.save(); c.rotate((i * Math.PI) / 4); c.fillStyle = '#f6f1e6'; c.fillRect(-15, -m, 30, 34); c.restore(); }
  c.beginPath(); c.arc(0, 0, m * 0.68, 0, 7); c.fillStyle = '#f6f1e6'; c.fill(); c.beginPath(); c.arc(0, 0, m * 0.61, 0, 7); c.fillStyle = color; c.fill(); text(c, value, 0, 5, value.length > 3 ? 54 : value.length > 2 ? 66 : 82, '#fff', 800);
});
export const chipEdge = (color: string) => tex(256, 16, (c, w, h) => { c.fillStyle = color; c.fillRect(0, 0, w, h); c.fillStyle = '#f6f1e6'; for (let i = 0; i < 8; i++) c.fillRect(i * 32 + 10, 0, 12, h); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, w, 2); });

/** A name on its tag: one line, or two when it is long, broken where it reads best. */
export function nameLines(name: string): string[] {
  const s = name.trim(); if (s.length < 10) return [s]; const mid = s.length / 2, near = (r: RegExp) => [...s.matchAll(r)].map((m) => m.index + m[0].length).filter((i) => i > 2 && i < s.length - 2).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  const cut = near(/ +/g) ?? near(/[_.-]+/g) ?? near(/\p{Ll}(?=\p{Lu})|\p{L}(?=\d)/gu) ?? 0; return cut ? [s.slice(0, cut).trim(), s.slice(cut).trim()] : [s];
}
/** The name tag that players wear: dark letters on ivory with a gold edge, as large as the name lets them be. */
export function nameTag(name: string) {
  const c = canvas(512, 200, (c, w, h) => {
    c.fillStyle = '#c89a3c'; c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 30); c.fill(); c.fillStyle = '#fffaf0'; c.beginPath(); c.roundRect(13, 13, w - 26, h - 26, 21); c.fill();
    const L = nameLines(name), s = L.join('');
    c.font = `800 100px ${FONT}`; const wide = Math.max(...L.map((x) => c.measureText(x).width)), size = Math.min((100 * (w - 56)) / wide, L.length > 1 ? 88 : 150); c.direction = /[\u0590-\u05ff\u0600-\u06ff]/.test(s) ? 'rtl' : 'ltr';
    L.forEach((x, i) => text(c, x, w / 2, h / 2 + size * 0.05 + (i - (L.length - 1) / 2) * size * 0.93, size, '#1a0f12', 800));
  }), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** A small sign that always faces the camera. */
export function label(lines: { s: string; size?: number; color?: string }[], o: { bg?: string; border?: string; thick?: number; h?: number } = {}): THREE.Sprite {
  const pad = 22, c0 = document.createElement('canvas').getContext('2d')!; let w = 0, h = pad;
  const L = lines.map((l) => { const size = l.size ?? 44; c0.font = `700 ${size}px ${FONT}`; w = Math.max(w, c0.measureText(l.s).width); const y = h + size * 0.55; h += size * 1.16; return { ...l, size, y }; });
  w = Math.ceil(w + pad * 2); h = Math.ceil(h + pad * 0.8);
  const t = new THREE.CanvasTexture(canvas(w, h, (c) => {
    c.beginPath(); c.roundRect(2, 2, w - 4, h - 4, 20); c.fillStyle = o.bg ?? 'rgba(12,8,12,.72)'; c.fill(); if (o.border) { c.lineWidth = o.thick ?? 5; c.strokeStyle = o.border; c.stroke(); }
    for (const l of L) text(c, l.s, w / 2, l.y, l.size, l.color ?? '#fff');
  }));
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  const H = o.h ?? 0.16; s.scale.set((H * w) / h, H, 1);
  return s;
}
export function dropLabel(s: THREE.Sprite | null | undefined) { if (!s) return; s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); }
