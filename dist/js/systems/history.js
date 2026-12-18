// سجل اللعبة والإحصاءات: كل حدث مهم يُسجَّل مرة واحدة بشكل منظم
export function recordEvent(state, kind, text, data) {
  if (!Array.isArray(state.history)) state.history = [];
  const entry = {
    turn: state.turnNumber,
    ts: new Date().toISOString(),
    kind,
    text,
    data: data || null
  };
  state.history.push(entry);
  if (state.history.length > 400) state.history.splice(0, 200);
  if (Array.isArray(state.log)) {
    state.log.push({ turn: state.turnNumber, text, kind });
    if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
  }
  return entry;
}

export function matchDurationMs(state) {
  if (!state.startedAt) return 0;
  const end = state.endedAt ? new Date(state.endedAt).getTime() : Date.now();
  return Math.max(0, end - new Date(state.startedAt).getTime());
}

export function playerTotals(state, player) {
  const props = player.props.map((id) => ({ id, def: state.defs.properties[id], st: state.props[id] }));
  const propertyValue = props.reduce((sum, p) => {
    const base = p.st.mortgaged ? Math.max(0, p.def.price - Math.round(p.def.price * state.rules.mortgage.ratio)) : p.def.price;
    const buildings = p.st.hotel ? p.def.devCost * 2 : (p.st.houses || 0) * p.def.devCost;
    return sum + base + buildings;
  }, 0);
  let mortgageDebt = 0;
  for (const p of props) {
    if (p.st.mortgaged) {
      const principal = Math.round(p.def.price * state.rules.mortgage.ratio);
      mortgageDebt += principal + Math.round(principal * state.rules.mortgage.interestRate) + Math.round(principal * state.rules.mortgage.feePercent);
    }
  }
  let loanDebt = 0;
  for (const loan of state.loans || []) {
    if (loan.playerId === player.id && loan.status === 'active') loanDebt += Math.max(0, loan.dueTotal - loan.paid);
  }
  const stats = player.stats || {};
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    balance: player.balance,
    properties: props.length,
    houses: props.reduce((s, p) => s + (p.st.houses || 0), 0),
    hotels: props.filter((p) => p.st.hotel).length,
    mortgaged: props.filter((p) => p.st.mortgaged).length,
    propertyValue,
    mortgageDebt,
    loanDebt,
    netWorth: player.balance + propertyValue - mortgageDebt - loanDebt,
    rentPaid: stats.rentPaid || 0,
    rentReceived: stats.rentReceived || 0,
    taxesPaid: stats.taxesPaid || 0,
    trades: stats.trades || 0,
    loansTaken: stats.loansTaken || 0,
    eliminated: !!player.eliminated
  };
}

export function finalResults(state) {
  const players = state.players.map((p) => playerTotals(state, p));
  const winner = state.players.find((p) => p.id === state.winnerId) || null;
  const tx = state.bank.transactions || [];
  return {
    winnerId: state.winnerId,
    winnerName: winner ? winner.name : null,
    endReason: state.endReason || 'elimination',
    turns: state.turnNumber,
    durationMs: matchDurationMs(state),
    players: players.slice().sort((a, b) => b.netWorth - a.netWorth),
    totals: {
      transactions: tx.length,
      rentPaid: players.reduce((s, p) => s + p.rentPaid, 0),
      rentReceived: players.reduce((s, p) => s + p.rentReceived, 0),
      taxes: players.reduce((s, p) => s + p.taxesPaid, 0),
      properties: players.reduce((s, p) => s + p.properties, 0),
      mortgages: players.reduce((s, p) => s + p.mortgaged, 0),
      mortgageDebt: players.reduce((s, p) => s + p.mortgageDebt, 0),
      loanDebt: players.reduce((s, p) => s + p.loanDebt, 0),
      trades: (state.trades || []).filter((t) => t.status === 'accepted').length,
      cardsDrawn: ((state.cardHistory && state.cardHistory.draws) || []).length
    }
  };
}
