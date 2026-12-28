// التجارة بين اللاعبين: عقارات ومقابل نقدي، مع تحقق كامل من الملكية والأرصدة
import { pay, logTransaction } from './economy.js';

function tradeId(state) {
  const n = (state.pendingTrades || []).length + (state.trades || []).length + 1;
  return 'TR' + String(n).padStart(3, '0') + '-' + Math.floor(Math.random() * 1000);
}

export function validateSide(state, playerId, side, label) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, reason: `اللاعب ${label} غير موجود` };
  const props = Array.isArray(side.properties) ? side.properties : [];
  const cash = Math.round(Number(side.cash) || 0);
  if (cash < 0) return { ok: false, reason: 'المبلغ النقدي لا يمكن أن يكون سالباً' };
  if (cash > state.rules.trading.maxCash) return { ok: false, reason: 'المبلغ النقدي أكبر من الحد المسموح' };
  if (cash > player.balance) return { ok: false, reason: `${player.name} لا يملك هذا المبلغ النقدي` };
  const seen = new Set();
  for (const id of props) {
    if (seen.has(id)) return { ok: false, reason: 'العقار مكرر في نفس العرض' };
    seen.add(id);
    const st = state.props[id];
    if (!st) return { ok: false, reason: 'عقار غير موجود في العرض' };
    if (st.owner !== playerId) return { ok: false, reason: `${player.name} لا يملك ${state.defs.properties[id].ar}` };
    if (st.mortgaged) return { ok: false, reason: `${state.defs.properties[id].ar} مرهون — لا يمكن تداوله قبل فك الرهن` };
    if (st.houses > 0 || st.hotel) return { ok: false, reason: `${state.defs.properties[id].ar} عليه مبانٍ — بِع المباني قبل تداوله` };
  }
  return { ok: true, props, cash };
}

export function proposeTrade(state, player, payload, events) {
  if (!state.rules.trading.enabled) return { ok: false, reason: 'التجارة غير مفعّلة في قواعد هذه اللعبة' };
  const toId = payload && payload.toId;
  const to = state.players.find((p) => p.id === toId);
  if (!to) return { ok: false, reason: 'اللاعب الآخر غير موجود' };
  if (to.id === player.id) return { ok: false, reason: 'لا يمكنك التجارة مع نفسك' };
  if (to.eliminated) return { ok: false, reason: 'اللاعب الآخر خارج اللعبة' };

  const offer = { properties: (payload.offer && payload.offer.properties) || [], cash: (payload.offer && payload.offer.cash) || 0 };
  const request = { properties: (payload.request && payload.request.properties) || [], cash: (payload.request && payload.request.cash) || 0 };

  const offerCheck = validateSide(state, player.id, offer, 'أنت');
  if (!offerCheck.ok) return offerCheck;
  const requestCheck = validateSide(state, to.id, request, to.name);
  if (!requestCheck.ok) return requestCheck;

  // ناحية واحدة ممكن تكون فاضية (هدية أو طلب)، المرفوض إن الاتنين يبقوا فاضيين
  if (!offerCheck.props.length && !offerCheck.cash && !requestCheck.props.length && !requestCheck.cash) {
    return { ok: false, reason: 'العرض فارغ: أضف عقاراً أو مبلغاً نقدياً' };
  }

  const overlap = offer.properties.filter((id) => request.properties.includes(id));
  if (overlap.length) return { ok: false, reason: 'نفس العقار لا يمكن أن يكون في العرض والطلب معاً' };

  // منع العروض المكررة (نفس المرسل والمستلم ونفس المحتوى)
  const sig = [player.id, to.id, offer.properties.slice().sort().join(','), offer.cash, request.properties.slice().sort().join(','), request.cash].join('|');
  if (!Array.isArray(state.pendingTrades)) state.pendingTrades = [];
  for (const t of state.pendingTrades) {
    const other = [t.fromId, t.toId, t.offer.properties.slice().sort().join(','), t.offer.cash, t.request.properties.slice().sort().join(','), t.request.cash].join('|');
    if (other === sig) return { ok: false, reason: 'يوجد عرض مطابق معلّق بالفعل' };
  }
  if (state.pendingTrades.filter((t) => t.fromId === player.id && t.toId === to.id).length >= 2) {
    return { ok: false, reason: 'لديك عرضان معلّقان بالفعل لهذا اللاعب' };
  }

  const trade = {
    id: tradeId(state),
    fromId: player.id,
    toId: to.id,
    offer: { properties: offerCheck.props, cash: offerCheck.cash },
    request: { properties: requestCheck.props, cash: requestCheck.cash },
    createdTurn: state.turnNumber,
    status: 'pending'
  };
  state.pendingTrades.push(trade);
  state.log.push({ turn: state.turnNumber, text: `${player.name} عرض صفقة على ${to.name}`, kind: 'trade' });
  events.push({ type: 'trade-offer', tradeId: trade.id, fromId: player.id, toId: to.id });
  return { ok: true, trade };
}

export function respondTrade(state, player, tradeIdValue, accept, events) {
  if (!Array.isArray(state.pendingTrades)) return { ok: false, reason: 'لا توجد عروض' };
  const idx = state.pendingTrades.findIndex((t) => t.id === tradeIdValue);
  if (idx < 0) return { ok: false, reason: 'العرض غير موجود أو انتهى' };
  const trade = state.pendingTrades[idx];
  if (trade.toId !== player.id) return { ok: false, reason: 'هذا العرض ليس لك' };

  if (!accept) {
    state.pendingTrades.splice(idx, 1);
    trade.status = 'rejected';
    trade.closedTurn = state.turnNumber;
    state.trades = state.trades || [];
    state.trades.push({ ...trade, status: 'rejected' });
    const from = state.players.find((p) => p.id === trade.fromId);
    state.log.push({ turn: state.turnNumber, text: `${player.name} رفض عرض ${from ? from.name : 'لاعب'}`, kind: 'trade' });
    events.push({ type: 'trade-rejected', tradeId: trade.id, byPlayerId: player.id });
    return { ok: true, accepted: false };
  }

  const from = state.players.find((p) => p.id === trade.fromId);
  if (!from) return { ok: false, reason: 'صاحب العرض غير موجود' };
  if (from.eliminated) return { ok: false, reason: 'صاحب العرض خارج اللعبة' };

  // تحقق نهائي قبل التنفيذ (الملكية والأرصدة قد تتغير بعد العرض)
  const offerCheck = validateSide(state, from.id, trade.offer, from.name);
  if (!offerCheck.ok) return offerCheck;
  const requestCheck = validateSide(state, player.id, trade.request, player.name);
  if (!requestCheck.ok) return requestCheck;

  // تحويل العقارات
  const moveProp = (propId, newOwnerId) => {
    const st = state.props[propId];
    const oldOwner = state.players.find((p) => p.id === st.owner);
    if (oldOwner) oldOwner.props = oldOwner.props.filter((id) => id !== propId);
    st.owner = newOwnerId;
    const newOwner = state.players.find((p) => p.id === newOwnerId);
    if (newOwner && !newOwner.props.includes(propId)) newOwner.props.push(propId);
  };
  for (const id of trade.offer.properties) moveProp(id, player.id);
  for (const id of trade.request.properties) moveProp(id, from.id);

  // تحويل النقد
  if (trade.offer.cash > 0) pay(state, from.id, player.id, trade.offer.cash, 'trade-cash', 'صفقة: نقد من العرض', events);
  if (trade.request.cash > 0) pay(state, player.id, from.id, trade.request.cash, 'trade-cash', 'صفقة: نقد مقابل', events);

  trade.status = 'accepted';
  trade.closedTurn = state.turnNumber;
  state.pendingTrades.splice(idx, 1);
  state.trades = state.trades || [];
  state.trades.push({ ...trade });
  if (!from.stats) from.stats = {};
  if (!player.stats) player.stats = {};
  from.stats.trades = (from.stats.trades || 0) + 1;
  player.stats.trades = (player.stats.trades || 0) + 1;
  logTransaction(state, {
    from: from.id,
    to: player.id,
    amount: trade.offer.cash + trade.request.cash,
    type: 'trade',
    description: `صفقة بين ${from.name} و${player.name} (${trade.offer.properties.length + trade.request.properties.length} عقار)`
  });
  state.log.push({ turn: state.turnNumber, text: `تمت صفقة بين ${from.name} و${player.name}`, kind: 'trade' });
  events.push({ type: 'trade-accepted', tradeId: trade.id, fromId: from.id, toId: player.id, properties: [...trade.offer.properties, ...trade.request.properties] });
  return { ok: true, accepted: true, trade };
}

export function cancelTrade(state, player, tradeIdValue, events) {
  const idx = (state.pendingTrades || []).findIndex((t) => t.id === tradeIdValue);
  if (idx < 0) return { ok: false, reason: 'العرض غير موجود' };
  const trade = state.pendingTrades[idx];
  if (trade.fromId !== player.id) return { ok: false, reason: 'هذا العرض ليس منك' };
  state.pendingTrades.splice(idx, 1);
  state.trades = state.trades || [];
  state.trades.push({ ...trade, status: 'cancelled', closedTurn: state.turnNumber });
  state.log.push({ turn: state.turnNumber, text: `${player.name} ألغى عرض صفقة`, kind: 'trade' });
  events.push({ type: 'trade-cancelled', tradeId: trade.id });
  return { ok: true };
}

export function pendingTradesFor(state, playerId) {
  return (state.pendingTrades || []).filter((t) => t.fromId === playerId || t.toId === playerId);
}

export function tradeHistory(state) {
  return state.trades || [];
}
