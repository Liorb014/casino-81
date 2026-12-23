import { settings } from './settings.ts';
/** Sounds and music made in the browser, so there is nothing to download. */
let wall: BiquadFilterNode | null = null, muffled = false;
/** The music comes through the doors: 0 shut, 1 open. */
export function muffle(k: number) { const m = k < 0.98; if (m === muffled && !m) return; muffled = m; if (ctx && wall) wall.frequency.setTargetAtTime(420 * Math.pow(18000 / 420, k), ctx.currentTime, 0.08); }
let ctx: AudioContext | null = null, fx: GainNode, music: GainNode, noiseBuf: AudioBuffer, timer = 0;
export function volumes() { if (!ctx) return; const t = ctx.currentTime; fx.gain.setTargetAtTime(settings.fx * 0.7, t, 0.05); music.gain.setTargetAtTime(settings.music * 0.55, t, 0.15); if (settings.music > 0) band(); }
/** Browsers allow sound only after a tap. */
export function wake() {
  prime();
  if (!ctx) {
    ctx = new AudioContext(); const squash = ctx.createDynamicsCompressor(); squash.connect(ctx.destination); fx = ctx.createGain(); music = ctx.createGain(); fx.gain.value = music.gain.value = 0; fx.connect(squash); wall = ctx.createBiquadFilter(); wall.type = 'lowpass'; wall.Q.value = 0.4; wall.frequency.value = muffled ? 420 : 18000; music.connect(wall); wall.connect(squash);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; volumes();
  }
  if (ctx.state !== 'running' && !document.hidden) void ctx.resume();
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) void ctx.suspend(); else void ctx.resume(); });

function tone(f: number, t: number, d: number, v: number, type: OscillatorType = 'sine', f2 = f, out: AudioNode = fx) { if (!ctx || (out === fx && !settings.fx)) return; const o = ctx.createOscillator(), g = ctx.createGain(), a = ctx.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, a); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), a + d); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, a + d); o.connect(g).connect(out); o.start(a); o.stop(a + d + 0.02); }
function hiss(t: number, d: number, v: number, f: number, q = 1, f2 = f, out: AudioNode = fx) { if (!ctx || (out === fx && !settings.fx)) return; const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), a = ctx.currentTime + t; s.buffer = noiseBuf; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, a); if (f2 !== f) b.frequency.exponentialRampToValueAtTime(f2, a + d); g.gain.setValueAtTime(v, a); g.gain.exponentialRampToValueAtTime(0.0008, a + d); s.connect(b).connect(g).connect(out); s.start(a, Math.random() * 0.4); s.stop(a + d); }
export const sound = {
  chip(on: boolean) { if (!on) return; tone(2900, 0, 0.05, 0.12, 'triangle'); tone(3700, 0.045, 0.06, 0.1, 'triangle'); hiss(0, 0.03, 0.12, 5200); },
  card(on: boolean) { if (on) hiss(0, 0.13, 0.22, 2400, 0.8, 5200); },
  tick(on: boolean) { if (on) { tone(1500, 0, 0.025, 0.09, 'square'); hiss(0, 0.02, 0.1, 3600); } },
  spin(on: boolean) { if (on) hiss(0, 1.6, 0.1, 500, 0.6, 1500); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.35, 0.15, 'triangle')); hiss(0.1, 0.4, 0.05, 7000); },
  jackpot() { for (let k = 0; k < 14; k++) tone([784, 988, 1175, 1568][k % 4]!, k * 0.08, 0.22, 0.14, 'triangle'); },
  lose() { tone(330, 0, 0.25, 0.1, 'triangle', 247); tone(247, 0.17, 0.35, 0.09, 'triangle', 185); },
  launch(on: boolean) { if (on) hiss(0, 2.2, 0.28, 180, 0.5, 900); },
  boom(on: boolean) { if (on) { hiss(0, 1, 0.55, 420, 0.4, 60); tone(110, 0, 0.7, 0.35, 'sine', 32); } },
  turn() { tone(880, 0, 0.12, 0.12); tone(1175, 0.11, 0.2, 0.12); },
  tap() { tone(700, 0, 0.03, 0.05, 'triangle'); },
  lever() { hiss(0, 0.12, 0.3, 900, 1.2, 300); tone(190, 0.04, 0.16, 0.18, 'square', 90); },
  reel() { tone(240, 0, 0.09, 0.2, 'square', 130); hiss(0, 0.05, 0.25, 1500); },
  gulp() { for (const [i, f] of [260, 230, 205].entries()) { tone(f, i * 0.2, 0.09, 0.16, 'sine', f * 0.55); hiss(i * 0.2, 0.05, 0.05, 500); } },
  slam() { tone(210, 0, 0.09, 0.4, 'sine', 90); tone(2300, 0, 0.05, 0.09, 'triangle'); hiss(0, 0.04, 0.35, 1300); },
  clink() { tone(1500, 0, 0.05, 0.05, 'triangle'); hiss(0, 0.04, 0.14, 700); },
  door() { hiss(0, 1.1, 0.09, 260, 0.8, 520); tone(92, 0.02, 0.2, 0.22, 'sine', 60); hiss(0.02, 0.05, 0.12, 1600); },
  light() { hiss(0, 0.05, 0.3, 4200); hiss(0.12, 0.05, 0.35, 3800); hiss(0.17, 0.9, 0.05, 900, 0.5, 700); },
  ash() { tone(1900, 0, 0.03, 0.05, 'triangle'); tone(1900, 0.3, 0.03, 0.05, 'triangle'); },
  pop() { tone(420, 0, 0.09, 0.12, 'sine', 900); },
  clap() { hiss(0, 0.07, 0.4, 1500, 0.7, 900); hiss(0.008, 0.03, 0.25, 3200); },
  rage() { tone(150, 0, 0.2, 0.75, 'sine', 42); hiss(0, 0.07, 0.55, 420); hiss(0, 0.03, 0.3, 2200); for (let i = 0; i < 4; i++) tone(2700 + i * 420, 0.03 + i * 0.027, 0.05, 0.05, 'triangle'); },
  /** One beat of a dance's own music; `s` is how long a beat lasts. */
  beat(d: string, n: number, s: number) {
    const kick = (t = 0, v = 0.55) => tone(135, t, 0.15, v, 'sine', 44), hat = (t: number, v = 0.09) => hiss(t, 0.035, v, 8200), snare = (t = 0, v = 0.26) => { hiss(t, 0.11, v, 1900, 0.6); tone(190, t, 0.07, v * 0.6, 'triangle', 120); }, hz = (m: number) => 440 * 2 ** ((m - 69) / 12), bass = (m: number, t: number, l = 0.16, v = 0.17) => tone(hz(m), t, l, v, 'sawtooth', hz(m)), note = (m: number, t: number, l = 0.14, v = 0.09, w: OscillatorType = 'square') => tone(hz(m), t, l, v, w, hz(m)), bar = Math.floor(n / 4);
    if (d === 'disco') { const r = [45, 45, 41, 43][bar % 4]!; kick(); hat(s / 2, 0.16); hat(s / 4, 0.05); hat(s * 0.75, 0.05); if (n % 2) snare(0, 0.22); bass(r, 0); bass(r + 12, s / 2); bass(r, s * 0.75, 0.08, 0.1); if (n % 4 === 1) for (const m of [r + 24, r + 27 + (r === 45 ? 0 : 1), r + 31]) note(m, s / 2, 0.12, 0.05, 'sawtooth'); }
    else if (d === 'mizrahi') { const L = [62, 63, 66, 67, 69, 67, 66, 63], dum = (t: number) => tone(120, t, 0.18, 0.5, 'sine', 62), tek = (t: number, v = 0.24) => { hiss(t, 0.04, v, 3400, 1.4); tone(620, t, 0.03, v * 0.4, 'triangle'); }; if (n % 2 === 0) { dum(0); dum(s / 2); tek(s * 0.75, 0.12); } else { tek(0); dum(s / 4); tek(s / 2); tek(s * 0.75, 0.14); } note(L[n % 8]!, 0, s * 0.45, 0.08, 'sawtooth'); note(L[(n + 1) % 8]!, s / 2, s * 0.22, 0.06, 'sawtooth'); note(L[n % 8]!, s * 0.75, s * 0.2, 0.05, 'sawtooth'); }
    else if (d === 'trance') { const r = [45, 41, 48, 43][bar % 4]!, A = [0, 7, 12, 15, 12, 7, 19, 12]; kick(0, 0.65); hat(s / 2, 0.18); bass(r, s / 4, 0.09, 0.13); bass(r, s / 2, 0.09, 0.17); bass(r, s * 0.75, 0.09, 0.13); for (let i = 0; i < 4; i++) note(r + 24 + A[(n * 4 + i) % 8]!, (i * s) / 4, 0.09, 0.05, 'sawtooth'); }
    else if (d === 'jump') { const r = [40, 40, 43, 38][bar % 4]!; kick(0, 0.7); hiss(s / 2, 0.06, 0.2, 6500); if (n % 2) hiss(0, 0.12, 0.3, 1700, 0.6); bass(r, 0, 0.2, 0.18); bass(r, s / 2, 0.12, 0.18); note(r + 36, s / 2, 0.1, 0.06); }
    else if (d === 'twist') { const W = [45, 49, 52, 54, 55, 54, 52, 49]; kick(0, 0.4); hat(0, 0.1); hat(s * 0.66, 0.08); if (n % 2) snare(0, 0.28); bass(W[n % 8]!, 0, 0.2, 0.15); note(W[n % 8]! + 24, s * 0.66, 0.08, 0.05, 'triangle'); note(W[n % 8]! + 28, 0, 0.1, 0.06, 'triangle'); }
    else if (d === 'robot') { kick(0, 0.4); hat(s / 2, 0.1); if (n % 2) snare(0, 0.2); note([57, 60, 57, 64, 55, 60, 52, 67][n % 8]!, 0, 0.07, 0.09); note([69, 67, 72, 64][n % 4]!, s / 2, 0.05, 0.06); hiss(0, 0.09, 0.1, 700, 6, 2600); }
    else if (d === 'salsa') { const bell = (t: number, v = 0.1) => { tone(560, t, 0.08, v, 'square'); tone(845, t, 0.06, v * 0.7, 'square'); }, clave = (t: number) => tone(2450, t, 0.05, 0.16, 'triangle'), r = [48, 53, 55, 53][bar % 4]!; bell(0, n % 2 ? 0.05 : 0.09); hat(s / 2, 0.08); hat(s / 4, 0.04); if ([0, 3].includes(n % 8)) clave(0); if ([1, 5].includes(n % 8)) clave(s / 2); if (n % 8 === 4 + 2) clave(0); tone(200, s / 2, 0.1, 0.2, 'sine', 150); if (n % 2) tone(280, s * 0.75, 0.07, 0.18, 'sine', 220); bass(r - 12, n % 2 ? s / 2 : 0, 0.24, 0.13); for (const m of [r + 12, r + 16, r + 19]) note(m, n % 2 ? 0 : s / 2, 0.1, 0.045, 'triangle'); }
    else { kick(0, 0.5); hat(s / 2, 0.12); if (n % 2) snare(0, 0.22); bass([45, 45, 48, 43][bar % 4]!, 0, 0.18, 0.15); note([69, 72, 74, 76][n % 4]!, s / 2, 0.12, 0.06, 'triangle'); }
  },
  thump() { tone(120, 0, 0.16, 0.5, 'sine', 55); hiss(0, 0.05, 0.3, 500); },
  /** "Ha ha ha": a voice with the two tones of an open mouth, a breath before each, falling and slowing down. */
  laugh(high: boolean) {
    if (!ctx || !settings.fx) return; const o = ctx.createOscillator(), env = ctx.createGain(), sum = ctx.createGain(), t0 = ctx.currentTime + 0.08; o.type = 'sawtooth'; env.gain.value = 0; sum.gain.value = high ? 0.5 : 0.62;
    for (const [f, q, v] of high ? [[860, 6, 1], [1420, 8, 0.6], [2900, 9, 0.16]] : [[720, 6, 1], [1120, 8, 0.6], [2500, 9, 0.14]] as const) { const b = ctx.createBiquadFilter(), g = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f!; b.Q.value = q!; g.gain.value = v!; o.connect(b).connect(g).connect(env); }
    env.connect(sum).connect(fx); let t = 0; const base = high ? 300 : 165;
    for (let i = 0; i < 11; i++) { const d = 0.155 + i * 0.012, p = base * (i < 2 ? 1.12 + i * 0.12 : 1.36 - i * 0.045), a = t0 + t, v = 0.5 * (1 - i * 0.065); hiss(0.08 + t, 0.05, 0.05 * (1 - i * 0.06), high ? 2300 : 1700, 0.8); o.frequency.setValueAtTime(p * 1.12, a + 0.04); o.frequency.exponentialRampToValueAtTime(p * 0.86, a + d); env.gain.setValueAtTime(0, a + 0.035); env.gain.linearRampToValueAtTime(v, a + 0.06); env.gain.linearRampToValueAtTime(0, a + d * 0.86); t += d; }
    o.start(t0); o.stop(t0 + t + 0.1);
  },
  chop() { tone(1250, 0, 0.022, 0.05, 'square'); hiss(0, 0.045, 0.2, 5200, 1.5); },
  sniff() { hiss(0, 0.95, 0.42, 1700, 0.7, 4200); hiss(1.15, 0.22, 0.32, 2600, 0.9, 4600); },
};

// ---- the band: a slow lounge tune over eight bars, with a different melody every time around
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12), BEAT = 60 / 92;
// root of the bass, notes of the chord, notes that fit the melody
const BARS: [number, number[], number[]][] = [
  [45, [60, 64, 67, 71], [69, 71, 72, 74, 76, 79]], [38, [60, 65, 69, 72], [69, 72, 74, 76, 77]], [43, [59, 62, 65, 69], [67, 69, 71, 74, 77]], [36, [59, 64, 67, 71], [67, 71, 72, 74, 76]],
  [41, [60, 64, 69, 72], [69, 72, 76, 77, 81]], [47, [57, 62, 65, 69], [65, 69, 71, 74, 77]], [40, [56, 62, 64, 71], [68, 71, 74, 76, 80]], [45, [60, 64, 67, 72], [69, 72, 74, 76]],
];
let bar = 0, nextAt = 0;
function band() { if (timer || !ctx) return; nextAt = ctx.currentTime + 0.1; timer = window.setInterval(() => { if (!ctx || ctx.state !== 'running') return; if (settings.music <= 0) { clearInterval(timer); timer = 0; return; } if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05; while (nextAt < ctx.currentTime + 1.2) { play(bar++ % BARS.length, nextAt - ctx.currentTime); nextAt += BEAT * 4; } }, 400); }
function keys(n: number, t: number, d: number, v: number) { tone(hz(n), t, d, v, 'sine', hz(n), music); tone(hz(n) * 2, t, d * 0.5, v * 0.22, 'sine', hz(n) * 2, music); tone(hz(n) * 4, t, 0.09, v * 0.13, 'sine', hz(n) * 4, music); }
function play(i: number, t: number) {
  const [root, chord, scale] = BARS[i]!, to = BARS[(i + 1) % BARS.length]![0], swing = BEAT * 0.66;
  [root, root + 7, root + 12, to + (Math.random() < 0.5 ? 1 : -1)].forEach((n, k) => { tone(hz(n), t + k * BEAT, BEAT * 0.95, 0.34, 'triangle', hz(n), music); });
  for (const b of i % 2 ? [0, 1.66] : [0.66, 2.66]) chord.forEach((n, k) => keys(n, t + b * BEAT + k * 0.012, BEAT * 1.5, 0.06));
  for (let b = 0; b < 4; b++) { hiss(t + b * BEAT, 0.16, 0.05, 8200, 0.8, 8200, music); if (b % 2) { hiss(t + b * BEAT + swing, 0.09, 0.032, 8800, 0.8, 8800, music); hiss(t + b * BEAT, 0.12, 0.05, 2300, 0.6, 1800, music); } }
  if (Math.random() < 0.7) { let k = Math.floor(Math.random() * scale.length); for (let b = Math.random() < 0.5 ? 0 : 1; b < 4; b++) { if (Math.random() < 0.72) keys(scale[k]!, t + b * BEAT + (Math.random() < 0.4 ? swing : 0), BEAT * 1.3, 0.085); k = Math.max(0, Math.min(scale.length - 1, k + Math.floor(Math.random() * 3) - 1)); } }
}

/** Reads something out loud with the device's own voice: in Hebrew where the device has one, otherwise in English. */
let primed = false;
export function callOut(he: string, en: string) {
  if (!('speechSynthesis' in window) || !settings.fx || document.hidden) return; const S = speechSynthesis, all = S.getVoices(), find = (l: string) => all.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(l)), hv = settings.lang === 'he' ? find('he') ?? find('iw') : undefined, english = settings.lang === 'en' || (all.length > 0 && !hv);
  const u = new SpeechSynthesisUtterance(english ? en : he), v = english ? find('en') : hv; u.lang = english ? 'en-US' : 'he-IL'; if (v) u.voice = v; u.volume = Math.min(1, settings.fx * 1.2); u.rate = 0.92; S.cancel(); S.speak(u);
}
/** Phones let a page speak only after it has spoken once from a tap. */
function prime() { if (primed || !('speechSynthesis' in window)) return; primed = true; try { speechSynthesis.getVoices(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* no voice on this device */ } }
