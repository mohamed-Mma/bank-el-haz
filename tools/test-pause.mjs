// اختبار التوقف الآمن: إغلاق المضيف دون لقطة حالة موثوقة عند العميل
import { startServer } from './serve.mjs';
import { launchChrome, CDP } from './browser.mjs';

const PORT = 8782;
const server = await startServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9452, userDataDir: '/tmp/beh-chrome-pause2' });
const cdp = await CDP.connect(browserWs);
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;
const results = [];
const ok = (n, c, e) => { const line = (c ? 'PASS  ' : 'FAIL  ') + n + (c || e == null ? '' : '  -> ' + e); results.push(line); console.log(line); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const host = await cdp.newPage('about:blank', { width: 1200, height: 900, contextId: await cdp.newContext() });
const guest = await cdp.newPage('about:blank', { width: 1200, height: 900, contextId: await cdp.newContext() });

try {
  await host.goto(base, { waitMs: 1400 });
  await guest.goto(base, { waitMs: 1200 });
  await host.click('#btn-new-game'); await host.click('#mode-online');
  await host.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await host.click('#create-go');
  const created = await host.waitFor('/^[A-Z0-9]{4}$/.test(document.getElementById("lobby-code").textContent.trim())', { timeout: 25000 });
  const code = (await host.text('#lobby-code')).trim();
  ok('room created for the pause test', created, code);

  await guest.click('#btn-new-game'); await guest.click('#mode-online');
  await guest.waitFor('document.querySelector("#screen-create").classList.contains("active")');
  await guest.eval(`(() => { const c=document.getElementById('join-code'); c.value=${JSON.stringify(code)}; c.dispatchEvent(new Event('input',{bubbles:true})); const n=document.getElementById('join-name'); n.value='منى'; n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await guest.click('#join-go');
  let joined = await guest.waitFor('window.__BEH__ && window.__BEH__.myPlayerId', { timeout: 22000 });
  if (!joined) { await guest.click('#join-go'); joined = await guest.waitFor('window.__BEH__ && window.__BEH__.myPlayerId', { timeout: 22000 }); }
  ok('guest joined the room', joined, await guest.text('#join-status'));

  await host.waitFor('document.querySelectorAll("#lobby-players .lobby-player").length === 2', { timeout: 15000 });
  await guest.click('#lobby-ready');
  await wait(500);
  await host.click('#lobby-start');
  await wait(400);
  await host.eval('(() => { const b = document.getElementById("cf-yes"); if (b) b.click(); })()');
  const inGame = await guest.waitFor('window.__BEH__.state', { timeout: 20000 });
  ok('game started for both sides', inGame);

  await guest.eval('window.__BEH__.client.lastSnapshot = null; window.__BEH__.client.pendingMigration = null; window.__BEH__.client.lastRoster = [];');
  const turnBefore = await guest.eval('window.__BEH__.state.turnNumber');
  await host.close();

  const paused = await guest.waitFor('!document.getElementById("pause-overlay").classList.contains("hidden")', { timeout: 50000 });
  const reason = await guest.eval('document.getElementById("pause-reason").textContent');
  ok('game pauses with an explanation when safe migration is impossible', paused && reason.length > 10, reason);
  ok('the paused game keeps its state', await guest.eval('window.__BEH__.state.turnNumber') === turnBefore);
  const before = await guest.eval('JSON.stringify(window.__BEH__.state.players.map(p=>p.balance))');
  await guest.eval('window.__BEH__.dispatch({ type: "roll" })');
  await wait(800);
  const after = await guest.eval('JSON.stringify(window.__BEH__.state.players.map(p=>p.balance))');
  ok('actions are rejected while paused', before === after && await guest.eval('window.__BEH__.paused === true'));
  await guest.screenshot('/downloads/screens/11-paused.png');
  const appErrors = guest.errors.filter((e) => !/Could not connect to peer|peer-unavailable|WebSocket/i.test(e));
  ok('no application console errors on the paused client', appErrors.length === 0, appErrors.slice(0, 3).join(' | '));
} catch (err) {
  ok('pause test completed', false, err.message);
} finally {
  const failed = results.filter((r) => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  try { await guest.close(); } catch (e) {}
  cdp.close(); proc.kill('SIGKILL'); server.close();
  process.exit(failed ? 1 : 0);
}
