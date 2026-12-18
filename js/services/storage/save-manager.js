// حفظ واستعادة تقدم اللعبة (لقطات حالة) — محلياً وللأونلاين
import { Storage } from './local-storage.js';
import { validateSnapshot, SNAPSHOT_VERSION, isNewerSnapshot } from '../../multiplayer/synchronization.js';

const SAVE_KEY = 'localGame';
const ONLINE_KEY = 'onlineSnapshot';
const VERSION = 2;

export const SaveManager = {
  save(state) {
    if (!state) return false;
    try {
      const snapshot = {
        version: VERSION,
        savedAt: new Date().toISOString(),
        mode: state.mode,
        state
      };
      return Storage.set(SAVE_KEY, snapshot);
    } catch (e) {
      return false;
    }
  },

  load() {
    const snap = Storage.get(SAVE_KEY);
    if (!snap || (snap.version !== VERSION && snap.version !== 1) || !snap.state) return null;
    if (!SaveManager.validate(snap.state)) return null;
    return snap;
  },

  validate(state) {
    if (!state || !Array.isArray(state.players) || !state.props || !state.defs) return false;
    if (!Array.isArray(state.defs.layout) || state.defs.layout.length !== 40) return false;
    if (!state.players.length || state.players.length > 4) return false;
    if (typeof state.currentIndex !== 'number' || state.currentIndex < 0 || state.currentIndex >= state.players.length) return false;
    if (!['roll', 'buy', 'moveChoice', 'end', 'ended'].includes(state.phase)) return false;
    if (typeof state.players[0].balance !== 'number') return false;
    return true;
  },

  has() {
    return !!SaveManager.load();
  },

  clear() {
    Storage.remove(SAVE_KEY);
  },

  summary() {
    const snap = SaveManager.load();
    if (!snap) return null;
    return {
      savedAt: snap.savedAt,
      players: snap.state.players.map((p) => p.name),
      turn: snap.state.turnNumber,
      ended: snap.state.phase === 'ended'
    };
  },

  // لقطات الأونلاين: لا تُستخدم إلا إذا كانت أحدث من المخزنة (منع اللقطات القديمة)
  saveOnlineSnapshot(snapshot) {
    if (!snapshot) return false;
    const check = validateSnapshot(snapshot);
    if (!check.ok) return false;
    const current = SaveManager.loadOnlineSnapshot();
    if (current && !isNewerSnapshot(snapshot, current)) return false;
    Storage.set(ONLINE_KEY, { version: SNAPSHOT_VERSION, savedAt: new Date().toISOString(), snapshot });
    return true;
  },

  loadOnlineSnapshot() {
    const stored = Storage.get(ONLINE_KEY);
    if (!stored || !stored.snapshot) return null;
    const check = validateSnapshot(stored.snapshot);
    if (!check.ok) return null;
    return stored.snapshot;
  },

  clearOnlineSnapshot() {
    Storage.remove(ONLINE_KEY);
  }
};
