import { selfCheck } from './check.ts';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { FileStore, PgStore, type Store } from './store.ts';

const url = process.env.DATABASE_URL;
if (!url && process.env.RENDER) console.warn('[server] DATABASE_URL is not set: accounts will be lost whenever the server restarts');
const store: Store = url ? new PgStore(url) : new FileStore(process.env.DATA_FILE ?? fileURLToPath(new URL('../data/db.json', import.meta.url)));
await store.init();
const app = createApp({ store, dist: fileURLToPath(new URL('../dist', import.meta.url)) });
const port = Number(process.env.PORT ?? 8081);
app.server.listen(port, () => console.log(`[server] casino on port ${port}, accounts in ${url ? 'Postgres' : 'a file'}`));

let stopping = false;
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => {
  if (stopping) return;
  stopping = true;
  console.log('[server] stopping');
  app.stop().then(() => process.exit(0));
});
// Once the new version has taken over from the old one.
if (process.env['RENDER_EXTERNAL_URL']) setTimeout(() => void selfCheck(process.env['RENDER_EXTERNAL_URL']!), 60_000).unref();
