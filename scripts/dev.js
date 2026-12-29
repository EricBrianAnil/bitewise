// Local server: serves public/ and runs the same functions Vercel runs. No dependencies.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(join(root, '.env.local'))) process.loadEnvFile(join(root, '.env.local'));

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.mjs': 'text/javascript; charset=utf-8' };
const routes = ['generate', 'speak', 'translate', 'transcribe', 'news', 'health'];

export function start(port = Number(process.env.PORT) || 3000) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://' + req.headers.host);
      if (url.pathname.startsWith('/api/')) {
        const name = url.pathname.slice(5);
        const run = routes.includes(name) && (await import(`../api/${name}.js`))[req.method];
        if (!run) { res.writeHead(404).end(); return; }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const reply = await run(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
        res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
        return;
      }
      const base = join(root, 'public');
      const file = normalize(join(base, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
      if (!file.startsWith(base + sep)) { res.writeHead(403).end(); return; }
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(await readFile(file));
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(err);
      res.writeHead(err.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  return new Promise((done) => server.listen(port, () => done(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await start();
  console.log(`Bitewise is on http://localhost:${server.address().port}`);
  console.log(process.env.SARVAM_API_KEY ? 'Sarvam key found.' : 'No SARVAM_API_KEY in .env.local. Running with the built-in shelf only.');
}
