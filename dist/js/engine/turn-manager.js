// إدارة الأدوار والتحقق من صلاحية اللاعب الحالي
export function currentPlayer(state) {
  return state.players[state.currentIndex];
}

export function activePlayers(state) {
  return state.players.filter((p) => !p.eliminated);
}

export function nextIndex(state, fromIndex) {
  const n = state.players.length;
  let i = fromIndex;
  for (let step = 0; step < n; step++) {
    i = (i + 1) % n;
    if (!state.players[i].eliminated) return i;
  }
  return fromIndex;
}

export function advanceTurn(state, events) {
  const player = currentPlayer(state);
  // ثلاث رميات مزدوجة متتالية ترسل اللاعب للسجن
  if (player.doublesStreak >= state.rules.maxDoubles) {
    state.pendingExtraRoll = false;
    player.extraTurn = false;
    player.doublesStreak = 0;
    return { samePlayer: false, jail: true };
  }
  if (state.pendingExtraRoll) {
    state.pendingExtraRoll = false;
    player.doublesStreak = player.doublesStreak || 0;
    state.phase = 'roll';
    state.pending = null;
    return { samePlayer: true, reason: 'doubles' };
  }
  if (player.extraTurn) {
    player.extraTurn = false;
    player.doublesStreak = 0;
    state.phase = 'roll';
    state.pending = null;
    return { samePlayer: true, reason: 'extraTurn' };
  }
  player.doublesStreak = 0;
  const prev = state.currentIndex;
  state.currentIndex = nextIndex(state, state.currentIndex);
  state.turnNumber += 1;
  state.phase = 'roll';
  state.pending = null;
  state.dice = { d1: 0, d2: 0, total: 0, isDouble: false };
  const next = currentPlayer(state);
  events.push({ type: 'turn', playerId: next.id, previousPlayerId: state.players[prev].id, turnNumber: state.turnNumber });
  state.log.push({ turn: state.turnNumber, text: `دور ${next.name}`, kind: 'turn' });
  return { samePlayer: false, playerId: next.id };
}
