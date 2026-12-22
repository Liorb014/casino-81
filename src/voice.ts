import { settings } from './settings.ts';
/** The voice call of a group. Speech goes through the game's own server, so nobody in the call learns anybody's address, and nothing is kept. */
const RATE = 16000, SIZE = 640; // 40 ms
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const NEXT = [-1, -1, -1, -1, 2, 4, 6, 8], lim = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** IMA ADPCM: four bits a sample. Every packet starts with its own state, so a lost one spoils nothing after it. */
export class Coder {
  private p = 0; private i = 0;
  encode(f: Float32Array): Uint8Array<ArrayBuffer> {
    const o = new Uint8Array(4 + f.length / 2), v = new DataView(o.buffer); o[0] = 1; o[1] = this.i; v.setInt16(2, this.p, true);
    for (let k = 0; k < f.length; k++) {
      const s = lim(Math.round(f[k]! * 32767), -32768, 32767), st = STEPS[this.i]!; let d = s - this.p, c = 0; if (d < 0) { c = 8; d = -d; } let q = st >> 3; if (d >= st) { c |= 4; d -= st; q += st; } if (d >= st >> 1) { c |= 2; d -= st >> 1; q += st >> 1; } if (d >= st >> 2) { c |= 1; q += st >> 2; }
      this.p = lim(this.p + (c & 8 ? -q : q), -32768, 32767); this.i = lim(this.i + NEXT[c & 7]!, 0, 88); o[4 + (k >> 1)]! |= k & 1 ? c << 4 : c;
    }
    return o;
  }
  static decode(b: Uint8Array): Float32Array {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = (b.length - 4) * 2, f = new Float32Array(n); let i = Math.min(88, b[1]!), p = v.getInt16(2, true);
    for (let k = 0; k < n; k++) { const c = (b[4 + (k >> 1)]! >> (k & 1 ? 4 : 0)) & 15, st = STEPS[i]!; let q = st >> 3; if (c & 4) q += st; if (c & 2) q += st >> 1; if (c & 1) q += st >> 2; p = lim(p + (c & 8 ? -q : q), -32768, 32767); i = lim(i + NEXT[c & 7]!, 0, 88); f[k] = p / 32768; }
    return f;
  }
}
const WORKLET = `
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(${SIZE}); this.n = 0; this.t = 0; this.a = 0; this.c = 0; this.l = 0; }
  process(inp) { const x = inp[0][0]; if (!x) return true; const r = sampleRate / ${RATE};
    for (let i = 0; i < x.length; i++) { this.l += (x[i] - this.l) * 0.75; this.a += this.l; this.c++; this.t++; if (this.t >= r) { this.t -= r; this.b[this.n++] = this.a / this.c; this.a = this.c = 0; if (this.n === ${SIZE}) { this.port.postMessage(this.b.slice(0)); this.n = 0; } } } return true; }
}
class Out extends AudioWorkletProcessor {
  constructor() { super(); this.s = new Map(); this.port.onmessage = (e) => { const [id, f] = e.data; if (!f) { this.s.delete(id); return; } let q = this.s.get(id); if (!q) this.s.set(id, (q = { b: new Float32Array(16384), w: 0, r: 0, on: false })); for (let i = 0; i < f.length; i++) q.b[(q.w + i) & 16383] = f[i]; q.w += f.length; if (q.w - q.r > 9600) q.r = q.w - 2400; }; }
  process(_, out) { const o = out[0][0], k = ${RATE} / sampleRate;
    for (const q of this.s.values()) { if (!q.on && q.w - q.r > 1900) q.on = true; if (!q.on) continue; for (let i = 0; i < o.length; i++) { const a = Math.floor(q.r); if (a + 1 >= q.w) { q.on = false; break; } const f = q.r - a, u = q.b[a & 16383], v = q.b[(a + 1) & 16383]; o[i] += u + (v - u) * f; q.r += k; } }
    for (let c = 1; c < out[0].length; c++) out[0][c].set(o); return true; }
}
registerProcessor('mic', Mic); registerProcessor('out', Out);`;

export class Voice {
  group = 0; muted = false; level = 0;
  /** When each person was last heard. */
  heard = new Map<number, number>(); private loud = new Map<number, number>();
  /** How loud somebody in the call is right now, 0 to 1, for the lips of their character. */
  mouth(id: number, me: boolean) { const v = !this.group ? 0 : me ? (this.quiet < 3 ? this.level : 0) : performance.now() - (this.heard.get(id) ?? -999) < 220 ? this.loud.get(id) ?? 0 : 0; return Math.min(1, Math.max(0, v - 0.006) * 9) ** 0.6; }
  private ctx: AudioContext | null = null; private stream: MediaStream | null = null; private out: AudioWorkletNode | null = null; private gain: GainNode | null = null; private coder = new Coder(); private quiet = 99; private floor = 0.004;
  constructor(private send: (b: Uint8Array<ArrayBuffer>) => void) {}
  /** Asks for the microphone. Must start from a tap. */
  async start(group: number) {
    if (!navigator.mediaDevices?.getUserMedia || !('AudioWorkletNode' in window)) throw new Error('no_voice');
    if (!this.ctx) {
      const ctx = new AudioContext(); void ctx.resume();
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
      } catch (e) { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; void ctx.close(); throw new Error(/NotAllowed|Security/.test((e as Error).name) ? 'mic_denied' : 'no_mic'); }
      this.ctx = ctx; await ctx.resume();
      const mic = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 }); ctx.createMediaStreamSource(this.stream).connect(mic); mic.port.onmessage = (e) => this.packet(e.data as Float32Array);
      this.out = new AudioWorkletNode(ctx, 'out', { numberOfInputs: 0, outputChannelCount: [2] }); this.gain = ctx.createGain(); this.volume(); this.out.connect(this.gain).connect(ctx.destination);
    }
    this.group = group;
  }
  volume() { if (this.gain) this.gain.gain.value = settings.voice * 1.4; }
  private packet(f: Float32Array) {
    let s = 0; for (const v of f) s += v * v; const r = Math.sqrt(s / f.length); this.level = this.muted ? 0 : r; this.floor = Math.min(0.02, r < this.floor ? r * 0.3 + this.floor * 0.7 : this.floor * 1.003);
    // Silence isn't sent. A little is sent after each word, so that its end isn't cut.
    this.quiet = r > Math.max(0.006, this.floor * 2.2) ? 0 : this.quiet + 1; if (!this.group || this.muted || this.quiet > 10) return; this.send(this.coder.encode(f));
  }
  play(id: number, b: Uint8Array) { if (!this.out || b[0] !== 1 || b.length < 8) return; this.heard.set(id, performance.now()); const f = Coder.decode(b); let s = 0; for (const v of f) s += v * v; this.loud.set(id, Math.sqrt(s / f.length)); this.out.port.postMessage([id, f]); }
  stop() { this.group = 0; this.heard.clear(); this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.out = this.gain = null; if (this.ctx) void this.ctx.close(); this.ctx = null; this.muted = false; this.level = 0; }
}
