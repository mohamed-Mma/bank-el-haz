// بناء نسخة dist الجاهزة للنشر على GitHub Pages (ملفات ثابتة فقط، بلا أي خطوة تجميع)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const ENTRIES = ['index.html', '404.html', 'css', 'js', 'assets', 'LICENSE', 'README.md'];

function copy(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) copy(path.join(src, entry), path.join(dest, entry));
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const entry of ENTRIES) {
  const src = path.join(root, entry);
  if (!fs.existsSync(src)) throw new Error('missing build input: ' + entry);
  copy(src, path.join(dist, entry));
}

// تحقق سريع من سلامة النسخة
const required = [
  'index.html', '404.html', 'js/app.js', 'js/config.js', 'css/main.css', 'css/features.css',
  'js/data/countries.json', 'js/data/country-cards.json', 'js/data/game-rules.json'
];
const missing = required.filter((f) => !fs.existsSync(path.join(dist, f)));
const svgCount = fs.readdirSync(path.join(dist, 'assets/svg'), { recursive: true })
  .filter((f) => String(f).endsWith('.svg')).length;
let files = 0;
(function count(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) count(p); else files++; } })(dist);

if (missing.length) throw new Error('dist is missing: ' + missing.join(', '));
if (svgCount !== 97) throw new Error('expected 97 SVG files in dist, found ' + svgCount);
console.log(`dist built: ${files} files, ${svgCount} SVG assets`);
