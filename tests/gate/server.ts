import { cpSync, createReadStream, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** One answered request: the path as asked (with its query), the status sent and the size of the body sent. */
export interface ServedRequest { path: string; status: number; bytes: number }

export interface Served {
  /** `http://127.0.0.1:<port>/` */
  url: string;
  /** Every request answered so far, in order. */
  requests: ServedRequest[];
  close(): Promise<void>;
}

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
};

/** The file a request path names inside `root`, or undefined: nothing outside the folder, no rewrites. */
function fileFor(root: string, requestUrl: string): string | undefined {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, 'http://127.0.0.1').pathname);
  } catch {
    return undefined;
  }
  if (pathname.includes('\0')) return undefined;
  let file = resolve(root, '.' + pathname);
  if (file !== root && !file.startsWith(root + sep)) return undefined;
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  else if (pathname.endsWith('/')) return undefined;
  return existsSync(file) && statSync(file).isFile() ? file : undefined;
}

/**
 * Serves a copy of `dist/` the way the jury does: a plain static file server at the root of
 * `http://127.0.0.1:<free port>/`, with `site.json` replaced by the given data.
 * No compression, no rewrites, no fallback to index.html: an unknown path is a 404.
 */
export async function serveDist(siteJson: unknown): Promise<Served> {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error(`${DIST}/index.html is missing; run "npm run build" first.`);
  }
  const root = mkdtempSync(join(tmpdir(), 'gate-dist-'));
  cpSync(DIST, root, { recursive: true });
  writeFileSync(join(root, 'site.json'), JSON.stringify(siteJson));

  const requests: ServedRequest[] = [];
  const server = createServer((request, response) => {
    const path = request.url ?? '/';
    const send = (status: number, type: string, body: string): void => {
      const bytes = Buffer.byteLength(body);
      response.writeHead(status, { 'Content-Type': type, 'Content-Length': bytes });
      response.end(request.method === 'HEAD' ? undefined : body);
      requests.push({ path, status, bytes });
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      send(405, 'text/plain; charset=utf-8', 'Method not allowed');
      return;
    }
    const file = fileFor(root, path);
    if (file === undefined) {
      send(404, 'text/plain; charset=utf-8', 'Not found');
      return;
    }
    const bytes = statSync(file).size;
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': bytes,
    });
    requests.push({ path, status: 200, bytes });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).pipe(response);
  });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}/`,
    requests,
    close: () => new Promise<void>((done) => {
      server.close(() => {
        rmSync(root, { recursive: true, force: true });
        done();
      });
      server.closeAllConnections();
    }),
  };
}
