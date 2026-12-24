import { afterAll, beforeAll, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from '../server/app.ts';
import { FileStore } from '../server/store.ts';

let app: ReturnType<typeof createApp>, base = '';
beforeAll(async () => { const store = new FileStore(); await store.init(); app = createApp({ store }); await new Promise<void>((r) => app.server.listen(0, r)); base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`; });
afterAll(() => app.stop());

it('says that it is up to the loading page, which asks from another address', async () => {
  const r = await fetch(base + '/api/health');
  expect((await r.json()).ok).toBe(true);
  expect(r.headers.get('access-control-allow-origin')).toBe('*');
  // Nothing else is open to other addresses.
  expect((await fetch(base + '/api/me')).headers.get('access-control-allow-origin')).toBe(null);
});
it('marks every answer as its own, so that the service worker can tell it from the page of a sleeping host', async () => {
  for (const p of ['/', '/api/me', '/api/health', '/loading.html', '/nothing.png']) expect((await fetch(base + p)).headers.get('x-game')).toBe('casino-81');
});
it('serves the loading page, and a worker that carries its fingerprint', async () => {
  const page = await fetch(base + '/loading.html'), sw = await fetch(base + '/sw.js');
  expect(page.headers.get('content-type')).toContain('text/html'); expect(await page.text()).toContain('https://casino-81.onrender.com');
  expect(sw.headers.get('content-type')).toContain('javascript'); expect(sw.headers.get('cache-control')).toBe('no-cache');
  expect(await sw.text()).toMatch(/const CACHE = "loading-[0-9a-f]{12}"/);
});
