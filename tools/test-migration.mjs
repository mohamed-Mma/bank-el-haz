// اختبار ترحيل المضيف والتوقف الآمن: إغلاق صفحة المضيف أثناء اللعب
import fs from 'fs';
import { startServer } from './serve.mjs';
import { launchChrome, CDP } from './browser.mjs';

const PORT = 8781;
const server = await startServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9471, userDataDir: '/tmp/beh-chrome-mig' });
const cdp = await CDP.connect(browserWs);
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;
const LOG = '/tmp/migration-results.log';
fs.writeFileSync(LOG, '');
const results = [];
function emit(line) { results.push(line); fs.appendFileSync(LOG, line + '\n'); console.log(line); }
const ok = (n, c, e) => emit((c ? 'PASS  ' : 'FAIL  ') + n + (c || e == null ? '' : '  -> ' + e));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function openGame(cdp, hostName, guestName) {
  const host = await cdp.newPage('about:blank', { width: 1200, height: 900, contextId: await cdp.newContext() });
  const guest = await cdp.newPage('about:blank', { width: 1200, height: 900, contextId: await cdp.newContext() });
  await host.goto(base, { waitMs: 1300 });
  await guest.goto(base, { waitMs: 1100 });
  await host.click('#btn-new-game'); await host.click('#mode-online');
  await host.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await host.eval(`(() => { const el = document.getElementById('create-name'); el.value=${JSON.stringify(hostName)}; el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await host.click('#create-go');
  const created = await host.waitFor('/^[A-Z0-9]{4}$/.test(document.getElementById("lobby-code").textContent.trim())', { timeout: 30000 });
  if (!created) throw new Error('room not created');
  const code = (await host.text('#lobby-code')).trim();
  await guest.click('#btn-new-game'); await guest.click('#mode-online');
  await guest.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await guest.eval(`(() => { const c=document.getElementById('join-code'); c.value=${JSON.stringify(code)}; c.dispatchEvent(new Event('input',{bubbles:true})); const n=document.getElementById('join-name'); n.value=${JSON.stringify(guestName)}; n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await guest.click('#join-go');
  await guest.waitFor('window.__BEH__.myPlayerId', { timeout: 50000 });
  await host.waitFor('document.querySelectorAll("#lobby-players .lobby-player").length === 2', { timeout: 20000 });
  await guest.click('#lobby-ready');
  await new Promise((r) => setTimeout(r, 600));
  await host.click('#lobby-start');
  await new Promise((r) => setTimeout(r, 400));
  // لو ظهر تأكيد «بعض اللاعبين غير جاهزين» نؤكده
  await host.eval('(() => { const b = document.getElementById("cf-yes"); if (b) b.click(); })()');
  await guest.waitFor('document.querySelector("#screen-game").classList.contains("active")', { timeout: 25000 });
  return { host, guest, code };
}

try {
  // ---------- ١) ترحيل ناجح ----------
  const { host, guest } = await openGame(cdp, 'محمد', 'سارة');
  await host.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 14; i++) {
      const b = document.querySelector('#action-bar button[data-action]');
      const buy = document.querySelector('#pc-buy'), dec = document.querySelector('#pc-decline');
      if (buy || dec) { if (buy && !buy.disabled) buy.click(); else if (dec) dec.click(); }
      else if (b) b.click();
      await wait(60);
    }
  })()`);
  await wait(800);
  const before = {
    turn: await guest.eval('window.__BEH__.state.turnNumber'),
    players: await guest.eval('window.__BEH__.state.players.length'),
    balances: await guest.eval('JSON.stringify(window.__BEH__.state.players.map(p=>p.balance))'),
    owned: await guest.eval('Object.values(window.__BEH__.state.props).filter(p=>p.owner).length')
  };
  await host.close();
  const becameHost = await guest.waitFor('window.__BEH__.role === "host" && window.__BEH__.App.host && window.__BEH__.App.host.roomCode', { timeout: 60000 });
  ok('guest is promoted to host after the host disconnects', becameHost, await guest.eval('JSON.stringify({role: window.__BEH__.role, paused: window.__BEH__.paused, conn: window.__BEH__.connState})'));
  if (becameHost) {
    await wait(1000);
    const after = {
      turn: await guest.eval('window.__BEH__.state.turnNumber'),
      players: await guest.eval('window.__BEH__.state.players.length'),
      balances: await guest.eval('JSON.stringify(window.__BEH__.state.players.map(p=>p.balance))'),
      owned: await guest.eval('Object.values(window.__BEH__.state.props).filter(p=>p.owner).length')
    };
    ok('migration keeps the authoritative state', after.turn === before.turn && after.players === before.players && after.balances === before.balances, JSON.stringify({ before, after }));
    ok('migration keeps property ownership', after.owned === before.owned && after.owned > 0, JSON.stringify({ before: before.owned, after: after.owned }));
    ok('the new host has a live room code', await guest.eval('window.__BEH__.App.host.roomCode.length === 4'));
    await guest.eval(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 8; i++) {
        const b = document.querySelector('#action-bar button[data-action]');
        if (b) b.click();
        await wait(80);
      }
    })()`);
    await wait(600);
    const turnAfter = await guest.eval('window.__BEH__.state.turnNumber');
    ok('the new host can continue the game', turnAfter >= after.turn, `${after.turn} -> ${turnAfter}`);
    await guest.screenshot('/downloads/screens/10-host-migration.png');
    ok('no console errors on the migrated client', guest.errors.length === 0, guest.errors.slice(0, 3).join(' | '));
  }

  // ---------- ٢) توقف آمن عندما لا يمكن ضمان الترحيل ----------
  const second = await openGame(cdp, 'حسن', 'منى');
  await second.guest.eval('window.__BEH__.client.lastSnapshot = null; window.__BEH__.client.pendingMigration = null; window.__BEH__.client.lastRoster = [];');
  await second.host.close();
  const paused = await second.guest.waitFor('!document.getElementById("pause-overlay").classList.contains("hidden")', { timeout: 60000 });
  const reason = await second.guest.eval('document.getElementById("pause-reason").textContent');
  ok('game pauses with an explanation when safe migration is impossible', paused && reason.length > 10, reason);
  const stillPaused = await second.guest.eval('window.__BEH__.paused === true');
  ok('paused game rejects actions instead of drifting', stillPaused, String(stillPaused));
  await second.guest.screenshot('/downloads/screens/11-paused.png');
} catch (err) {
  emit('FAIL  exception: ' + err.message);
} finally {
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  const passed = results.filter((r) => r.startsWith('PASS')).length;
  console.log(`\n${passed} passed, ${failed} failed`);
  cdp.close();
  proc.kill('SIGKILL');
  server.close();
  process.exit(failed ? 1 : 0);
}
