// اختبار الأونلاين: سياقا متصفح منفصلان (مضيف + ضيف) عبر PeerJS الحقيقي
import fs from 'fs';
import { startServer } from './serve.mjs';
import { launchChrome, CDP } from './browser.mjs';

const PORT = 8780;
const server = await startServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9450, userDataDir: '/tmp/beh-chrome-online' });
const cdp = await CDP.connect(browserWs);
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;
const LOG = '/tmp/online-results.log';
fs.writeFileSync(LOG, '');
const results = [];
function emit(line) { results.push(line); fs.appendFileSync(LOG, line + '\n'); console.log(line); }
const ok = (n, c, e) => emit((c ? 'PASS  ' : 'FAIL  ') + n + (c || e == null ? '' : '  -> ' + e));
const skip = (n, why) => emit('SKIP  ' + n + '  -> ' + why);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const codeReady = '/^[A-Z0-9]{6}$/.test(document.getElementById("lobby-code").textContent.trim())';

const host = await cdp.newPage('about:blank', { width: 1400, height: 950, contextId: await cdp.newContext() });
const guest = await cdp.newPage('about:blank', { width: 1400, height: 950, contextId: await cdp.newContext() });
const third = await cdp.newPage('about:blank', { width: 1200, height: 900, contextId: await cdp.newContext() });

const playScript = `(async (n) => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < n; i++) {
    const s = window.__BEH__.state;
    if (!s || s.phase === 'ended') return 'ended';
    const card = document.querySelector('#card-ok'); if (card) { card.click(); await wait(40); continue; }
    const buy = document.querySelector('#pc-buy'); const dec = document.querySelector('#pc-decline');
    if (buy || dec) { if (buy && !buy.disabled) buy.click(); else if (dec) dec.click(); await wait(40); continue; }
    const dest = document.querySelector('.dest-item'); if (dest) { dest.click(); await wait(40); continue; }
    const btn = document.querySelector('#action-bar button[data-action]');
    if (btn) { btn.click(); await wait(40); continue; }
    await wait(60);
  }
  return 'ok';
})`;

try {
  await host.goto(base, { waitMs: 1400 });
  await guest.goto(base, { waitMs: 1200 });
  await third.goto(base, { waitMs: 1000 });
  ok('PeerJS library loads from the CDN', await host.eval('typeof window.Peer === "function"'));

  await host.click('#btn-new-game');
  await host.click('#mode-online');
  await host.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await host.eval(`(() => { const el = document.getElementById('create-name'); el.value='محمد'; el.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await host.click('#create-go');
  const created = await host.waitFor(codeReady, { timeout: 30000 });
  const code = (await host.text('#lobby-code')).trim();
  ok('host creates a room with a 6-character code', created && /^[A-Z0-9]{6}$/.test(code), 'code=' + code);
  if (!created) throw new Error('room not created: ' + (await host.text('#create-status')));

  await guest.click('#btn-new-game');
  await guest.click('#mode-online');
  await guest.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await guest.eval(`(() => { const c=document.getElementById('join-code'); c.value=${JSON.stringify(code)}; c.dispatchEvent(new Event('input',{bubbles:true})); const n=document.getElementById('join-name'); n.value='سارة'; n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await guest.click('#join-go');
  let joined = await guest.waitFor('window.__BEH__ && window.__BEH__.myPlayerId', { timeout: 20000 });
  for (let attempt = 0; attempt < 2 && !joined; attempt++) {
    await guest.click('#join-go');
    joined = await guest.waitFor('window.__BEH__ && window.__BEH__.myPlayerId', { timeout: 20000 });
  }
  ok('guest joins the room', joined, await guest.text('#join-status') + ' | errors: ' + JSON.stringify(guest.errors.slice(0, 2)));
  ok('host lobby shows both players', await host.waitFor('document.querySelectorAll("#lobby-players .lobby-player").length === 2', { timeout: 20000 }));
  await guest.click('#lobby-ready');
  await wait(600);
  const readyShown = await host.eval('Array.from(document.querySelectorAll("#lobby-players .lp-ready")).map(e=>e.textContent).join(",")');
  ok('host sees the guest ready state', /جاهز/.test(readyShown), readyShown);

  await host.click('#lobby-start');
  const hostInGame = await host.waitFor('document.querySelector("#screen-game").classList.contains("active")', { timeout: 20000 });
  const guestInGame = await guest.waitFor('document.querySelector("#screen-game").classList.contains("active")', { timeout: 20000 });
  ok('host enters the game', hostInGame);
  ok('guest receives the start state', guestInGame);
  const guestId = await guest.eval('window.__BEH__.myPlayerId');
  ok('host owns the first turn', await host.eval('window.__BEH__.state.players[window.__BEH__.state.currentIndex].id') === 'host');

  const beforeIllegal = await guest.eval('window.__BEH__.state.turnNumber');
  await guest.eval('window.__BEH__.dispatch({type:"roll"})');
  await wait(900);
  const afterIllegal = await guest.eval('window.__BEH__.state.turnNumber');
  ok('client cannot act out of turn', beforeIllegal === afterIllegal, `${beforeIllegal} -> ${afterIllegal}`);

  const pump = async (n = 1) => { await host.eval(`${playScript}(${n})`); await guest.eval(`${playScript}(${n})`); await wait(140); };
  for (let i = 0; i < 14; i++) await pump(2);
  await wait(900);
  const hTurn = await host.eval('window.__BEH__.state.turnNumber');
  const gTurn = await guest.eval('window.__BEH__.state.turnNumber');
  ok('guest state is synchronised with the host', hTurn === gTurn, `host=${hTurn} guest=${gTurn}`);
  const hBal = await host.eval('JSON.stringify(window.__BEH__.state.players.map(p=>p.balance))');
  const gBal = await guest.eval('JSON.stringify(window.__BEH__.state.players.map(p=>p.balance))');
  ok('balances are synchronised', hBal === gBal, `${hBal} vs ${gBal}`);
  const hOwned = await host.eval('Object.values(window.__BEH__.state.props).filter(p=>p.owner).length');
  ok('property ownership is synchronised', hOwned === await guest.eval('Object.values(window.__BEH__.state.props).filter(p=>p.owner).length'), String(hOwned));

  // انتظر حتى يصبح دور المضيف في مرحلة تسمح بالرهن
  const hostCanMortgage = async () => host.eval(`(() => {
    const s = window.__BEH__.state;
    if (!s) return false;
    if (s.players[s.currentIndex].id !== 'host') return false;
    if (s.phase !== 'roll' && s.phase !== 'end') return false;
    return Object.keys(s.props).some(k => s.props[k].owner === 'host' && !s.props[k].houses && !s.props[k].hotel && !s.props[k].mortgaged);
  })()`);
  let readyToMortgage = false;
  for (let i = 0; i < 24 && !readyToMortgage; i++) { readyToMortgage = await hostCanMortgage(); if (!readyToMortgage) await pump(2); }
  if (readyToMortgage) {
    const mortgageSync = await host.eval(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const s = window.__BEH__.state;
      const id = Object.keys(s.props).find(k => s.props[k].owner === 'host' && !s.props[k].houses && !s.props[k].hotel && !s.props[k].mortgaged);
      window.__BEH__.dispatch({ type: 'mortgage', propertyId: id });
      await wait(1200);
      return { id, host: window.__BEH__.state.props[id].mortgaged };
    })()`);
    const guestMortgaged = await guest.eval(`window.__BEH__.state.props[${JSON.stringify(mortgageSync.id)}].mortgaged`);
    ok('mortgage action synchronises to the guest', mortgageSync.host === true && guestMortgaged === true, JSON.stringify({ host: mortgageSync.host, guest: guestMortgaged }));
  } else {
    skip('mortgage action synchronises to the guest', 'host never got a turn with a free property');
  }

  // انتظر حتى يملك كل لاعب عقاراً قابلاً للتداول
  const bothOwnFree = async () => host.eval(`(() => {
    const s = window.__BEH__.state;
    if (!s) return false;
    const owners = new Set(Object.values(s.props).filter(p => p.owner && !p.mortgaged && !p.houses && !p.hotel).map(p => p.owner));
    return owners.size >= 2;
  })()`);
  let tradeReady = false;
  for (let i = 0; i < 26 && !tradeReady; i++) { tradeReady = await bothOwnFree(); if (!tradeReady) await pump(2); }
  const hostTurnReady = async () => host.eval(`(() => {
    const s = window.__BEH__.state;
    return !!s && s.players[s.currentIndex].id === 'host' && (s.phase === 'roll' || s.phase === 'end');
  })()`);
  for (let i = 0; i < 16 && tradeReady; i++) { if (await hostTurnReady()) break; await pump(1); }
  if (tradeReady) {
    const tradeSetup = await host.eval(`(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const s = window.__BEH__.state;
      const mine = Object.keys(s.props).filter(k => s.props[k].owner === 'host' && !s.props[k].mortgaged && !s.props[k].houses && !s.props[k].hotel);
      const theirs = Object.keys(s.props).filter(k => s.props[k].owner && s.props[k].owner !== 'host' && !s.props[k].mortgaged && !s.props[k].houses && !s.props[k].hotel);
      if (!mine.length || !theirs.length) return { skipped: 'need one property each' };
      const other = s.props[theirs[0]].owner;
      window.__BEH__.dispatch({ type: 'proposeTrade', toId: other, offer: { properties: [mine[0]], cash: 0 }, request: { properties: [theirs[0]], cash: 50 } });
      await wait(1200);
      return { mine: mine[0], theirs: theirs[0], other, pending: window.__BEH__.state.pendingTrades.length };
    })()`);
    if (tradeSetup.skipped) skip('trade offer reaches the guest', tradeSetup.skipped);
    else {
      const guestBanner = await guest.eval('!document.getElementById("trade-banner").classList.contains("hidden")');
      ok('trade offer reaches the guest', guestBanner && tradeSetup.pending === 1, JSON.stringify(tradeSetup));
      const accepted = await guest.eval(`(async () => {
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const btn = document.querySelector('[data-trade-accept]');
        if (!btn) return false;
        btn.click(); await wait(1400); return true;
      })()`);
      await wait(600);
      const hostOwner = await host.eval(`window.__BEH__.state.props[${JSON.stringify(tradeSetup.theirs)}].owner`);
      const guestOwner = await guest.eval(`window.__BEH__.state.props[${JSON.stringify(tradeSetup.mine)}].owner`);
      ok('guest can accept the trade and ownership transfers', accepted && hostOwner === 'host' && guestOwner === guestId, JSON.stringify({ hostOwner, guestOwner }));
    }
  } else {
    skip('trade offer reaches the guest', 'players never owned tradable properties');
  }

  // انتظر دور الضيف لاختبار تكرار الرسائل
  const guestTurnReady = async () => guest.eval(`(() => {
    const s = window.__BEH__.state;
    return !!s && s.players[s.currentIndex].id === window.__BEH__.myPlayerId && s.phase === 'roll';
  })()`);
  for (let i = 0; i < 20; i++) { if (await guestTurnReady()) break; await pump(1); }

  const dup = await guest.eval(`(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const s = window.__BEH__.state;
    if (s.players[s.currentIndex].id !== window.__BEH__.myPlayerId) return { skipped: 'not my turn' };
    if (s.phase !== 'roll') return { skipped: 'phase ' + s.phase };
    const before = window.__BEH__.state.log.filter(l => l.kind === 'dice').length;
    const msg = {
      type: 'ACTION', id: 'dup-message-1', senderId: window.__BEH__.myPlayerId,
      gameId: window.__BEH__.client.gameId, ts: Date.now(), v: 2,
      payload: { action: { type: 'roll' }, actionId: 'dup-action-1', seq: 9001 }
    };
    window.__BEH__.client.conn.send(msg);
    window.__BEH__.client.conn.send(msg);
    await wait(1400);
    const after = window.__BEH__.state.log.filter(l => l.kind === 'dice').length;
    return { before, after };
  })()`);
  if (dup.skipped) skip('duplicate message is executed once', dup.skipped);
  else ok('duplicate message is executed once', dup.after - dup.before === 1, JSON.stringify(dup));

  const turnBeforeDrop = await host.eval('window.__BEH__.state.turnNumber');
  await guest.eval('window.__BEH__.client.conn.close()');
  const reconnected = await guest.waitFor('window.__BEH__.client && window.__BEH__.client.connected === true', { timeout: 30000 });
  await wait(1200);
  const guestTurnAfter = await guest.eval('window.__BEH__.state ? window.__BEH__.state.turnNumber : -1');
  ok('client reconnects automatically after a dropped connection', reconnected, String(reconnected));
  ok('state is resynchronised after reconnecting', guestTurnAfter >= turnBeforeDrop, `${turnBeforeDrop} -> ${guestTurnAfter}`);

  await host.eval('window.__BEH__.App.host.setLocked(true)');
  await wait(500);
  await third.click('#btn-new-game');
  await third.click('#mode-online');
  await third.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await third.eval(`(() => { const c=document.getElementById('join-code'); c.value=${JSON.stringify(code)}; c.dispatchEvent(new Event('input',{bubbles:true})); const n=document.getElementById('join-name'); n.value='خالد'; n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await third.click('#join-go');
  await wait(5000);
  const lockMsg = await third.text('#join-status');
  ok('a room in progress rejects a new player with a clear message', /مقفل|أقفل|بدأت|تعذّر|انتهت|حدث خطأ/.test(lockMsg || ''), lockMsg);

  await third.eval(`(() => { const c=document.getElementById('join-code'); c.value='ZZZZ'; c.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await third.click('#join-go');
  await wait(7000);
  const invalidMsg = await third.text('#join-status');
  ok('an unknown room code shows a clear message', /غير موجود|تعذّر|انتهت|لم يتم|حدث خطأ/.test(invalidMsg || ''), invalidMsg);

  ok('no console errors on the guest page', guest.errors.length === 0, guest.errors.slice(0, 3).join(' | '));
  ok('no console errors on the host page', host.errors.length === 0, host.errors.slice(0, 3).join(' | '));
  await host.screenshot('/downloads/screens/12-online-host.png');
  await guest.screenshot('/downloads/screens/13-online-guest.png');
} catch (err) {
  emit('FAIL  exception: ' + err.message);
} finally {
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  const passed = results.filter((r) => r.startsWith('PASS')).length;
  console.log(`\n${passed} passed, ${failed} failed`);
  try { await host.close(); } catch (e) {}
  try { await guest.close(); } catch (e) {}
  try { await third.close(); } catch (e) {}
  cdp.close();
  proc.kill('SIGKILL');
  server.close();
  process.exit(failed ? 1 : 0);
}
