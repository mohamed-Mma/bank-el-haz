// إعادة الاتصال التلقائي وحفظ هوية اللاعب في الغرفة
import { APP } from '../config.js';
import { Storage } from '../services/storage/local-storage.js';

const KEY = 'onlineIdentity';

export function saveIdentity(identity) {
  Storage.set(KEY, { ...identity, savedAt: Date.now() });
}

export function loadIdentity(roomCode) {
  const id = Storage.get(KEY, null);
  if (!id) return null;
  if (roomCode && id.roomCode !== roomCode) return null;
  if (Date.now() - (id.savedAt || 0) > APP.reconnect.identityTtlMs) return null;
  return id;
}

export function clearIdentity() {
  Storage.remove(KEY);
}

export function backoffDelay(attempt) {
  const base = APP.reconnect.baseDelayMs;
  const max = APP.reconnect.maxDelayMs;
  return Math.min(max, base * Math.pow(1.7, Math.max(0, attempt - 1)));
}

export function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// محاولة إعادة الاتصال بعدد محاولات محدود، مع إبلاغ الواجهة بكل محاولة
export async function retry(fn, { attempts = APP.reconnect.attempts, onAttempt } = {}) {
  let lastError = null;
  for (let i = 1; i <= attempts; i++) {
    if (onAttempt) onAttempt(i, attempts);
    try {
      return await fn(i);
    } catch (err) {
      lastError = err;
      if (i < attempts) await wait(backoffDelay(i));
    }
  }
  throw lastError || new Error('RECONNECT_FAILED');
}
