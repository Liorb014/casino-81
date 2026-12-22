import { WebSocket } from 'ws';
/** Asks the game's public address, from outside, whether signing in and the live connection get through. Writes one line in the log. */
export async function selfCheck(url: string) {
  const headers = { origin: url, 'content-type': 'application/json' }, out: string[] = [];
  try {
    out.push('page ' + (await fetch(url)).status);
    // A name that nobody can have: the right answer is that it is wrong, not that the request came from another site.
    const r = await fetch(url + '/api/login', { method: 'POST', headers, body: JSON.stringify({ name: 'check-' + Math.random().toString(36).slice(2, 8), password: 'nobody' }) }); out.push('sign-in ' + r.status + ' ' + ((await r.json()) as { error?: string }).error);
    out.push('live ' + (await new Promise<string>((done) => { const w = new WebSocket(url.replace(/^http/, 'ws') + '/ws', { headers: { origin: url } }); w.on('unexpected-response', (_q, s) => { done(String(s.statusCode)); w.terminate(); }); w.on('open', () => { done('open'); w.close(); }); w.on('error', (e) => done(e.message)); })));
    console.log('[check]', out.join(', '), /200/.test(out[0]!) && /401 wrong/.test(out[1]!) && /401/.test(out[2]!) ? '- all good' : '- NOT as expected');
  } catch (e) { console.log('[check] failed after', out.join(', '), (e as Error).message); }
}
