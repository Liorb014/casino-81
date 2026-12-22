export interface Pub { id: number; name: string; look: any; x: number; z: number; ry: number; table: number; seat: number; stand: number; mode: 'eyes' | 'close' | 'float'; away: boolean; bot?: boolean; line?: number; bare?: boolean; smoke?: [number, number, number, number] | 0; drink?: [number, number, number, number] | 0 }
type Handler = (m: any) => void;
/** The line to the server. It comes back by itself after a lost connection.
 *  Nothing here may wait without an end: a phone that wakes up holds connections that look alive and never answer. */
export class Net {
  private ws: WebSocket | null = null; private tries = 0; private stopped = true; private timer = 0; private limit = 0; private heard = 0; private asked = 0; private down = 0;
  onMessage: Handler = () => {}; onBinary: (b: ArrayBuffer) => void = () => {}; onState: (s: 'on' | 'off' | 'other' | 'out') => void = () => {};
  constructor() { if (typeof window !== 'undefined') setInterval(() => this.watch(), 2000); }
  start() { this.stopped = false; this.tries = 0; this.open(); }
  stop() { this.stopped = true; clearTimeout(this.timer); clearTimeout(this.limit); const w = this.ws; this.ws = null; w?.close(); }
  /** How long there has been no connection, in milliseconds. */
  get lost() { return this.down ? Date.now() - this.down : 0; }
  private open() {
    clearTimeout(this.timer); clearTimeout(this.limit); const old = this.ws; this.ws = null; try { old?.close(); } catch { /* already gone */ }
    const ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
    ws.binaryType = 'arraybuffer';
    this.limit = window.setTimeout(() => { if (this.ws === ws && ws.readyState !== 1) this.fail(ws); }, 7000 + Math.min(3, this.tries) * 4000); // a sleeping server needs longer than a dead line
    ws.onopen = () => { if (this.ws !== ws) return; clearTimeout(this.limit); this.tries = 0; this.down = 0; this.asked = 0; this.heard = Date.now(); this.onState('on'); };
    ws.onmessage = (e) => { if (this.ws !== ws) return; this.heard = Date.now(); this.asked = 0; if (typeof e.data === 'string') this.onMessage(JSON.parse(e.data)); else this.onBinary(e.data as ArrayBuffer); };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      if (e.code === 4001 || e.code === 4003) { this.ws = null; this.stopped = true; clearTimeout(this.limit); return this.onState(e.code === 4001 ? 'other' : 'out'); }
      this.fail(ws);
    };
  }
  /** Gives this connection up and tries again soon. */
  private fail(ws: WebSocket) {
    if (this.ws !== ws) return; this.ws = null; clearTimeout(this.limit); clearTimeout(this.timer); try { ws.close(); } catch { /* already gone */ } if (this.stopped) return;
    if (!this.down) { this.down = Date.now(); this.onState('off'); } if (this.tries === 2) void this.known();
    this.timer = window.setTimeout(() => { if (!this.stopped && !this.ws) this.open(); }, Math.min(4000, 250 * 1.8 ** this.tries++));
  }
  /** The session may have ended meanwhile; then trying again would never work. Asked beside the tries, which don't wait for it. */
  private async known() { const c = new AbortController(), t = setTimeout(() => c.abort(), 5000); try { const r = await fetch('/api/me', { signal: c.signal, cache: 'no-store' }); if (r.ok && !(await r.json()).user && this.down) { this.stop(); this.onState('out'); } } catch { /* still no network */ } clearTimeout(t); }
  /** An open connection that says nothing gets a question, and is replaced when no answer comes. */
  private watch() {
    const ws = this.ws; if (this.stopped || document.hidden || !ws || ws.readyState === 0) return; if (ws.readyState > 1) return this.fail(ws); const n = Date.now();
    if (this.asked) { if (n - this.asked > 6000) this.fail(ws); } else if (n - this.heard > 12_000) this.ask(ws);
  }
  private ask(ws: WebSocket) { this.asked = Date.now(); try { ws.send('{"t":"ping"}'); } catch { this.fail(ws); } }
  send(o: unknown) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  /** Speech is dropped, not saved up, when the line is slow. */
  sendBin(b: Uint8Array<ArrayBuffer>) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 16_000) this.ws.send(b); }
  /** A phone that wakes up tries at once instead of waiting: an old try is thrown away, and an open line has to answer within three seconds. */
  nudge() {
    if (this.stopped) return; const ws = this.ws; if (!ws || ws.readyState !== 1) { this.tries = 0; return this.open(); }
    this.ask(ws); const at = this.asked; setTimeout(() => { if (this.ws === ws && this.asked === at) { this.fail(ws); } }, 3000);
  }
}
export async function api(path: string, body?: unknown): Promise<any> {
  const r = await fetch('/api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw new Error(j.error ?? 'server');
  return j;
}
