import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** The page players see while the server wakes up, and the service worker that shows it (see loading/). The worker carries
 *  the page's fingerprint, so browsers fetch the page again when it changes. */
export function loadingFiles() {
  const read = (f: string) => readFileSync(new URL('../loading/' + f, import.meta.url));
  const page = read('site/index.html'), version = createHash('sha256').update(page).digest('hex').slice(0, 12);
  return { page, worker: Buffer.from(read('sw.js').toString().replace('__VERSION__', version)) };
}
