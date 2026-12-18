// إدارة العقارات: الشراء، التطوير، بيع المباني، البيع للبنك
import { pay, sellOne } from './economy.js';
import { canBuild, nextBuildCost, sellValue, ownsFullGroup, sellToBankValue, mortgageRepayCost } from '../engine/rules.js';

export function purchasePrice(state, propId, player) {
  const def = state.defs.properties[propId];
  let price = def.price;
  if (player.flags && player.flags.discountNext) {
    price = Math.round(price * (1 - player.flags.discountNext / 100));
  }
  return price;
}

export function buyProperty(state, player, propId, events) {
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  if (!st) return { ok: false, reason: 'العقار غير موجود' };
  if (st.owner) return { ok: false, reason: 'العقار مملوك بالفعل' };
  const price = purchasePrice(state, propId, player);
  if (player.balance < price) return { ok: false, reason: 'رصيدك لا يكفي لشراء العقار' };
  const res = pay(state, player.id, 'bank', price, 'purchase', 'شراء ' + def.ar, events);
  if (!res.ok) return res;
  st.owner = player.id;
  st.mortgaged = false;
  player.props.push(propId);
  if (player.flags.discountNext) player.flags.discountNext = 0;
  if (!player.stats) player.stats = {};
  player.stats.purchases = (player.stats.purchases || 0) + 1;
  state.log.push({ turn: state.turnNumber, text: `${player.name} اشترى ${def.ar} بـ ${price} جنيه`, kind: 'buy' });
  events.push({ type: 'purchase', playerId: player.id, propertyId: propId, price });
  return { ok: true, price };
}

export function buildOn(state, player, propId, events) {
  const check = canBuild(state, player.id, propId);
  if (!check.ok) return check;
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  const res = pay(state, player.id, 'bank', check.cost, 'develop', 'تطوير ' + def.ar, events);
  if (!res.ok) return res;
  if (st.houses >= state.rules.housesMax) {
    st.hotel = true;
    state.log.push({ turn: state.turnNumber, text: `${player.name} بنى فندقاً في ${def.ar}`, kind: 'build' });
  } else {
    st.houses += 1;
    state.log.push({ turn: state.turnNumber, text: `${player.name} بنى بيتاً في ${def.ar} (${st.houses})`, kind: 'build' });
  }
  if (!player.stats) player.stats = {};
  player.stats.builds = (player.stats.builds || 0) + 1;
  events.push({ type: 'build', playerId: player.id, propertyId: propId, cost: check.cost, houses: st.houses, hotel: st.hotel });
  return { ok: true, cost: check.cost };
}

export function sellBuilding(state, player, propId, events) {
  const st = state.props[propId];
  if (!st || st.owner !== player.id) return { ok: false, reason: 'العقار ليس ملكك' };
  if (!st.houses && !st.hotel) return { ok: false, reason: 'لا يوجد مبنى لبيعه' };
  const value = sellValue(state, propId);
  sellOne(state, propId, player, events);
  state.log.push({ turn: state.turnNumber, text: `${player.name} باع مبنى في ${state.defs.properties[propId].ar} بـ ${value} جنيه`, kind: 'build' });
  return { ok: true, value };
}

export function canSellToBank(state, playerId, propId) {
  if (!state.rules.sellToBank.enabled) return { ok: false, reason: 'البيع للبنك غير مفعّل في هذه القواعد' };
  const st = state.props[propId];
  const player = state.players.find((p) => p.id === playerId);
  if (!st || !player) return { ok: false, reason: 'العقار غير موجود' };
  if (st.owner !== playerId) return { ok: false, reason: 'العقار ليس ملكك' };
  if (st.mortgaged) {
    const cost = mortgageRepayCost(state, propId).total;
    return { ok: false, reason: `العقار مرهون — افك الرهن أولاً (${cost} جنيه) ثم بِعه` };
  }
  return { ok: true, value: sellToBankValue(state, propId) };
}

export function sellPropertyToBank(state, player, propId, events) {
  const check = canSellToBank(state, player.id, propId);
  if (!check.ok) return check;
  const st = state.props[propId];
  const def = state.defs.properties[propId];
  const value = check.value;
  // البنك يشتري العقار: نقد من البنك للاعب، والعقار يعود للبنك بلا مبانٍ
  const res = pay(state, 'bank', player.id, value, 'sell-property', 'بيع ' + def.ar + ' للبنك', events);
  if (!res.ok) return res;
  st.owner = null;
  st.houses = 0;
  st.hotel = false;
  st.mortgaged = false;
  player.props = player.props.filter((id) => id !== propId);
  if (!player.stats) player.stats = {};
  player.stats.sales = (player.stats.sales || 0) + 1;
  state.log.push({ turn: state.turnNumber, text: `${player.name} باع ${def.ar} للبنك بـ ${value} جنيه`, kind: 'sell' });
  events.push({ type: 'sell-property', playerId: player.id, propertyId: propId, amount: value });
  return { ok: true, value };
}

export function ownedProperties(state, playerId) {
  return Object.keys(state.props)
    .filter((id) => state.props[id].owner === playerId)
    .map((id) => ({ id, ...state.props[id], def: state.defs.properties[id] }));
}

export { ownsFullGroup, nextBuildCost };
