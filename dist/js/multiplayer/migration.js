// ترحيل المضيف: انتخاب حتمي + لقطة حالة موثّقة، والتوقف الآمن عند الشك
import { snapshotOf, validateSnapshot, isNewerSnapshot } from './synchronization.js';

// ترتيب الأهلية: لاعبون متصلون، الأسبق انضماماً أولاً، ثم المعرّف كترجيح حتمي
export function eligiblePlayers(players, excludedId) {
  return (players || [])
    .filter((p) => p && p.id !== excludedId && p.connected !== false && !p.eliminated)
    .slice()
    .sort((a, b) => {
      const ao = a.joinOrder != null ? a.joinOrder : 999;
      const bo = b.joinOrder != null ? b.joinOrder : 999;
      if (ao !== bo) return ao - bo;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
}

export function electHost(players, excludedId) {
  const list = eligiblePlayers(players, excludedId);
  return list.length ? list[0] : null;
}

export function buildMigrationSnapshot(session) {
  if (!session || !session.state) return null;
  return snapshotOf(session.state, session.seq, {
    roomCode: session.roomCode,
    gameId: session.gameId,
    hostId: session.myPlayerId,
    players: session.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, connected: p.connected !== false,
      joinOrder: p.joinOrder
    })),
    reason: 'host-migration'
  });
}

export function validateMigration(snap, expected = {}) {
  const base = validateSnapshot(snap);
  if (!base.ok) return base;
  if (expected.roomCode && snap.roomCode && snap.roomCode !== expected.roomCode) {
    return { ok: false, reason: 'لقطة من غرفة مختلفة' };
  }
  if (expected.gameId && snap.gameId && snap.gameId !== expected.gameId) {
    return { ok: false, reason: 'لقطة من جلسة لعبة مختلفة' };
  }
  return { ok: true };
}

export function chooseBestSnapshot(local, incoming) {
  if (!local) return incoming || null;
  if (!incoming) return local;
  return isNewerSnapshot(incoming, local) ? incoming : local;
}
