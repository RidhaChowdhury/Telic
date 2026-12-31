/**
 * The web build and the server of it. The same as scripts/looks/looks.mjs does it: that file runs when it is
 * imported, so nothing can be taken from it until it exports the two.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).replace(/\\/g, '/'));

/** Everything the web app is made of, in one number. */
export function stamp() {
  const hash = createHash('sha256');
  for (const f of [
    ...files('src').filter((f) => !f.includes('__tests__')),
    ...files('assets'),
    'package-lock.json',
    'app.config.ts',
    'tsconfig.json',
  ].sort())
    hash.update(f).update(readFileSync(f));
  return hash.digest('hex');
}

/**
 * Builds the web app into `site`, unless nothing it is made of has changed. A build somewhere in `others` of the
 * very same files is used in its place: `npm run looks` makes the same one. Returns the folder to serve.
 */
export function build(site, others = []) {
  const made = stamp();
  const fresh = (dir) => existsSync(join(dir, 'stamp')) && readFileSync(join(dir, 'stamp'), 'utf8') === made;
  const found = [site, ...others].find(fresh);
  if (found) return found;
  const at = join(site, 'stamp');
  rmSync(site, { recursive: true, force: true });
  // No server address, so the app has nowhere to back up to.
  const r = spawnSync('npx', ['--no', '--', 'expo', 'export', '--platform', 'web', '--output-dir', site], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, CI: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_API_URL: '', EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '' },
  });
  if (r.status !== 0) throw new Error(`The web build failed.\n${r.stdout}\n${r.stderr}`);
  writeFileSync(at, made);
  return site;
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

export function serve(site) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = join(site, path);
    const real = file.startsWith(join(site)) && existsSync(file) && statSync(file).isFile();
    // Any other address is a screen, and the app itself finds it.
    if (!real && extname(path) && !path.includes('[')) return res.writeHead(404).end();
    const send = real ? file : join(site, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(send)] ?? 'application/octet-stream' }).end(readFileSync(send));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}
