export interface Pub { id: number; name: string; look: any; x: number; z: number; ry: number; table: number; seat: number; stand: number; mode: 'eyes' | 'close' | 'float'; away: boolean; line?: number }
type Handler = (m: any) => void;
/** The line to the server. It comes back by itself after a lost connection. */
export class Net {
  private ws: WebSocket | null = null; private tries = 0; private stopped = true; private timer = 0;
  onMessage: Handler = () => {}; onBinary: (b: ArrayBuffer) => void = () => {}; onState: (s: 'on' | 'off' | 'other' | 'out') => void = () => {};
  start() { this.stopped = false; this.open(); }
  stop() { this.stopped = true; clearTimeout(this.timer); this.ws?.close(); this.ws = null; }
  private open() {
    clearTimeout(this.timer);
    const ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.tries = 0; this.onState('on'); };
    ws.onmessage = (e) => { if (this.ws !== ws) return; if (typeof e.data === 'string') this.onMessage(JSON.parse(e.data)); else this.onBinary(e.data as ArrayBuffer); };
    ws.onclose = (e) => {
      if (this.ws !== ws) return; this.ws = null;
      if (e.code === 4001) { this.stopped = true; return this.onState('other'); }
      if (e.code === 4003) { this.stopped = true; return this.onState('out'); }
      if (this.stopped) return;
      this.onState('off');
      const wait = Math.min(6000, 400 * 1.7 ** this.tries++);
      this.timer = window.setTimeout(async () => {
        // The session may have ended meanwhile; then trying again would never work.
        if (this.tries > 1) { try { const r = await fetch('/api/me'); if (r.ok && !(await r.json()).user) { this.stopped = true; return this.onState('out'); } } catch { /* still no network */ } }
        if (!this.stopped) this.open();
      }, wait);
    };
  }
  send(o: unknown) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  /** Speech is dropped, not saved up, when the line is slow. */
  sendBin(b: Uint8Array<ArrayBuffer>) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 16_000) this.ws.send(b); }
  /** A phone that wakes up tries at once instead of waiting. */
  nudge() { if (!this.stopped && !this.ws) this.open(); }
}
export async function api(path: string, body?: unknown): Promise<any> {
  const r = await fetch('/api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw new Error(j.error ?? 'server');
  return j;
}
