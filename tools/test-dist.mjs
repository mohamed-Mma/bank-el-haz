// اختبار نسخة dist النهائية تحت المسار /bank-el-haz/
import { startDistServer } from '../scripts/serve-dist.mjs';
import { launchChrome, CDP } from './browser.mjs';

const PORT = 8785;
const server = await startDistServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9455, userDataDir: '/tmp/beh-chrome-dist' });
const cdp = await CDP.connect(browserWs);
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;
const results = [];
const ok = (n, c, e) => { const line = (c ? 'PASS  ' : 'FAIL  ') + n + (c || e == null ? '' : '  -> ' + e); results.push(line); console.log(line); };
const page = await cdp.newPage('about:blank', { width: 1440, height: 950 });

try {
  await page.goto(base, { waitMs: 1600 });
  ok('dist boots at the /bank-el-haz/ subpath', await page.eval('window.__BEH__ && window.__BEH__.screen === "menu"'));
  ok('dist loads PeerJS from the CDN', await page.eval('typeof window.Peer === "function"'));
  const broken = await page.eval('Array.from(document.images).filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute("src"))');
  ok('all SVG images in dist load', broken.length === 0, JSON.stringify(broken));
  await page.click('#btn-new-game'); await page.click('#mode-local');
  await page.waitFor('document.querySelector("#screen-setup").classList.contains("active")');
  await page.click('#setup-start');
  ok('a local game starts from dist', await page.waitFor('window.__BEH__.state && window.__BEH__.screen === "game"', { timeout: 10000 }));
  await page.eval('(() => { const b = document.getElementById("tut-skip"); if (b) b.click(); })()');
  const tiles = await page.eval('document.querySelectorAll("#board .tile").length');
  ok('board renders 40 tiles from dist', tiles === 40, String(tiles));
  await page.goto(base + 'index.html', { waitMs: 1400 });
  ok('page refresh keeps the app working', await page.eval('window.__BEH__ && window.__BEH__.screen === "menu"'));
  await page.goto(base + 'missing-page.html', { waitMs: 600 });
  ok('unknown path serves the 404 page', await page.eval('document.body.innerText.includes("غير موجودة") || document.title.includes("بنك الحظ")'));
  const errors = page.errors.filter((e) => !/404|favicon/i.test(e));
  ok('no console errors in the dist build', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (err) {
  ok('dist test completed', false, err.message);
} finally {
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  try { await page.close(); } catch (e) {}
  cdp.close(); proc.kill('SIGKILL'); server.close();
  process.exit(failed ? 1 : 0);
}
