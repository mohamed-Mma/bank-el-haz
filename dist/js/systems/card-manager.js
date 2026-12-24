// نظام الكروت: ثلاث مجموعات مستقلة — كروت الدولة + كروت المحكمة + كروت الحظ
import { pay } from './economy.js';
import { shuffle } from '../engine/dice.js';
import { movePlayer } from '../engine/movement.js';

export const DECKS = ['country', 'court', 'luck'];

export function buildDeck(state, cards) {
  return { draw: shuffle(state, cards.map((c) => c.id)), discard: [] };
}

export function buildAllDecks(state, defs) {
  const decks = {};
  decks.court = buildDeck({ rng: state.seed }, defs.courtCards || []);
  decks.luck = buildDeck({ rng: (state.seed || 1) + 7 }, defs.luckCards || []);
  decks.country = buildDeck({ rng: (state.seed || 1) + 13 }, defs.countryCards || []);
  return decks;
}

function deckCards(state, deckName) {
  if (deckName === 'court') return state.defs.courtCards || [];
  if (deckName === 'luck') return state.defs.luckCards || [];
  return state.defs.countryCards || [];
}

function ensureCardHistory(state) {
  if (!state.cardHistory) state.cardHistory = { draws: [], executed: [] };
  if (!Array.isArray(state.cardHistory.draws)) state.cardHistory.draws = [];
  if (!Array.isArray(state.cardHistory.executed)) state.cardHistory.executed = [];
  return state.cardHistory;
}

export function drawCard(state, deckName, player, events) {
  const deck = state.decks[deckName];
  if (!deck) return null;
  if (!deck.draw.length) {
    if (deck.discard.length) {
      deck.draw = shuffle(state, deck.discard);
      deck.discard = [];
    } else {
      return null;
    }
  }
  const cardId = deck.draw.shift();
  deck.discard.push(cardId);
  const card = deckCards(state, deckName).find((c) => c.id === cardId);
  if (!card) return null;
  const history = ensureCardHistory(state);
  const draw = {
    id: 'D' + (history.draws.length + 1) + '-' + Math.floor(Math.random() * 1000),
    deck: deckName,
    cardId: card.id,
    playerId: player.id,
    turn: state.turnNumber,
    ts: new Date().toISOString()
  };
  history.draws.push(draw);
  if (history.draws.length > 400) history.draws.splice(0, 100);
  events.push({ type: 'card', deck: deckName, card, playerId: player.id, drawId: draw.id });
  const deckAr = deckName === 'court' ? 'محكمة' : deckName === 'luck' ? 'حظ' : 'دولة';
  state.log.push({ turn: state.turnNumber, text: `${player.name} سحب كرت ${deckAr}: ${card.title}`, kind: 'card' });
  return card;
}

export function cardDescription(card) {
  return card && card.description ? card.description : '';
}

// تنفيذ تأثير الكرت — يتحقق من التكرار عبر معرّف التنفيذ
export function applyCardEffect(state, card, player, events, executionId) {
  const history = ensureCardHistory(state);
  const execId = executionId || `${card.id}:${player.id}:${state.turnNumber}`;
  if (history.executed.some((e) => e.execId === execId)) {
    return { type: 'duplicate', skipped: true };
  }
  const effect = card.effect || { type: 'nothing', value: 0 };
  const value = Number(effect.value) || 0;
  let result = { type: effect.type };

  switch (effect.type) {
    case 'gain': {
      let amount = value;
      if (player.flags.doubleNextGain) {
        amount = value * 2;
        player.flags.doubleNextGain = false;
        events.push({ type: 'double-applied', playerId: player.id });
      }
      pay(state, 'bank', player.id, amount, 'card-gain', card.title, events);
      state.log.push({ turn: state.turnNumber, text: `${player.name} قبض ${amount} جنيه (${card.title})`, kind: 'money' });
      result = { type: 'gain', amount };
      break;
    }
    case 'pay': {
      pay(state, player.id, 'bank', value, 'card-pay', card.title, events);
      state.log.push({ turn: state.turnNumber, text: `${player.name} دفع ${value} جنيه (${card.title})`, kind: 'money' });
      result = { type: 'pay', amount: value };
      break;
    }
    case 'skipTurn': {
      const turns = Math.max(1, value || 1);
      player.skipTurns = (player.skipTurns || 0) + turns;
      state.log.push({ turn: state.turnNumber, text: `${player.name} سيتخطى ${turns} دور`, kind: 'card' });
      result = { type: 'skipTurn', turns };
      break;
    }
    case 'extraTurn': {
      player.extraTurn = true;
      state.log.push({ turn: state.turnNumber, text: `${player.name} حصل على دور إضافي`, kind: 'card' });
      result = { type: 'extraTurn' };
      break;
    }
    case 'moveToChoice': {
      state.pending = { type: 'moveChoice', playerId: player.id, cardId: card.id };
      state.phase = 'moveChoice';
      state.log.push({ turn: state.turnNumber, text: `${player.name} يختار دولة للانتقال إليها`, kind: 'card' });
      result = { type: 'moveToChoice' };
      break;
    }
    case 'moveTo': {
      const target = Number(effect.tile);
      const size = state.defs.layout.length;
      if (Number.isInteger(target) && target >= 0 && target < size) {
        const steps = (target - player.position + size) % size;
        movePlayer(state, player, steps, events);
        state.pending = null;
        result = { type: 'moveTo', tile: target };
        state.log.push({ turn: state.turnNumber, text: `${player.name} انتقل إلى ${target} (${card.title})`, kind: 'move' });
      } else {
        result = { type: 'nothing' };
      }
      break;
    }
    case 'discountNext': {
      player.flags.discountNext = value || 50;
      state.log.push({ turn: state.turnNumber, text: `${player.name} حصل على خصم ${player.flags.discountNext}% على الشراء القادم`, kind: 'card' });
      result = { type: 'discountNext', value: player.flags.discountNext };
      break;
    }
    case 'doubleNextGain': {
      player.flags.doubleNextGain = true;
      state.log.push({ turn: state.turnNumber, text: `${player.name} سيضاعف مكسبه القادم`, kind: 'card' });
      result = { type: 'doubleNextGain' };
      break;
    }
    case 'multiplyBalance': {
      // مضاعفة/نصف الرصيد — يُستخدم بحدود آمنة
      const factor = value || 2;
      const delta = Math.round(player.balance * (factor - 1));
      if (delta > 0) pay(state, 'bank', player.id, delta, 'card-multiply', card.title, events);
      else if (delta < 0) pay(state, player.id, 'bank', Math.abs(delta), 'card-multiply', card.title, events);
      state.log.push({ turn: state.turnNumber, text: `${player.name} ${factor >= 1 ? 'تضاعف رصيده' : 'انخفض رصيده'} (${card.title})`, kind: 'money' });
      result = { type: 'multiplyBalance', factor };
      break;
    }
    case 'noEffect':
    case 'nothing':
    default: {
      state.log.push({ turn: state.turnNumber, text: `لا شيء يحدث (${card.title})`, kind: 'card' });
      result = { type: 'nothing' };
      break;
    }
  }

  history.executed.push({
    execId,
    cardId: card.id,
    deck: card.deck || null,
    playerId: player.id,
    turn: state.turnNumber,
    effect: result,
    ts: new Date().toISOString()
  });
  if (history.executed.length > 600) history.executed.splice(0, 200);
  return result;
}

export function cardHistoryFor(state, deckName) {
  const history = ensureCardHistory(state);
  return history.draws.filter((d) => !deckName || d.deck === deckName);
}

// كرت الدولة: يُسحب عند الوقوف على عقار — مجموعة مستقلة بسجل سحب مستقل
export function drawCountryCard(state, propId, player, events) {
  const deck = state.decks && state.decks.country;
  const cardId = 'country-' + propId;
  if (deck) {
    const idx = deck.draw.indexOf(cardId);
    if (idx >= 0) {
      deck.draw.splice(idx, 1);
      deck.discard.push(cardId);
    }
  }
  const card = (state.defs.countryCards || []).find((c) => c.id === cardId);
  if (!card) return null;
  const def = state.defs.properties[propId];
  const history = ensureCardHistory(state);
  history.draws.push({
    id: 'D' + (history.draws.length + 1) + '-c',
    deck: 'country',
    cardId,
    playerId: player.id,
    turn: state.turnNumber,
    ts: new Date().toISOString()
  });
  if (history.draws.length > 400) history.draws.splice(0, 100);
  events.push({ type: 'country-card', card, playerId: player.id, propertyId: propId });
  state.log.push({
    turn: state.turnNumber,
    text: `${player.name} سحب كرت دولة ${def ? def.ar : propId}`,
    kind: 'card'
  });
  return card;
}
