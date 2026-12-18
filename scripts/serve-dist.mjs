// خدمة نسخة dist محلياً تحت المسار /bank-el-haz/ لمحاكاة GitHub Pages
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
export const DIST_ROOT = root;
export const PREFIX = '/bank-el-haz/';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8'
};

function handler(req, res) {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath.startsWith(PREFIX)) urlPath = urlPath.slice(PREFIX.length - 1);
  if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
  const filePath = path.join(root, path.normalize(urlPath).replace(/^([/\\])+/, ''));
  if (!filePath.startsWith(root)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(root, '404.html'), (e2, page) => {
        res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
        res.end(e2 ? '<h1>404</h1>' : page);
      });
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
}

export function startDistServer(port = 8080) {
  const server = http.createServer(handler);
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && process.argv[1].endsWith('serve-dist.mjs')) {
  const port = Number(process.argv[2] || 8080);
  startDistServer(port).then(() => console.log(`serving dist at http://127.0.0.1:${port}${PREFIX}`));
}
