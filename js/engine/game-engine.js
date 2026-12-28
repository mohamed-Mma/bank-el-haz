// محرك اللعبة المركزي: كل التعديلات تمر من هنا، ويُرفض أي إجراء غير صالح
import { rollDice } from './dice.js';
import { mergeRules, computeRent, canBuild, richestPlayer, netWorth, mortgageValue, mortgageRepayCost, sellToBankValue, rentalIncome } from './rules.js';
import { pay } from '../systems/economy.js';
import { movePlayer, sendToJail, tileName } from './movement.js';
import { buyProperty, buildOn, sellBuilding, purchasePrice, sellPropertyToBank } from '../systems/property-manager.js';
import { buildAllDecks, drawCard, applyCardEffect, drawCountryCard } from '../systems/card-manager.js';
import { mortgageProperty, repayMortgage } from '../systems/mortgage.js';
import { requestLoan, repayLoan, settleDueLoans, canRequestLoan, canRepayLoan } from '../systems/loans.js';
import { proposeTrade, respondTrade, cancelTrade } from '../systems/trading.js';
import { recordEvent, finalResults, matchDurationMs } from '../systems/history.js';
import { currentPlayer, advanceTurn, activePlayers } from './turn-manager.js';

export const PHASES = ['roll', 'buy', 'moveChoice', 'end', 'ended'];

export const ACTION_TYPES = [
  'roll', 'payBail', 'buy', 'decline', 'chooseDestination', 'build', 'sellHouse',
  'mortgage', 'repayMortgage', 'requestLoan', 'repayLoan', 'sellProperty',
  'proposeTrade', 'acceptTrade', 'rejectTrade', 'cancelTrade', 'endTurn', 'skipDisconnected'
];

// الإجراءات التي يمكن أن يرسلها لاعب ليس صاحب الدور (ردود على عروض)
const RESPONSE_ACTIONS = ['proposeTrade', 'acceptTrade', 'rejectTrade', 'cancelTrade'];

export function createGame(defs, options = {}) {
  const rules = mergeRules(options.rules);
  const players = (options.players || []).map((p, i) => ({
    id: p.id || 'p' + (i + 1),
    name: p.name || 'لاعب ' + (i + 1),
    color: p.color || ['red', 'blue', 'green', 'orange'][i % 4],
    index: i,
    balance: rules.startingBalance,
    position: 0,
    inJail: false,
    jailTurns: 0,
    skipTurns: 0,
    extraTurn: false,
    doublesStreak: 0,
    eliminated: false,
    props: [],
    flags: { discountNext: 0, doubleNextGain: false },
    connected: p.connected !== false,
    isBot: !!p.isBot,
    joinOrder: p.joinOrder != null ? p.joinOrder : i,
    token: p.token || null,
    stats: {
      rentPaid: 0, rentReceived: 0, taxesPaid: 0, salaryEarned: 0, bailPaid: 0,
      purchases: 0, builds: 0, sales: 0, trades: 0, loansTaken: 0, loanRepaid: 0,
      mortgages: 0, mortgageRepayments: 0, mortgageFeesPaid: 0, loanInterestPaid: 0
    }
  }));

  const props = {};
  for (const id of Object.keys(defs.properties)) {
    props[id] = { owner: null, houses: 0, hotel: false, mortgaged: false };
  }

  const state = {
    gameId: options.gameId || 'game-' + Date.now().toString(36),
    mode: options.mode || 'local',
    seed: options.seed || Math.floor(Math.random() * 1e9),
    rng: options.seed || Math.floor(Math.random() * 1e9),
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
    endedAt: null,
    rules,
    defs: {
      properties: defs.properties,
      layout: defs.layout,
      groups: defs.groups,
      courtCards: defs.courtCards,
      luckCards: defs.luckCards,
      countryCards: defs.countryCards || [],
      jailTile: 20,
      startTile: 0
    },
    players,
    props,
    bank: {
      name: rules.bank.name,
      treasury: rules.bank.initialTreasury,
      initialTreasury: rules.bank.initialTreasury,
      unlimited: rules.bank.unlimited,
      distributed: 0,
      collected: 0,
      transactions: []
    },
    decks: {},
    loans: [],
    pendingTrades: [],
    trades: [],
    phase: 'roll',
    currentIndex: 0,
    turnNumber: 1,
    dice: { d1: 0, d2: 0, total: 0, isDouble: false },
    pending: null,
    pendingExtraRoll: false,
    winnerId: null,
    endReason: null,
    log: [],
    history: [],
    cardHistory: { draws: [], executed: [] },
    lastEvents: [],
    actionCount: 0,
    snapshotVersion: 1
  };
  state.decks = buildAllDecks(state, defs);
  recordEvent(state, 'turn', `بدأت اللعبة بـ ${players.length} لاعبين`);
  recordEvent(state, 'turn', `دور ${players[0].name}`);
  return state;
}

function fail(reason) {
  return { ok: false, error: reason };
}

function clone(state) {
  if (typeof structuredClone === 'function') return structuredClone(state);
  return JSON.parse(JSON.stringify(state));
}

function validateActionShape(action) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) return 'إجراء غير صالح';
  if (typeof action.type !== 'string') return 'نوع إجراء غير صالح';
  if (!ACTION_TYPES.includes(action.type)) return 'إجراء غير معروف';
  for (const f of ['propertyId', 'toId', 'tradeId', 'loanId', 'playerId', 'targetId']) {
    if (action[f] != null && typeof action[f] !== 'string') return 'حقل غير صالح: ' + f;
  }
  if (action.amount != null && (typeof action.amount !== 'number' || !Number.isFinite(action.amount))) return 'مبلغ غير صالح';
  if (action.tile != null && (typeof action.tile !== 'number' || !Number.isFinite(action.tile))) return 'خانة غير صالحة';
  if (action.offer != null && typeof action.offer !== 'object') return 'عرض غير صالح';
  if (action.request != null && typeof action.request !== 'object') return 'طلب غير صالح';
  return null;
}

export function applyAction(state0, playerId, action) {
  const state = clone(state0);
  if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
  state.lastEvents = [];
  const events = state.lastEvents;
  if (state.phase === 'ended') return fail('اللعبة انتهت');
  const shapeError = validateActionShape(action);
  if (shapeError) return fail(shapeError);

  // قد يكون اللاعب الحالي خرج من اللعبة (إفلاس بإيجار أو بكرت): لا نُعلّق اللعبة
  // على لاعب خارج اللعبة، بل ننتقل إلى اللاعب التالي قبل تنفيذ أي إجراء.
  const skippedEliminated = passEliminatedTurn(state, events);

  const player = currentPlayer(state);
  if (!player) return fail('لا يوجد لاعب حالي');
  const isResponse = RESPONSE_ACTIONS.includes(action.type);

  // من أرسل الإجراء هو اللاعب الذي خرج من اللعبة: التخطي نفسه هو النتيجة،
  // فيستلم اللاعب الخروج من دوره بدل خطأ «ليس دورك» الذي يُعلّق الواجهة.
  if (skippedEliminated && !isResponse && playerId && playerId !== player.id) {
    state.snapshotVersion = (state.snapshotVersion || 0) + 1;
    state.lastEvents = events;
    return { ok: true, state, events, skippedEliminated: true };
  }

  if (!isResponse) {
    if (action.playerId && action.playerId !== player.id) return fail('ليس دورك');
    if (playerId && playerId !== player.id) return fail('ليس دورك');
  }

  const actor = isResponse
    ? state.players.find((p) => p.id === (playerId || action.playerId))
    : player;
  if (!actor) return fail('لاعب غير معروف');
  if (actor.eliminated) return fail('أنت خارج اللعبة');

  state.actionCount += 1;
  let result;

  switch (action.type) {
    case 'roll': {
      if (state.phase !== 'roll') return fail('لا يمكن رمي النرد الآن');
      if (player.skipTurns > 0) return fail('عليك تخطي هذا الدور');
      result = player.inJail ? rollInJail(state, player, events) : normalRoll(state, player, events);
      break;
    }
    case 'payBail': {
      if (!player.inJail) return fail('أنت لست في السجن');
      if (state.phase !== 'roll') return fail('لا يمكن دفع الكفالة الآن');
      if (player.balance < state.rules.jailBail) return fail('رصيدك لا يكفي لدفع الكفالة');
      pay(state, player.id, 'bank', state.rules.jailBail, 'bail', 'كفالة خروج من السجن', events);
      player.inJail = false;
      player.jailTurns = 0;
      recordEvent(state, 'jail', `${player.name} دفع كفالة ${state.rules.jailBail} وخرج من السجن`);
      result = { ok: true, state, events };
      break;
    }
    case 'buy': {
      if (state.phase !== 'buy' || !state.pending || state.pending.type !== 'purchase') return fail('لا يوجد عقار للشراء الآن');
      const propId = state.pending.propertyId;
      const res = buyProperty(state, player, propId, events);
      if (!res.ok) return fail(res.reason);
      state.pending = null;
      state.phase = 'end';
      recordEvent(state, 'purchase', `${player.name} اشترى ${state.defs.properties[propId].ar} بـ ${res.price} جنيه`, { propertyId: propId, price: res.price });
      checkWinner(state, events);
      result = { ok: true, state, events };
      break;
    }
    case 'decline': {
      if (state.phase !== 'buy') return fail('لا يوجد عقار للرفض الآن');
      const def = state.defs.properties[state.pending.propertyId];
      recordEvent(state, 'buy', `${player.name} رفض شراء ${def.ar}`);
      events.push({ type: 'decline', playerId: player.id, propertyId: state.pending.propertyId });
      state.pending = null;
      state.phase = 'end';
      result = { ok: true, state, events };
      break;
    }
    case 'chooseDestination': {
      if (state.phase !== 'moveChoice') return fail('لا يوجد اختيار وجهة الآن');
      const tile = Number(action.tile);
      const target = state.defs.layout[tile];
      if (!target || target.type !== 'property') return fail('اختيار غير صالح');
      state.pending = null;
      player.position = tile;
      events.push({ type: 'move', playerId: player.id, from: null, to: tile, steps: 0, teleport: true });
      recordEvent(state, 'move', `${player.name} انتقل إلى ${tileName(state, tile)}`);
      resolveTile(state, player, events);
      checkWinner(state, events);
      result = { ok: true, state, events };
      break;
    }
    case 'build': {
      if (state.phase !== 'end' && state.phase !== 'roll') return fail('لا يمكن التطوير الآن');
      const res = buildOn(state, player, action.propertyId, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'build', `${player.name} طوّر ${state.defs.properties[action.propertyId].ar} بـ ${res.cost} جنيه`, { propertyId: action.propertyId, cost: res.cost });
      result = { ok: true, state, events };
      break;
    }
    case 'sellHouse': {
      const res = sellBuilding(state, player, action.propertyId, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'build', `${player.name} باع مبنى في ${state.defs.properties[action.propertyId].ar}`, { propertyId: action.propertyId });
      result = { ok: true, state, events };
      break;
    }
    case 'mortgage': {
      if (state.phase !== 'end' && state.phase !== 'roll') return fail('لا يمكن الرهن الآن');
      const res = mortgageProperty(state, player, action.propertyId, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'mortgage', `${player.name} رهن ${state.defs.properties[action.propertyId].ar} مقابل ${res.value} جنيه`, { propertyId: action.propertyId, amount: res.value });
      result = { ok: true, state, events };
      break;
    }
    case 'repayMortgage': {
      if (state.phase !== 'end' && state.phase !== 'roll') return fail('لا يمكن فك الرهن الآن');
      const res = repayMortgage(state, player, action.propertyId, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'mortgage', `${player.name} فك رهن ${state.defs.properties[action.propertyId].ar} بـ ${res.total} جنيه`, { propertyId: action.propertyId, amount: res.total });
      result = { ok: true, state, events };
      break;
    }
    case 'requestLoan': {
      if (state.phase !== 'end' && state.phase !== 'roll') return fail('لا يمكن طلب قرض الآن');
      const res = requestLoan(state, player, action.amount, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'loan', `${player.name} حصل على قرض ${res.loan.principal} جنيه`, { loanId: res.loan.id, amount: res.loan.principal });
      result = { ok: true, state, events, loan: res.loan };
      break;
    }
    case 'repayLoan': {
      if (state.phase !== 'end' && state.phase !== 'roll') return fail('لا يمكن سداد القرض الآن');
      const res = repayLoan(state, player, action.loanId, action.amount, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'loan', `${player.name} سدّد ${res.paid} من قرضه`, { loanId: action.loanId, amount: res.paid });
      result = { ok: true, state, events, remaining: res.remaining };
      break;
    }
    case 'sellProperty': {
      if (state.phase !== 'end' && state.phase !== 'roll') return fail('لا يمكن البيع الآن');
      const res = sellPropertyToBank(state, player, action.propertyId, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'sell', `${player.name} باع ${state.defs.properties[action.propertyId].ar} للبنك بـ ${res.value} جنيه`, { propertyId: action.propertyId, amount: res.value });
      result = { ok: true, state, events };
      break;
    }
    case 'proposeTrade': {
      const res = proposeTrade(state, actor, { toId: action.toId, offer: action.offer, request: action.request }, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'trade', `${actor.name} عرض صفقة على ${state.players.find((p) => p.id === action.toId).name}`, { tradeId: res.trade.id });
      result = { ok: true, state, events, trade: res.trade };
      break;
    }
    case 'acceptTrade':
    case 'rejectTrade': {
      const res = respondTrade(state, actor, action.tradeId, action.type === 'acceptTrade', events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'trade', res.accepted
        ? `تمت صفقة بين ${player.name} و${actor.name}`
        : `${actor.name} رفض عرض صفقة`, { tradeId: action.tradeId });
      result = { ok: true, state, events, accepted: res.accepted };
      break;
    }
    case 'cancelTrade': {
      const res = cancelTrade(state, actor, action.tradeId, events);
      if (!res.ok) return fail(res.reason);
      recordEvent(state, 'trade', `${actor.name} ألغى عرض صفقة`, { tradeId: action.tradeId });
      result = { ok: true, state, events };
      break;
    }
    case 'skipDisconnected': {
      const target = state.players.find((p) => p.id === (action.targetId || action.playerId));
      if (!target) return fail('اللاعب غير موجود');
      if (target.id !== player.id) return fail('ليس دور هذا اللاعب');
      if (target.connected) return fail('اللاعب متصل — لا يمكن تخطي دوره');
      recordEvent(state, 'turn', `${target.name} غير متصل — تم تخطي دوره`);
      state.phase = 'end';
      endTurn(state, target, events);
      result = { ok: true, state, events };
      break;
    }
    case 'endTurn': {
      if (state.phase !== 'end') return fail('لم ينتهِ دورك بعد');
      endTurn(state, player, events);
      result = { ok: true, state, events };
      break;
    }
    default:
      return fail('إجراء غير معروف');
  }

  if (result && result.ok) {
    // إن خرج اللاعب الحالي من اللعبة أثناء إجراءه، يُنتقل الدور فوراً للاعب التالي
    passEliminatedTurn(state, events);
    state.snapshotVersion = (state.snapshotVersion || 0) + 1;
    state.lastEvents = events;
  }
  return result;
}

// تخطّي أي لاعب حالٍ خارج اللعبة، مع تصفير أعلام دوره حتى لا تتكرر نفس الأدوار
function passEliminatedTurn(state, events) {
  let guard = 0;
  let skipped = false;
  while (state.phase !== 'ended' && guard < 8) {
    const cur = currentPlayer(state);
    if (!cur || !cur.eliminated) break;
    guard += 1;
    skipped = true;
    cur.doublesStreak = 0;
    cur.extraTurn = false;
    cur.skipTurns = 0;
    state.pendingExtraRoll = false;
    state.pending = null;
    recordEvent(state, 'turn', `${cur.name} خارج اللعبة — تخطّي دوره`);
    advanceTurn(state, events);
  }
  return skipped;
}

function normalRoll(state, player, events) {
  const dice = rollDice(state);
  state.dice = dice;
  events.push({ type: 'dice', ...dice, playerId: player.id });
  recordEvent(state, 'dice', `${player.name} رمى النرد: ${dice.d1} + ${dice.d2} = ${dice.total}${dice.isDouble ? ' (مزدوج)' : ''}`, dice);

  if (dice.isDouble) {
    player.doublesStreak = (player.doublesStreak || 0) + 1;
    if (player.doublesStreak >= state.rules.maxDoubles) {
      recordEvent(state, 'jail', `${player.name} رمى مزدوجاً ${state.rules.maxDoubles} مرات — إلى السجن!`);
      sendToJail(state, player, events, 'ثلاث رميات مزدوجة');
      state.pendingExtraRoll = false;
      state.phase = 'end';
      return { ok: true, state, events };
    }
    state.pendingExtraRoll = true;
  } else {
    player.doublesStreak = 0;
    state.pendingExtraRoll = false;
  }

  movePlayer(state, player, dice.total, events);
  resolveTile(state, player, events);
  checkWinner(state, events);
  return { ok: true, state, events };
}

function rollInJail(state, player, events) {
  const dice = rollDice(state);
  state.dice = dice;
  events.push({ type: 'dice', ...dice, playerId: player.id });
  recordEvent(state, 'dice', `${player.name} رمى من السجن: ${dice.d1} + ${dice.d2}`);
  if (dice.isDouble) {
    player.inJail = false;
    player.jailTurns = 0;
    recordEvent(state, 'jail', `${player.name} خرج من السجن بمزدوج`);
    movePlayer(state, player, dice.total, events);
    resolveTile(state, player, events);
    checkWinner(state, events);
    return { ok: true, state, events };
  }
  player.jailTurns += 1;
  if (player.jailTurns >= state.rules.jailMaxTurns) {
    const bail = state.rules.jailBail;
    pay(state, player.id, 'bank', bail, 'bail', 'كفالة خروج من السجن', events);
    player.inJail = false;
    player.jailTurns = 0;
    recordEvent(state, 'jail', `${player.name} دفع الكفالة ${bail} وخرج من السجن`);
  } else {
    recordEvent(state, 'jail', `${player.name} باقٍ في السجن (${player.jailTurns}/${state.rules.jailMaxTurns})`);
  }
  state.phase = 'end';
  checkWinner(state, events);
  return { ok: true, state, events };
}

function resolveTile(state, player, events, depth = 0) {
  const tile = state.defs.layout[player.position];
  state.pending = null;
  if (!tile || depth > 3) {
    state.phase = 'end';
    return;
  }
  switch (tile.type) {
    case 'property': {
      const st = state.props[tile.ref];
      const def = state.defs.properties[tile.ref];
      // كرت الدولة: مجموعة كروت مستقلة تُسحب عند الوقوف على أي عقار
      if (state.rules.cards.countryDeck) drawCountryCard(state, tile.ref, player, events);
      if (!st.owner) {
        state.phase = 'buy';
        state.pending = { type: 'purchase', propertyId: tile.ref, price: purchasePrice(state, tile.ref, player) };
        events.push({ type: 'land-property', propertyId: tile.ref, playerId: player.id, owned: false });
        return;
      }
      if (st.owner === player.id) {
        state.phase = 'end';
        events.push({ type: 'land-own', propertyId: tile.ref, playerId: player.id });
        return;
      }
      if (st.mortgaged) {
        state.phase = 'end';
        recordEvent(state, 'rent', `${def.ar} مرهون — لا إيجار على ${player.name}`);
        events.push({ type: 'rent-skipped', propertyId: tile.ref, playerId: player.id, reason: 'mortgaged' });
        return;
      }
      const rent = computeRent(state, tile.ref);
      const owner = state.players.find((p) => p.id === st.owner);
      pay(state, player.id, owner.id, rent, 'rent', 'إيجار ' + def.ar, events);
      recordEvent(state, 'rent', `${player.name} دفع إيجار ${rent} جنيه لـ ${owner.name} في ${def.ar}`, { propertyId: tile.ref, amount: rent });
      events.push({ type: 'rent', propertyId: tile.ref, from: player.id, to: owner.id, amount: rent });
      state.phase = 'end';
      checkWinner(state, events);
      return;
    }
    case 'court':
    case 'luck': {
      const deckName = tile.type;
      const card = drawCard(state, deckName, player, events);
      if (!card) {
        state.phase = 'end';
        return;
      }
      const result = applyCardEffect(state, card, player, events);
      if (result.type === 'moveTo') {
        // كرت «انتقل إلى خانة» ينفّذ أثر الخانة الجديدة أيضاً (إيجار، شراء، كرت)
        resolveTile(state, player, events, depth + 1);
        checkWinner(state, events);
        return;
      }
      if (result.type !== 'moveToChoice') state.phase = 'end';
      checkWinner(state, events);
      return;
    }
    case 'tax':
    case 'insurance': {
      pay(state, player.id, 'bank', tile.amount, tile.type === 'tax' ? 'tax' : 'insurance', tile.ar, events);
      recordEvent(state, 'money', `${player.name} دفع ${tile.amount} جنيه (${tile.ar})`);
      state.phase = 'end';
      checkWinner(state, events);
      return;
    }
    case 'gotoJail': {
      sendToJail(state, player, events, 'خانة اذهب إلى السجن');
      state.phase = 'end';
      return;
    }
    case 'jail': {
      recordEvent(state, 'jail', `${player.name} في زيارة للسجن`);
      state.phase = 'end';
      return;
    }
    case 'rest':
    case 'start':
    default: {
      state.phase = 'end';
      return;
    }
  }
}

function endTurn(state, player, events) {
  // القروض المستحقة تُخصم تلقائياً عند انتهاء مدتها
  settleDueLoans(state, player, events);
  const result = advanceTurn(state, events);
  if (result.jail) {
    sendToJail(state, player, events, 'ثلاث رميات مزدوجة');
  }
  // تخطي الأدوار المفروضة (كروت المحكمة)
  let guard = 0;
  while (state.phase !== 'ended' && guard < 8) {
    guard += 1;
    const p = currentPlayer(state);
    if (p && p.skipTurns > 0) {
      p.skipTurns -= 1;
      recordEvent(state, 'turn', `${p.name} تخطى دوره`);
      events.push({ type: 'skip', playerId: p.id });
      advanceTurn(state, events);
      continue;
    }
    break;
  }
  checkWinner(state, events);
}

export function checkWinner(state, events) {
  const alive = activePlayers(state);
  if (state.rules.maxTurns > 0 && state.turnNumber > state.rules.maxTurns && alive.length > 1) {
    const winner = richestPlayer(state);
    if (winner) {
      state.winnerId = winner.id;
      state.phase = 'ended';
      state.endReason = 'turns';
      state.endedAt = new Date().toISOString();
      recordEvent(state, 'win', `انتهت المدة المحددة — فاز ${winner.name} بأعلى ثروة`);
      events.push({ type: 'win', playerId: winner.id, reason: 'turns' });
      return true;
    }
  }
  if (alive.length <= 1) {
    state.winnerId = alive[0] ? alive[0].id : null;
    state.phase = 'ended';
    state.endReason = 'elimination';
    state.endedAt = new Date().toISOString();
    if (alive[0]) {
      recordEvent(state, 'win', `فاز ${alive[0].name} باللعبة!`);
      events.push({ type: 'win', playerId: alive[0].id });
    }
    return true;
  }
  return false;
}

export function canAct(state, playerId) {
  const player = currentPlayer(state);
  return !!player && player.id === playerId && !player.eliminated;
}

export function resultsOf(state) {
  return finalResults(state);
}

export {
  currentPlayer, activePlayers, computeRent, canBuild, purchasePrice, netWorth, richestPlayer,
  mortgageValue, mortgageRepayCost, sellToBankValue, rentalIncome, matchDurationMs, canRequestLoan, canRepayLoan
};
