import type * as THREE from 'three';
import { t } from './i18n.ts';
import type { SocialUi } from './social.ts';
import { sound } from './sound.ts';
import { el, esc, ui } from './ui.ts';

/** What the card offers, by how things stand between the two: a button to press, or only words. */
export function offer(s: 'ok' | 'sent' | 'asked' | 'block' | undefined): { k?: 'add' | 'ok' | 'no' | 'more'; text: string; note?: string } {
  if (s === 'ok') return { k: 'more', text: t('עוד'), note: t('אתם חברים') };
  if (s === 'sent') return { text: '', note: t('בקשת החברות נשלחה') };
  if (s === 'asked') return { k: 'ok', text: t('לאשר חברות'), note: t('רוצה להיות חבר שלכם') };
  if (s === 'block') return { k: 'no', text: t('להסיר חסימה') };
  return { k: 'add', text: t('להוסיף חבר') };
}
/** Where the card's middle and top go so that it sits right above the head and all of it stays on the screen, under the top bar and over the panel. */
export function place(x: number, y: number, w: number, h: number, box: { l: number; r: number; t: number; b: number }) {
  return { x: Math.min(Math.max(x, box.l + w / 2), Math.max(box.l + w / 2, box.r - w / 2)), y: Math.max(box.t, Math.min(y - h, box.b - h)) };
}

interface Body { pub: { id: number; name: string }; p: { root: THREE.Object3D; headTop(o: THREE.Vector3): THREE.Vector3 } }
/** The name of somebody the player tapped, large, over their head, with the way to become friends. It goes along with them until the player taps elsewhere. */
export class PersonCard {
  id = 0; private box = el('<div id="who" class="glass" role="dialog" hidden></div>'); private key = ''; private w = 0; private h = 0; private room = { l: 8, r: 0, t: 70, b: 0 }; private at = 0;
  constructor(private social: SocialUi, private send: (m: object) => void) {
    this.box.addEventListener('click', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset['k'], id = this.id; if (!k || !id) return; sound.tap();
      if (k === 'more') { const name = this.name; this.close(); this.social.person(id, name); } else this.send({ t: 'fr_' + k, id });
    });
  }
  private name = '';
  open(id: number, name: string) { sound.tap(); this.id = id; this.name = name; this.key = ''; this.at = 0; this.draw(); }
  close() { this.id = 0; this.box.hidden = true; }
  /** Also when something changed between the two. */
  draw() {
    if (!this.id) return; const s = this.social.friend(this.id)?.s, key = this.id + this.name + s; if (key === this.key) return; this.key = key; const o = offer(s);
    this.box.innerHTML = `<b dir="auto">${esc(this.name)}</b>${o.note ? `<span>${o.note}</span>` : ''}${o.k ? `<button class="btn ${o.k === 'add' ? 'go' : o.k === 'ok' ? 'green' : ''}" data-k="${o.k}">${o.text}</button>` : ''}`;
    this.box.setAttribute('aria-label', this.name); if (!this.box.isConnected) ui.append(this.box); this.box.hidden = false; this.w = this.box.offsetWidth; this.h = this.box.offsetHeight;
  }
  /** Every frame: over the head, wherever it is on the screen. */
  follow(b: Body | undefined, cam: THREE.Camera, now: number, v: THREE.Vector3, border: string) {
    if (!this.id) return; if (!b) return this.close(); if (b.pub.name !== this.name) { this.name = b.pub.name; this.draw(); }
    if (now - this.at > 500) { this.at = now; const q = (s: string) => document.querySelector<HTMLElement>(s)?.getBoundingClientRect(), top = innerWidth < innerHeight ? q('#modes') : q('#top'), low = q('#bottom'); this.room = { l: 8, r: innerWidth - 8, t: (top?.bottom || 60) + 6, b: (low?.height ? low.top : innerHeight) - 8 }; this.box.style.borderColor = border; }
    b.p.root.updateWorldMatrix(true, true); b.p.headTop(v); v.y += 0.04; v.project(cam as THREE.PerspectiveCamera); const on = b.p.root.visible && v.z < 1 && Math.abs(v.x) < 1.15 && v.y > -1.1 && v.y < 1.6; this.box.style.visibility = on ? '' : 'hidden'; if (!on) return;
    const p = place(((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight, this.w, this.h, this.room); this.box.style.transform = `translate(${(p.x - this.w / 2).toFixed(1)}px,${p.y.toFixed(1)}px)`;
  }
}
