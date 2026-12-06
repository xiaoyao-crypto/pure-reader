#!/usr/bin/env node
/** 本地开发服务器：npm run dev → http://localhost:5173 */
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const PORT = Number(process.env.PORT || 5173);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

/* 开发模式下把 src/js/*.js 现场拼成 app.js，与 build.mjs 的产物保持一致 */
async function bundle() {
  const dir = join(root, 'js');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.js')).sort();
  const parts = await Promise.all(
    files.map(async (f) => `/* ---------- ${f} ---------- */\n${await readFile(join(dir, f), 'utf8')}`)
  );
  return `(function(){\n'use strict';\n\n${parts.join('\n\n')}\n})();\n`;
}

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    if (p === '/app.js') {
      res.writeHead(200, { 'Content-Type': TYPES['.js'] });
      res.end(await bundle());
      return;
    }
    const file = normalize(join(root, p));
    if (!file.startsWith(root)) { res.writeHead(403).end('Forbidden'); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 Not Found');
  }
}).listen(PORT, () => {
  console.log('PureReader dev server → http://localhost:' + PORT);
});
