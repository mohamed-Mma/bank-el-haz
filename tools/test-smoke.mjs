import { startServer } from './serve.mjs';
import { launchChrome, CDP } from './browser.mjs';

const PORT = 8771;
const server = await startServer(PORT);
const { proc, browserWs } = await launchChrome({ port: 9441 });
const cdp = await CDP.connect(browserWs);
const page = await cdp.newPage('about:blank', { width: 1440, height: 1000 });
const base = `http://127.0.0.1:${PORT}/bank-el-haz/`;

try {
  await page.goto(base + 'index.html', { waitMs: 1500 });
  const title = await page.eval('document.title');
  console.log('title:', title);
  const hasLogo = await page.eval('!!document.querySelector("#menu-logo svg")');
  console.log('logo rendered:', hasLogo);
  const screen = await page.eval('window.__BEH__ ? window.__BEH__.screen : "no-hook"');
  console.log('screen:', screen);
  await page.screenshot('/downloads/screens/01-menu.png');
  console.log('console errors:', JSON.stringify(page.errors, null, 1));
} finally {
  await page.close();
  cdp.close();
  proc.kill('SIGKILL');
  server.close();
}
