/** Small sounds made in the browser, so there is nothing to download. */
let ctx: AudioContext | null = null, out: GainNode | null = null, noiseBuf: AudioBuffer | null = null;
export let muted = localStorage.getItem('mute') === '1';
export function setMuted(m: boolean) { muted = m; localStorage.setItem('mute', m ? '1' : '0'); if (out) out.gain.value = m ? 0 : 0.5; }
/** Browsers allow sound only after a tap. */
export function wake() {
  if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination); noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ctx.state === 'suspended') void ctx.resume();
}
function tone(f: number, t: number, d: number, v: number, type: OscillatorType = 'sine', f2 = f) { if (!ctx || muted) return; const o = ctx.createOscillator(), g = ctx.createGain(), a = ctx.currentTime + t; o.type = type; o.frequency.setValueAtTime(f, a); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), a + d); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, a + d); o.connect(g).connect(out!); o.start(a); o.stop(a + d + 0.02); }
function hiss(t: number, d: number, v: number, f: number, q = 1, f2 = f) { if (!ctx || muted) return; const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(), a = ctx.currentTime + t; s.buffer = noiseBuf; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, a); b.frequency.exponentialRampToValueAtTime(f2, a + d); g.gain.setValueAtTime(v, a); g.gain.exponentialRampToValueAtTime(0.0008, a + d); s.connect(b).connect(g).connect(out!); s.start(a, Math.random() * 0.5); s.stop(a + d); }
export const sound = {
  chip(on: boolean) { if (!on) return; tone(2900, 0, 0.05, 0.12, 'triangle'); tone(3700, 0.045, 0.06, 0.1, 'triangle'); hiss(0, 0.03, 0.12, 5200); },
  card(on: boolean) { if (on) hiss(0, 0.13, 0.22, 2400, 0.8, 5200); },
  tick(on: boolean) { if (on) { tone(1500, 0, 0.025, 0.09, 'square'); hiss(0, 0.02, 0.1, 3600); } },
  spin(on: boolean) { if (on) hiss(0, 1.6, 0.1, 500, 0.6, 1500); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.35, 0.15, 'triangle')); hiss(0.1, 0.4, 0.05, 7000); },
  lose() { tone(330, 0, 0.25, 0.1, 'triangle', 247); tone(247, 0.17, 0.35, 0.09, 'triangle', 185); },
  launch(on: boolean) { if (on) hiss(0, 2.2, 0.28, 180, 0.5, 900); },
  boom(on: boolean) { if (on) { hiss(0, 1, 0.55, 420, 0.4, 60); tone(110, 0, 0.7, 0.35, 'sine', 32); } },
  turn() { tone(880, 0, 0.12, 0.12); tone(1175, 0.11, 0.2, 0.12); },
  tap() { tone(700, 0, 0.03, 0.05, 'triangle'); },
};
