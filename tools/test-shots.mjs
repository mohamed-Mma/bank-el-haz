// لقطات شاشة حقيقية من اللعبة أثناء اللعب
import { startServer } from './serve.mjs';
import { launchChrome, CDP } from './browser.mjs';
import fs from 'fs';

const PORT = 8774;
const shots = '/downloads/screens';
fs.mkdirSync(shots, { recursive: true });
const server = await startServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9444 });
const cdp = await CDP.connect(browserWs);
const page = await cdp.newPage('about:blank', { width: 1500, height: 1050 });
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;

const ACTIONS = `(async (n, stopOnCard) => {
  const step = () => new Promise(r => setTimeout(r, 8));
  const S = () => window.__BEH__.state;
  let acted = 0;
  for (let i = 0; i < n * 6 && acted < n; i++) {
    const s = S();
    if (!s || s.phase === 'ended') return { acted, ended: true };
    if (stopOnCard && document.querySelector('.play-card')) return { acted, card: true };
    const cardOk = document.querySelector('#card-ok');
    if (cardOk) { cardOk.click(); await step(); continue; }
    const buyBtn = document.querySelector('#pc-buy');
    const declineBtn = document.querySelector('#pc-decline');
    if (buyBtn || declineBtn) {
      if (buyBtn && !buyBtn.disabled) buyBtn.click(); else if (declineBtn) declineBtn.click();
      await step(); acted++; continue;
    }
    const dest = document.querySelector('.dest-item');
    if (dest) { dest.click(); await step(); acted++; continue; }
    const btn = document.querySelector('#action-bar button[data-action]');
    if (!btn) { await step(); continue; }
    btn.click(); await step(); acted++;
  }
  return { acted };
})`;

try {
  await page.goto(base + 'index.html', { waitMs: 1400 });
  await page.click('#btn-new-game');
  await page.click('#mode-local');
  await page.waitFor('document.querySelector("#screen-setup").classList.contains("active")');
  await page.click('#setup-add'); await page.click('#setup-add');
  const names = ['محمد', 'سارة', 'علي', 'منى'];
  for (let i = 0; i < 4; i++) {
    await page.eval(`(() => { const el = document.querySelectorAll('#setup-players input')[${i}]; el.value = ${JSON.stringify(names[i])}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  }
  await page.eval(`(() => { document.getElementById('setup-balance').value='1500'; document.getElementById('setup-turns').value='0'; })()`);
  await page.click('#setup-start');
  await page.waitFor('document.querySelector("#screen-game").classList.contains("active")');
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot(shots + '/10-board-start.png');
  console.log('board start shot');

  await page.eval(`${ACTIONS}(10, false)`);
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot(shots + '/11-board-playing.png');
  console.log('board playing shot');

  // لقطة كرت (محكمة أو حظ)
  const card = await page.eval(`${ACTIONS}(40, true)`);
  console.log('card attempt:', JSON.stringify(card));
  if (card.card) {
    await new Promise((r) => setTimeout(r, 350));
    await page.screenshot(shots + '/12-card-modal.png');
    console.log('card shot, deck:', await page.eval('document.querySelector(".play-card").className'));
    await page.click('#card-ok');
  }

  // بطاقة عقار
  const opened = await page.eval(`(() => {
    const s = window.__BEH__.state;
    const owned = Object.keys(s.props).find(id => s.props[id].owner);
    const tileIdx = s.defs.layout.findIndex(t => t.type === 'property' && t.ref === owned);
    const el = document.querySelector('[data-tile="' + tileIdx + '"]');
    if (!el) return 'no-tile';
    el.click();
    return owned || 'none';
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot(shots + '/13-property-card.png');
  console.log('property card:', opened);
  await page.eval('document.querySelectorAll(".modal-close").forEach(b => b.click())');

  // لقطة كاملة للشاشة أثناء اللعب
  await page.screenshot(shots + '/14-game-desktop.png');

  // الجوال
  await page.setViewport(390, 844, true);
  await new Promise((r) => setTimeout(r, 600));
  await page.screenshot(shots + '/15-mobile.png');
  console.log('mobile shot');

  // تابلت
  await page.setViewport(834, 1112, false);
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot(shots + '/16-tablet.png');

  console.log('errors:', page.errors.length ? page.errors.slice(0, 5) : 'none');
} catch (e) {
  console.log('ERROR', e.message);
} finally {
  await page.close();
  cdp.close();
  proc.kill('SIGKILL');
  server.close();
}
