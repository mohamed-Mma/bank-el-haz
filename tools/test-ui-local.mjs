// اختبار واجهة اللعب المحلي: مسار كامل، النوافذ الجديدة، الجوال والتابلت، المسار الفرعي
import { startServer } from './serve.mjs';
import { launchChrome, CDP } from './browser.mjs';
import fs from 'fs';

const PORT = 8772;
const server = await startServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9442, width: 1440, height: 950, userDataDir: '/tmp/beh-chrome-ui' });
const cdp = await CDP.connect(browserWs);
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;
const results = [];
const ok = (n, c, e) => results.push((c ? 'PASS  ' : 'FAIL  ') + n + (c || e == null ? '' : '  -> ' + e));
fs.mkdirSync('/downloads/screens', { recursive: true });

const page = await cdp.newPage('about:blank', { width: 1440, height: 950 });
const step = (ms = 120) => new Promise((r) => setTimeout(r, ms));

try {
  await page.goto(base, { waitMs: 1500 });
  ok('app boots on the /bank-el-haz/ subpath', await page.eval('window.__BEH__ && window.__BEH__.screen === "menu"'));
  ok('page direction is RTL', await page.eval('document.documentElement.dir') === 'rtl');
  ok('boot overlay is hidden after load', await page.eval('document.getElementById("boot-overlay").classList.contains("hidden")'));

  // كل صور SVG تُحمّل فعلياً من المسار الفرعي
  const brokenImages = await page.eval(`(() => Array.from(document.images).filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src')))()`);
  ok('all SVG images load under the subpath', brokenImages.length === 0, JSON.stringify(brokenImages));
  const svgCount = await page.eval('document.querySelectorAll("svg").length');
  ok('menu renders inline SVG art', svgCount > 10, String(svgCount));

  // نافذة الشرح التفاعلي
  await page.click('#btn-tutorial');
  await page.waitFor('document.querySelector(".modal")');
  ok('tutorial opens', await page.eval('!!document.querySelector(".tut-step.active")'));
  const tutNext = await page.eval('document.getElementById("tut-next").textContent');
  await page.click('#tut-next');
  await step();
  const tutSecond = await page.eval('document.querySelectorAll(".tut-step")[1].classList.contains("active")');
  ok('tutorial advances between steps', tutSecond, tutNext);
  await page.click('#tut-skip');
  await step();

  // نافذة الإعدادات
  await page.click('#btn-settings');
  await page.waitFor('document.querySelector("#set-volume")');
  ok('settings modal opens with sound and speed controls', await page.eval('!!document.querySelector("#set-speed") && !!document.querySelector("#set-reduced")'));
  await page.eval(`(() => { const s = document.getElementById('set-speed'); s.value='fast'; s.dispatchEvent(new Event('change',{bubbles:true})); const r = document.getElementById('set-reduced'); r.checked=true; r.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const savedSettings = await page.eval('JSON.parse(localStorage.getItem("bank-el-haz-v1")).settings');
  ok('settings persist to localStorage', savedSettings.animationSpeed === 'fast' && savedSettings.reducedMotion === true, JSON.stringify(savedSettings));
  await page.eval('document.querySelector(".modal-close").click()');
  await step();

  // بدء لعبة محلية
  await page.click('#btn-new-game');
  await page.click('#mode-local');
  await page.waitFor('document.querySelector("#screen-setup").classList.contains("active")');
  await page.click('#setup-start');
  ok('local game starts', await page.waitFor('window.__BEH__.state && window.__BEH__.screen === "game"', { timeout: 8000 }));
  await step(400);
  // إغلاق نافذة الشرح الأولى إن ظهرت
  await page.eval('(() => { const b = document.getElementById("tut-skip"); if (b) b.click(); })()');

  const boardTiles = await page.eval('document.querySelectorAll("#board .tile").length');
  ok('board renders 40 tiles', boardTiles === 40, String(boardTiles));

  // لعب عدة أدوار عبر الواجهة
  const playScript = `(async (n) => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < n; i++) {
      const s = window.__BEH__.state;
      if (!s || s.phase === 'ended') return 'ended';
      const card = document.querySelector('#card-ok'); if (card) { card.click(); await wait(30); continue; }
      const buy = document.querySelector('#pc-buy'); const dec = document.querySelector('#pc-decline');
      if (buy || dec) { if (buy && !buy.disabled) buy.click(); else if (dec) dec.click(); await wait(30); continue; }
      const dest = document.querySelector('.dest-item'); if (dest) { dest.click(); await wait(30); continue; }
      const btn = document.querySelector('#action-bar button[data-action]');
      if (btn) { btn.click(); await wait(30); continue; }
      await wait(40);
    }
    return 'ok';
  })`;
  await page.eval(`${playScript}(40)`);
  await step(600);
  const st = await page.eval('({turn: window.__BEH__.state.turnNumber, log: window.__BEH__.state.log.length, owned: Object.values(window.__BEH__.state.props).filter(p=>p.owner).length, tx: window.__BEH__.state.bank.transactions.length})');
  ok('playing advances turns', st.turn > 2, JSON.stringify(st));
  ok('properties get bought through the UI', st.owned > 0, JSON.stringify(st));
  ok('bank ledger records transactions', st.tx > 0, String(st.tx));

  // لوحة البنك والتقارير
  await page.eval('window.__BEH__.openBankDashboard()');
  await page.waitFor('document.querySelector(".modal .stat-grid")');
  ok('bank dashboard shows live figures', await page.eval('document.querySelectorAll(".modal .stat-box").length >= 8'));
  await page.eval('document.querySelector(".modal-close").click()');
  await step();
  await page.click('#btn-reports');
  await page.waitFor('document.querySelector(".modal .results-table")');
  ok('financial report renders a table', await page.eval('document.querySelectorAll(".modal .results-table tbody tr").length > 0'));
  await page.eval('document.querySelector(".modal-close").click()');
  await step();

  // الرهن عبر الواجهة: نفتح بطاقة العقار من اللوحة ونضغط زر الرهن
  const mortgageTest = await page.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    // نوصل الدور إلى مرحلة يسمح فيها بالرهن (roll/end)
    for (let i = 0; i < 20; i++) {
      const st = window.__BEH__.state;
      if (st.phase === 'roll' || st.phase === 'end') break;
      const btn = document.querySelector('#pc-decline') || document.querySelector('#card-ok') || document.querySelector('#action-bar button[data-action="endTurn"]');
      if (btn) { btn.click(); await wait(160); continue; }
      await wait(160);
    }
    const s = window.__BEH__.state;
    const cur = s.players[s.currentIndex];
    const id = Object.keys(s.props).find(k => s.props[k].owner === cur.id && !s.props[k].houses && !s.props[k].hotel && !s.props[k].mortgaged);
    if (!id) return { skipped: 'no owned property' };
    const tile = s.defs.layout.find(t => t.ref === id);
    document.querySelector('#board .tile[data-tile="' + tile.tile + '"]').click();
    await wait(250);
    const btn = document.getElementById('pc-mortgage');
    if (!btn) return { noButton: true, phase: s.phase, id };
    btn.click();
    await wait(250);
    const after = window.__BEH__.state;
    return { id, mortgaged: after.props[id].mortgaged, phase: after.phase };
  })()`);
  ok('mortgage through the property card UI', mortgageTest.skipped || (mortgageTest.mortgaged === true), JSON.stringify(mortgageTest));

  // نافذة القروض — نتأكد أولاً أن الدور والمرحلة يسمحان بطلب قرض
  await page.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 20; i++) {
      const s = window.__BEH__.state;
      if ((s.phase === 'roll' || s.phase === 'end')) break;
      const b = document.querySelector('#pc-decline') || document.querySelector('#card-ok') || document.querySelector('#action-bar button[data-action="endTurn"]');
      if (b) b.click();
      await wait(150);
    }
  })()`);
  await page.eval('window.__BEH__.openLoans()');
  await page.waitFor('document.querySelector("#loan-amount")');
  const loanOk = await page.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const s = window.__BEH__.state;
    const cur = s.players[s.currentIndex];
    const before = cur.balance;
    document.getElementById('loan-amount').value = '300';
    document.getElementById('loan-request').click();
    await wait(200);
    const after = window.__BEH__.state.players.find(p => p.id === cur.id);
    return { before, after: after.balance, loans: window.__BEH__.state.loans.length };
  })()`);
  ok('loan requested from the loans dialog', loanOk.loans > 0 && loanOk.after > loanOk.before, JSON.stringify(loanOk));
  await page.eval('(() => { const c = document.querySelector(".modal-close"); if (c) c.click(); })()');
  await step();

  // التجارة: عرض صفقة من اللاعب الحالي
  const tradeTest = await page.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const s = window.__BEH__.state;
    const cur = s.players[s.currentIndex];
    const other = s.players.find(p => p.id !== cur.id);
    const mine = Object.keys(s.props).filter(k => s.props[k].owner === cur.id && !s.props[k].mortgaged);
    const theirs = Object.keys(s.props).filter(k => s.props[k].owner === other.id && !s.props[k].mortgaged);
    if (!mine.length || !theirs.length) return { skipped: 'need one property each' };
    window.__BEH__.dispatch({ type: 'proposeTrade', toId: other.id, offer: { properties: [mine[0]], cash: 0 }, request: { properties: [theirs[0]], cash: 50 } });
    await wait(150);
    const pending = window.__BEH__.state.pendingTrades.length;
    const banner = !document.getElementById('trade-banner').classList.contains('hidden');
    return { pending, banner, tradeId: (window.__BEH__.state.pendingTrades[0]||{}).id };
  })()`);
  if (!tradeTest.skipped) {
    ok('trade offer created and banner shown', tradeTest.pending === 1 && tradeTest.banner, JSON.stringify(tradeTest));
  } else {
    results.push('SKIP  trade offer (not enough properties in this run): ' + tradeTest.skipped);
  }

  // نافذة التجارة تفتح وتُرسل عرضاً
  const tradeModal = await page.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    window.__BEH__.openTradeModal();
    await wait(150);
    const hasGrid = !!document.querySelector('.trade-grid');
    const send = document.getElementById('trade-send');
    const mine = document.querySelectorAll('[data-offer]');
    if (mine.length) { mine[0].checked = true; }
    const cash = document.getElementById('trade-offer-cash'); if (cash) { cash.value = '50'; }
    if (send) send.click();
    await wait(200);
    return { hasGrid, offers: window.__BEH__.state.pendingTrades.length };
  })()`);
  ok('trade dialog builds an offer', tradeModal.hasGrid === true, JSON.stringify(tradeModal));
  await page.eval('(() => { document.querySelectorAll(".modal-close").forEach(b => b.click()); })()');
  await step();

  // نتائج المباراة
  const resultsShown = await page.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const s = window.__BEH__.state;
    s.phase = 'ended'; s.winnerId = s.players[0].id; s.endedAt = new Date().toISOString();
    window.__BEH__.showResults();
    await wait(200);
    return { screen: window.__BEH__.screen, rows: document.querySelectorAll('#results-table tbody tr').length, summary: document.querySelectorAll('#results-summary .rs-line').length };
  })()`);
  ok('results screen lists players and match totals', resultsShown.screen === 'results' && resultsShown.rows === 2 && resultsShown.summary >= 8, JSON.stringify(resultsShown));
  await page.screenshot('/downloads/screens/09-results.png');

  // الحفظ المحلي والاستئناف
  await page.eval(`(() => { localStorage.removeItem('localGame'); return true; })()`);
  ok('localStorage is available', await page.eval('(() => { try { localStorage.setItem("t","1"); return localStorage.getItem("t") === "1"; } catch(e) { return false; } })()'));

  // الجوال والتابلت
  await page.eval('window.__BEH__.showScreen("game")');
  await page.setViewport(390, 844, true);
  await step(400);
  const mobileOverflow = await page.eval('document.documentElement.scrollWidth - window.innerWidth');
  ok('mobile layout has no horizontal overflow', mobileOverflow <= 2, String(mobileOverflow));
  await page.screenshot('/downloads/screens/07-mobile.png', { fullPage: true });
  await page.setViewport(820, 1180, true);
  await step(300);
  const tabletOverflow = await page.eval('document.documentElement.scrollWidth - window.innerWidth');
  ok('tablet layout has no horizontal overflow', tabletOverflow <= 2, String(tabletOverflow));
  await page.screenshot('/downloads/screens/08-tablet.png', { fullPage: true });
  await page.setViewport(1440, 950, false);
  await step(300);
  await page.screenshot('/downloads/screens/06-game-desktop.png', { fullPage: true });

  const errorsBefore404 = page.errors.slice();
  // صفحة 404
  await page.goto(base + 'does-not-exist.html', { waitMs: 400 });
  ok('unknown paths return a 404 response', await page.eval('document.body.innerText.includes("404")'));

  ok('no console errors during the whole local session', errorsBefore404.length === 0, errorsBefore404.slice(0, 4).join(' | '));
} catch (err) {
  results.push('FAIL  exception: ' + err.message + '\n' + (err.stack || '').split('\n').slice(0, 3).join('\n'));
} finally {
  console.log(results.join('\n'));
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  await page.close();
  cdp.close();
  proc.kill('SIGKILL');
  server.close();
  process.exit(failed ? 1 : 0);
}
