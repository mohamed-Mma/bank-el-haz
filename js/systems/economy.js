// نظام البنك المركزي والخزينة: كل عملية مالية تُسجَّل ولا يُنشأ مال أو يُفنى بصمت
let txCounter = 0;

export function txId() {
  txCounter += 1;
  return 'TX' + String(txCounter).padStart(6, '0') + '-' + Math.floor(Math.random() * 1000);
}

export function ensureBank(state) {
  if (!state.bank) state.bank = {};
  const b = state.bank;
  if (!Array.isArray(b.transactions)) b.transactions = [];
  if (typeof b.distributed !== 'number') b.distributed = 0;
  if (typeof b.collected !== 'number') b.collected = 0;
  if (typeof b.treasury !== 'number') b.treasury = 0;
  return b;
}

export function logTransaction(state, tx) {
  ensureBank(state);
  const record = {
    id: tx.id || txId(),
    from: tx.from,
    to: tx.to,
    amount: tx.amount,
    type: tx.type,
    description: tx.description,
    turn: state.turnNumber,
    date: new Date().toISOString(),
    meta: tx.meta || null
  };
  state.bank.transactions.push(record);
  if (state.bank.transactions.length > 600) state.bank.transactions.splice(0, 100);
  return record;
}

export function playerName(state, id) {
  if (id === 'bank') return state.bank.name;
  const p = state.players.find((pl) => pl.id === id);
  return p ? p.name : id;
}

function bump(player, key, amount) {
  if (!player) return;
  if (!player.stats) player.stats = {};
  player.stats[key] = (player.stats[key] || 0) + amount;
}

/**
 * دفع مبلغ من لاعب/بنك إلى لاعب/بنك.
 * يعيد { ok, paid, bankrupt }
 */
export function pay(state, fromId, toId, amount, type, description, events) {
  ensureBank(state);
  amount = Math.round(Number(amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, reason: 'مبلغ غير صالح' };
  }
  const from = fromId === 'bank' ? null : state.players.find((p) => p.id === fromId);
  const to = toId === 'bank' ? null : state.players.find((p) => p.id === toId);
  if (fromId !== 'bank' && !from) return { ok: false, reason: 'الدافع غير موجود' };
  if (toId !== 'bank' && !to) return { ok: false, reason: 'المستلم غير موجود' };
  if (from && from.eliminated) return { ok: false, reason: 'لاعب خارج اللعبة' };

  let bankrupt = false;
  if (from) {
    if (from.balance < amount) {
      // محاولة تصفية البيوت تلقائياً
      liquidate(state, from, amount, events);
    }
    if (from.balance < amount) {
      // إفلاس
      bankrupt = true;
      const available = from.balance;
      from.balance = 0;
      if (to) to.balance += available;
      else state.bank.treasury += available;
      if (!to) state.bank.collected += available;
      // سطر واحد فقط في الدفتر: المبلغ المدفوع فعلياً من المدفوع المستحق،
      // بلا سطر تسوية ثانٍ يضاعف الإيجارات والضرائب في التقارير.
      logTransaction(state, {
        from: from.id,
        to: toId,
        amount: available,
        type,
        description: 'إفلاس: ' + description + ' (دُفع المتاح فقط)',
        meta: { bankrupt: true, due: amount }
      });
      events.push({ type: 'bankrupt', playerId: from.id, creditorId: to ? to.id : 'bank', paid: available });
      bankruptPlayer(state, from, to ? to.id : 'bank', events);
      return { ok: true, paid: available, bankrupt: true };
    }
    from.balance -= amount;
  } else {
    if (!state.bank.unlimited) {
      if (state.bank.treasury < amount) {
        state.bank.treasury = 0;
        state.bank.unlimited = true;
        events.push({ type: 'bank-empty' });
      } else {
        state.bank.treasury -= amount;
      }
    }
  }

  if (to) {
    to.balance += amount;
  } else {
    state.bank.treasury += amount;
    state.bank.collected += amount;
  }
  if (!from) state.bank.distributed += amount;

  // إحصاءات لكل لاعب
  if (type === 'rent') { bump(from, 'rentPaid', amount); bump(to, 'rentReceived', amount); }
  if (type === 'tax' || type === 'insurance') bump(from, 'taxesPaid', amount);
  if (type === 'salary') bump(to, 'salaryEarned', amount);
  if (type === 'bail') bump(from, 'bailPaid', amount);
  if (type === 'loan-repay') bump(from, 'loanRepaid', amount);
  if (type === 'mortgage-fee' || type === 'mortgage-interest') bump(from, 'mortgageFeesPaid', amount);
  if (type === 'loan-interest') bump(from, 'loanInterestPaid', amount);

  logTransaction(state, {
    from: fromId,
    to: toId,
    amount,
    type,
    description
  });
  events.push({ type: 'money', from: fromId, to: toId, amount, kind: type, description });
  return { ok: true, paid: amount, bankrupt };
}

export function liquidate(state, player, target, events) {
  const owned = player.props
    .map((id) => ({ id, ...state.props[id] }))
    .filter((p) => p.houses > 0 || p.hotel);
  for (const p of owned) {
    while (player.balance < target && (state.props[p.id].houses > 0 || state.props[p.id].hotel)) {
      sellOne(state, p.id, player, events);
    }
  }
}

export function sellOne(state, propId, player, events) {
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  let value;
  if (st.hotel) {
    value = Math.round(def.devCost * 2 * state.rules.sellHouseRatio);
    st.hotel = false;
    st.houses = state.rules.housesMax;
  } else if (st.houses > 0) {
    value = Math.round(def.devCost * state.rules.sellHouseRatio);
    st.houses -= 1;
  } else {
    return 0;
  }
  // البيع يمرّ من دالة الدفع الوحيدة حتى يبقى المال محفوظاً في الدفتر ولا تصير الخزينة سالبة
  const res = pay(state, 'bank', player.id, value, 'sell-building', 'بيع مبنى في ' + def.ar, events);
  if (!res.ok) return 0;
  events.push({ type: 'sell-building', playerId: player.id, propertyId: propId, amount: value });
  return value;
}

export function bankruptPlayer(state, player, creditorId, events) {
  player.eliminated = true;
  player.inJail = false;
  player.skipTurns = 0;
  const creditor = creditorId === 'bank' ? null : state.players.find((p) => p.id === creditorId);
  for (const propId of player.props.slice()) {
    const st = state.props[propId];
    st.houses = 0;
    st.hotel = false;
    if (creditor) {
      st.owner = creditor.id;
      if (!creditor.props.includes(propId)) creditor.props.push(propId);
    } else {
      st.owner = null;
      st.mortgaged = false;
    }
  }
  // القروض النشطة تُسوّى عند الإفلاس
  for (const loan of state.loans || []) {
    if (loan.playerId === player.id && loan.status === 'active') {
      loan.status = 'defaulted';
      loan.defaultedTurn = state.turnNumber;
    }
  }
  player.props = [];
  events.push({ type: 'eliminated', playerId: player.id, creditorId });
  state.log.push({ turn: state.turnNumber, text: `${player.name} أفلس وخرج من اللعبة`, kind: 'bankrupt' });
}

/* ------------------------- التقارير المالية ------------------------- */

export function mortgageTotal(state) {
  let total = 0;
  for (const id of Object.keys(state.props)) {
    const st = state.props[id];
    if (st.owner && st.mortgaged) {
      const def = state.defs.properties[id];
      total += Math.round(def.price * state.rules.mortgage.ratio);
    }
  }
  return total;
}

export function loanTotal(state) {
  let total = 0;
  for (const loan of state.loans || []) {
    if (loan.status === 'active') total += Math.max(0, loan.dueTotal - loan.paid);
  }
  return total;
}

export function totalBalances(state) {
  return state.players.reduce((sum, p) => sum + p.balance, 0);
}

export function totalRentCollected(state) {
  return (state.bank.transactions || [])
    .filter((t) => t.type === 'rent')
    .reduce((sum, t) => sum + t.amount, 0);
}

export function totalTaxes(state) {
  return (state.bank.transactions || [])
    .filter((t) => t.type === 'tax' || t.type === 'insurance')
    .reduce((sum, t) => sum + t.amount, 0);
}

// إجمالي المال الموجود: أرصدة اللاعبين + خزينة البنك (المال لا يُنشأ ولا يُفنى)
export function moneyInCirculation(state) {
  return totalBalances(state) + (state.bank.unlimited ? 0 : state.bank.treasury);
}

export function financialReport(state) {
  const tx = state.bank.transactions || [];
  const byType = {};
  for (const t of tx) {
    byType[t.type] = byType[t.type] || { count: 0, amount: 0 };
    byType[t.type].count += 1;
    byType[t.type].amount += t.amount;
  }
  return {
    treasury: state.bank.treasury,
    unlimited: !!state.bank.unlimited,
    initialTreasury: state.bank.initialTreasury,
    distributed: state.bank.distributed,
    collected: state.bank.collected,
    circulation: moneyInCirculation(state),
    balances: totalBalances(state),
    mortgages: mortgageTotal(state),
    loans: loanTotal(state),
    rent: totalRentCollected(state),
    taxes: totalTaxes(state),
    transactions: tx.length,
    byType
  };
}

export function playerFinancialRecord(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;
  const tx = (state.bank.transactions || []).filter((t) => t.from === playerId || t.to === playerId);
  const received = tx.filter((t) => t.to === playerId).reduce((s, t) => s + t.amount, 0);
  const paid = tx.filter((t) => t.from === playerId).reduce((s, t) => s + t.amount, 0);
  return {
    playerId,
    name: player.name,
    balance: player.balance,
    received,
    paid,
    transactions: tx.length,
    stats: player.stats || {}
  };
}
