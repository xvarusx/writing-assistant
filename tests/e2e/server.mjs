/**
 * Static server for the extension e2e fixtures.
 *   http://127.0.0.1:8891/fields.html
 *   http://127.0.0.1:8891/fields.html?hostile=1
 * A second origin (localhost:8892) serves the same files so tests can assert
 * behaviour on a host the extension is not allowed to touch.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const handler = async (request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
  const file = path.join(fixtures, pathname === '/' ? 'fields.html' : pathname);
  if (!file.startsWith(fixtures)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(body);
  } catch {
    response.writeHead(404).end('not found');
  }
};

createServer(handler).listen(8891, '127.0.0.1', () => {
  console.log('fixture server on http://127.0.0.1:8891');
});
createServer(handler).listen(8892, '127.0.0.1', () => {
  console.log('fixture server (second origin) on http://127.0.0.1:8892');
});
