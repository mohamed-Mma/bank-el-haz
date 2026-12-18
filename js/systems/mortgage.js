// نظام الرهن العقاري: رهن العقار للبنك المركزي، وفك الرهن بفائدة ورسوم قابلة للتعديل
import { pay } from './economy.js';
import { mortgageValue, mortgageRepayCost, mortgageDebt } from '../engine/rules.js';

export function mortgageInfo(state, propId) {
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  if (!st || !def) return null;
  const value = mortgageValue(state, propId);
  const repay = mortgageRepayCost(state, propId);
  return {
    propertyId: propId,
    mortgaged: !!st.mortgaged,
    value,
    repay,
    hasBuildings: !!(st.houses || st.hotel)
  };
}

export function canMortgage(state, playerId, propId) {
  const rules = state.rules.mortgage;
  if (!rules.enabled) return { ok: false, reason: 'الرهن غير مفعّل في قواعد هذه اللعبة' };
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  if (!st || !def) return { ok: false, reason: 'العقار غير موجود' };
  if (st.owner !== playerId) return { ok: false, reason: 'العقار ليس ملكك' };
  if (st.mortgaged) return { ok: false, reason: 'العقار مرهون بالفعل' };
  if (rules.requireNoBuildings && (st.houses > 0 || st.hotel)) {
    return { ok: false, reason: 'بِع المباني الموجودة على العقار قبل رهنه' };
  }
  return { ok: true, value: mortgageValue(state, propId) };
}

export function mortgageProperty(state, player, propId, events) {
  const check = canMortgage(state, player.id, propId);
  if (!check.ok) return check;
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  const res = pay(state, 'bank', player.id, check.value, 'mortgage', 'رهن ' + def.ar, events);
  if (!res.ok) return res;
  st.mortgaged = true;
  st.mortgagedTurn = state.turnNumber;
  if (!player.stats) player.stats = {};
  player.stats.mortgages = (player.stats.mortgages || 0) + 1;
  state.log.push({ turn: state.turnNumber, text: `${player.name} رهن ${def.ar} للبنك مقابل ${check.value} جنيه`, kind: 'mortgage' });
  events.push({ type: 'mortgage', playerId: player.id, propertyId: propId, amount: check.value });
  return { ok: true, value: check.value };
}

export function canRepayMortgage(state, playerId, propId) {
  const st = state.props[propId];
  const player = state.players.find((p) => p.id === playerId);
  if (!st || !player) return { ok: false, reason: 'العقار غير موجود' };
  if (st.owner !== playerId) return { ok: false, reason: 'العقار ليس ملكك' };
  if (!st.mortgaged) return { ok: false, reason: 'العقار غير مرهون' };
  const cost = mortgageRepayCost(state, propId);
  if (player.balance < cost.total) return { ok: false, reason: `رصيدك لا يكفي لفك الرهن (${cost.total} جنيه)` };
  return { ok: true, cost };
}

export function repayMortgage(state, player, propId, events) {
  const check = canRepayMortgage(state, player.id, propId);
  if (!check.ok) return check;
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  const { principal, interest, fee, total } = check.cost;
  const res = pay(state, player.id, 'bank', total, 'mortgage-repay', 'فك رهن ' + def.ar, events);
  if (!res.ok) return res;
  st.mortgaged = false;
  delete st.mortgagedTurn;
  if (!player.stats) player.stats = {};
  player.stats.mortgageRepayments = (player.stats.mortgageRepayments || 0) + 1;
  state.log.push({ turn: state.turnNumber, text: `${player.name} فك رهن ${def.ar} بـ ${total} جنيه (أصل ${principal} + فائدة ${interest} + رسوم ${fee})`, kind: 'mortgage' });
  events.push({ type: 'mortgage-repay', playerId: player.id, propertyId: propId, amount: total });
  return { ok: true, total, principal, interest, fee };
}

export function mortgageSummary(state, playerId) {
  const owned = Object.keys(state.props).filter((id) => state.props[id].owner === playerId);
  const mortgaged = owned.filter((id) => state.props[id].mortgaged);
  return {
    owned: owned.length,
    mortgaged: mortgaged.length,
    mortgagedIds: mortgaged,
    debt: mortgageDebt(state, playerId)
  };
}
