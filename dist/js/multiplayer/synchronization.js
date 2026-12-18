// مزامنة الحالة: المضيف هو المصدر الوحيد للحقيقة، واللقطات مُرقّمة ومُتحقَّق منها
export const SNAPSHOT_VERSION = 2;

// قناة JSON في PeerJS لا تحمل رسالة أكبر من ~16 كيلوبايت، لذلك نرسل الحالة
// الحالية فقط مع آخر جزء من السجلات (السجل الكامل يبقى عند المضيف).
export function serializeState(state) {
  const { defs: _defs, ...rest } = state;
  const bank = rest.bank || {};
  const cardHistory = rest.cardHistory || {};
  return {
    ...rest,
    log: (rest.log || []).slice(-15),
    history: (rest.history || []).slice(-10),
    trades: (rest.trades || []).slice(-6),
    bank: { ...bank, transactions: (bank.transactions || []).slice(-10) },
    cardHistory: {
      draws: (cardHistory.draws || []).slice(-5),
      executed: (cardHistory.executed || []).slice(-5)
    },
    lastEvents: [],
    defsVersion: SNAPSHOT_VERSION
  };
}

export function hydrateState(payload, defs) {
  return { ...payload, defs };
}

// بصمة بسيطة (FNV-1a) للتحقق من تطابق اللقطات بين الطرفين
export function checksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function snapshotOf(state, seq, extra = {}) {
  const serialized = serializeState(state);
  const json = JSON.stringify(serialized);
  return {
    version: SNAPSHOT_VERSION,
    seq: seq || 0,
    snapshotVersion: state.snapshotVersion || 0,
    hash: checksum(json),
    state: serialized,
    savedAt: new Date().toISOString(),
    ...extra
  };
}

export function validateSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return { ok: false, reason: 'لقطة غير صالحة' };
  if (snap.version !== SNAPSHOT_VERSION) return { ok: false, reason: 'إصدار لقطة غير مدعوم' };
  const s = snap.state;
  if (!s || !Array.isArray(s.players) || !s.props || typeof s.phase !== 'string') return { ok: false, reason: 'بيانات اللعبة ناقصة' };
  if (!s.players.length || s.players.length > 4) return { ok: false, reason: 'عدد لاعبين غير صالح' };
  if (!Number.isInteger(s.currentIndex) || s.currentIndex < 0 || s.currentIndex >= s.players.length) return { ok: false, reason: 'مؤشر الدور غير صالح' };
  if (snap.hash) {
    const expected = checksum(JSON.stringify(s));
    if (expected !== snap.hash) return { ok: false, reason: 'بصمة اللقطة لا تطابق بياناتها' };
  }
  return { ok: true };
}

export function isNewerSnapshot(a, b) {
  if (!a) return true;
  if (!b) return false;
  if ((a.snapshotVersion || 0) !== (b.snapshotVersion || 0)) return (a.snapshotVersion || 0) > (b.snapshotVersion || 0);
  return (a.seq || 0) > (b.seq || 0);
}

export class SequenceGuard {
  constructor() {
    this.last = -1;
  }
  accept(seq) {
    if (typeof seq !== 'number') return true;
    if (seq <= this.last) return false;
    this.last = seq;
    return true;
  }
  reset() {
    this.last = -1;
  }
}

export function publicLobby(players, hostId, gameId, roomCode, maxPlayers, extra = {}) {
  return {
    roomCode,
    gameId,
    hostId,
    maxPlayers,
    locked: !!extra.locked,
    started: !!extra.started,
    paused: !!extra.paused,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      connected: p.connected !== false,
      ready: !!p.ready,
      isHost: p.id === hostId,
      joinOrder: p.joinOrder
    }))
  };
}
