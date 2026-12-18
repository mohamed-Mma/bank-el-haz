// تدقيق ثابت للمشروع: الملفات، المسارات، الأصول، الأسرار، التبعيات، والتوثيق
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
const ok = (name, cond, extra) => results.push((cond ? 'PASS  ' : 'FAIL  ') + name + (cond || extra == null ? '' : '  -> ' + extra));

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const allFiles = walk(root);
const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const jsFiles = allFiles.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
const textFiles = allFiles.filter((f) => /\.(js|mjs|html|css|json|md)$/.test(f));

// 1) الملفات الأساسية
const required = [
  'index.html', '404.html', 'js/app.js', 'js/config.js', 'js/engine/game-engine.js',
  'js/engine/rules.js', 'js/systems/economy.js', 'js/systems/mortgage.js', 'js/systems/loans.js',
  'js/systems/trading.js', 'js/systems/card-manager.js', 'js/multiplayer/host.js', 'js/multiplayer/client.js',
  'js/multiplayer/migration.js', 'js/ui/board.js', 'css/main.css', 'css/features.css',
  'js/data/countries.json', 'js/data/country-cards.json', 'js/data/court-cards.json',
  'js/data/luck-cards.json', 'js/data/game-rules.json', 'js/data/board-data.js'
];
const missing = required.filter((f) => !fs.existsSync(path.join(root, f)));
ok('all required source files exist', missing.length === 0, missing.join(', '));

// 2) كل ملفات SVG
const svgs = allFiles.filter((f) => f.endsWith('.svg'));
ok('97 SVG assets are present', svgs.length === 97, String(svgs.length));

// 3) لا تصدير Excel ولا مكتبة xlsx (المشروع لا يحتوي أي تصدير Excel)
const excelHits = textFiles.filter((f) => !rel(f).startsWith('docs/') && !rel(f).endsWith('tools/audit.mjs'))
  .filter((f) => /\bxlsx\b|\bexceljs\b/i.test(fs.readFileSync(f, 'utf8')));
ok('no xlsx or exceljs usage anywhere (no Excel export exists)', excelHits.length === 0, excelHits.map(rel).join(', '));

// 4) لا مسارات مطلقة تكسر GitHub Pages
const absHits = [];
for (const f of textFiles.filter((f) => /\.(html|css|js)$/.test(f))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:src|href)\s*=\s*["'](\/[^"']*)["']|url\(\s*['"]?(\/[^)'"]*)/g)) {
    absHits.push(`${rel(f)} -> ${m[1] || m[2]}`);
  }
}
ok('no absolute asset paths (GitHub Pages subpath safe)', absHits.length === 0, absHits.join(', '));

// 5) كل الأصول المُشار إليها موجودة
const refs = new Set();
for (const f of textFiles.filter((f) => /\.(html|css|js|json)$/.test(f))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/["'`](assets\/[^"'`\s)]+)["'`]/g)) refs.add(m[1]);
  for (const m of src.matchAll(/["'`](js\/[^"'`\s)]+\.(?:js|json))["'`]/g)) refs.add(m[1]);
}
const brokenRefs = [...refs].filter((r) => !r.includes('*') && !r.includes('${')).filter((r) => !fs.existsSync(path.join(root, r)));
ok('every referenced asset and module exists', brokenRefs.length === 0, brokenRefs.join(', '));

// 6) كل الاستيرادات النسبية تُحل
const badImports = [];
for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(f), m[1]);
    if (!fs.existsSync(target)) badImports.push(`${rel(f)} -> ${m[1]}`);
  }
}
ok('every relative import resolves', badImports.length === 0, badImports.join(', '));

// 7) لا أسرار ولا مفاتيح
const secretPattern = /(?:api[_-]?key|secret|client[_-]?secret|password|credential)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/i;
const secretHits = textFiles.filter((f) => secretPattern.test(fs.readFileSync(f, 'utf8')));
ok('no hardcoded secrets or credentials', secretHits.length === 0, secretHits.map(rel).join(', '));
const turnCreds = fs.readFileSync(path.join(root, 'js/config.js'), 'utf8');
ok('TURN credentials are placeholders only', !/credential:\s*['"][^'"]{8,}['"]/.test(turnCreds));

// 8) لا تبعيات خارجية في وقت التشغيل سوى PeerJS من CDN
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
ok('no runtime dependencies (only dev tooling)', !pkg.dependencies || Object.keys(pkg.dependencies).length === 0, JSON.stringify(pkg.dependencies || {}));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
ok('PeerJS is the only external runtime script', (html.match(/<script[^>]+src="https?:/g) || []).length === 1 && (html.match(/<script[^>]+src=/g) || []).length === 2);

// 9) التوثيق
const docs = [
  'README.md', 'docs/ARCHITECTURE.md', 'docs/FEATURES.md', 'docs/TESTING.md', 'docs/DEPLOYMENT.md',
  'docs/MULTIPLAYER.md', 'docs/TURN_SETUP.md', 'docs/KNOWN_LIMITATIONS.md', 'docs/FINAL_AUDIT.md',
  'docs/reports/FINAL_DELIVERY_REPORT.md'
];
const missingDocs = docs.filter((d) => !fs.existsSync(path.join(root, d)));
ok('all documentation files exist', missingDocs.length === 0, missingDocs.join(', '));

// 10) نسخة dist
const distDir = path.join(root, 'dist');
if (fs.existsSync(distDir)) {
  const distFiles = walk(distDir);
  const distSvgs = distFiles.filter((f) => f.endsWith('.svg')).length;
  ok('dist contains the app entry point', fs.existsSync(path.join(distDir, 'index.html')));
  ok('dist contains all 97 SVG assets', distSvgs === 97, String(distSvgs));
  ok('dist contains no test or tooling files', !distFiles.some((f) => /tools|scripts|docs|node_modules/.test(rel(f))));
} else {
  results.push('SKIP  dist not built yet');
}

console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL')).length;
console.log(`\n${results.filter((r) => r.startsWith('PASS')).length} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
