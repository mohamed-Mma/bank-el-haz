// متحكم Chrome بسيط عبر DevTools Protocol (بدون مكتبات خارجية)
import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

export async function launchChrome({ port = 9333, width = 1440, height = 900, userDataDir = '/tmp/beh-chrome' } = {}) {
  fs.rmSync(userDataDir, { recursive: true, force: true });
  const args = [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    `--window-size=${width},${height}`,
    '--force-device-scale-factor=1',
    'about:blank'
  ];
  const proc = spawn('google-chrome', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stderr.on('data', () => {});
  let version = null;
  for (let i = 0; i < 100; i++) {
    try {
      version = await getJson(`http://127.0.0.1:${port}/json/version`);
      if (version && version.webSocketDebuggerUrl) break;
    } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!version) throw new Error('chrome did not start');
  return { proc, port, browserWs: version.webSocketDebuggerUrl };
}

export class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
  }

  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new CDP(ws);
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && cdp.pending.has(msg.id)) {
        const { resolve, reject } = cdp.pending.get(msg.id);
        cdp.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        cdp.listeners.forEach((fn) => fn(msg));
      }
    });
    return cdp;
  }

  send(method, params = {}, sessionId = null) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('timeout: ' + method));
        }
      }, 120000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); }
      });
    });
  }

  on(fn) { this.listeners.push(fn); }

  async newContext() {
    const { browserContextId } = await this.send('Target.createBrowserContext', { disposeOnDetach: false });
    return browserContextId;
  }

  async newPage(url = 'about:blank', { width = 1440, height = 900, contextId = null } = {}) {
    const params = { url };
    if (contextId) params.browserContextId = contextId;
    const { targetId } = await this.send('Target.createTarget', params);
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, sessionId, targetId);
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Log.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    return page;
  }

  close() {
    try { this.ws.close(); } catch (e) { /* ignore */ }
  }
}

export class Page {
  constructor(cdp, sessionId, targetId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.console = [];
    this.errors = [];
    cdp.on((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.console.push({ type: msg.params.type, text });
        if (msg.params.type === 'error') this.errors.push(text);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        this.errors.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        this.errors.push(msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
      }
    });
  }

  send(method, params) { return this.cdp.send(method, params, this.sessionId); }

  async goto(url, { waitMs = 400 } = {}) {
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, waitMs));
  }

  async eval(expression, { awaitPromise = true } = {}) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
      userGesture: true
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error((d.exception && d.exception.description) || d.text || 'eval failed');
    }
    return res.result.value;
  }

  async click(selector) {
    return this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return 'MISSING:' + ${JSON.stringify(selector)};
      if (el.disabled) return 'DISABLED:' + ${JSON.stringify(selector)};
      el.click();
      return 'OK';
    })()`);
  }

  async text(selector) {
    return this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      return el ? el.textContent.trim() : null;
    })()`);
  }

  async waitFor(fnExpr, { timeout = 8000, interval = 80 } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const ok = await this.eval(`(() => { try { return !!(${fnExpr}); } catch (e) { return false; } })()`);
      if (ok) return true;
      await new Promise((r) => setTimeout(r, interval));
    }
    return false;
  }

  async screenshot(filePath, { fullPage = false } = {}) {
    if (fullPage) {
      const { cssContentSize } = await this.send('Page.getLayoutMetrics');
      await this.send('Emulation.setDeviceMetricsOverride', {
        width: Math.ceil(cssContentSize.width),
        height: Math.ceil(cssContentSize.height),
        deviceScaleFactor: 1,
        mobile: false
      });
    }
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!fullPage });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
    return filePath;
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }

  async close() {
    try { await this.cdp.send('Target.closeTarget', { targetId: this.targetId }); } catch (e) { /* ignore */ }
  }
}
