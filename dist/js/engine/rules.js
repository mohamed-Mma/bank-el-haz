// قواعد اللعبة وحساب الإيجار والتحقق من الصلاحية — كل القواعد قابلة للتعديل من هنا
export const DEFAULT_RULES = {
  startingBalance: 1500,
  salary: 200,
  minPlayers: 2,
  maxPlayers: 4,
  boardSize: 40,
  housesMax: 3,
  hotelAllowed: true,
  rentFactors: { '0': 1, '1': 2, '2': 3, '3': 5, hotel: 8 },
  fullSetRentMultiplier: 2,
  sellHouseRatio: 0.5,
  jailBail: 100,
  jailMaxTurns: 2,
  maxDoubles: 3,
  maxTurns: 0,
  passStartBonus: true,
  bank: { name: 'بنك الحظ المركزي', initialTreasury: 100000, unlimited: false },
  // الرهن العقاري
  mortgage: {
    enabled: true,
    ratio: 0.5,          // قيمة الرهن = نسبة من سعر الشراء
    interestRate: 0.1,   // فائدة السداد
    feePercent: 0.05,    // رسوم سداد إضافية
    requireNoBuildings: true
  },
  // القروض البنكية
  loans: {
    enabled: true,
    minAmount: 100,
    maxAmount: 800,          // أقصى قرض واحد
    maxActive: 2,            // أقصى عدد قروض نشطة للاعب
    maxTotalDebt: 1200,      // أقصى إجمالي دين (قروض) للاعب
    interestRate: 0.15,      // فائدة ثابتة على القرض
    termTurns: 24,           // مدة السداد بالأدوار
    autoCollect: true        // خصم تلقائي عند انتهاء المدة
  },
  // التجارة بين اللاعبين
  trading: {
    enabled: true,
    maxCash: 10000,
    allowDuringAnyPhase: true
  },
  // البيع للبنك
  sellToBank: {
    enabled: true,
    ratio: 0.7,              // نسبة من سعر الشراء
    requireNoBuildings: false
  },
  // البناء
  building: {
    requireFullGroup: true,
    minGroupOwned: 2,          // يكفي تملك دولتين من اللون علشان تطور
    evenBuild: false,          // البناء المتوازن (لا يزيد الفرق بين عقارات المجموعة عن 1)
    hotelRequiresMaxHouses: true
  },
  cards: {
    countryDeck: true,         // كروت الدولة كمجموعة مستقلة (سحب/سجل)
    reshuffleDiscard: true
  }
};

function deepMerge(base, patch) {
  const out = { ...base };
  for (const key of Object.keys(patch || {})) {
    const val = patch[key];
    if (val && typeof val === 'object' && !Array.isArray(val) && base[key] && typeof base[key] === 'object') {
      out[key] = { ...base[key], ...val };
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

export function mergeRules(partial) {
  const p = partial || {};
  const r = deepMerge(DEFAULT_RULES, p);
  r.bank = { ...DEFAULT_RULES.bank, ...(p.bank || {}) };
  r.rentFactors = { ...DEFAULT_RULES.rentFactors, ...(p.rentFactors || {}) };
  r.mortgage = { ...DEFAULT_RULES.mortgage, ...(p.mortgage || {}) };
  r.loans = { ...DEFAULT_RULES.loans, ...(p.loans || {}) };
  r.trading = { ...DEFAULT_RULES.trading, ...(p.trading || {}) };
  r.sellToBank = { ...DEFAULT_RULES.sellToBank, ...(p.sellToBank || {}) };
  r.building = { ...DEFAULT_RULES.building, ...(p.building || {}) };
  r.cards = { ...DEFAULT_RULES.cards, ...(p.cards || {}) };
  return r;
}

export function rentFactorFor(state, propId) {
  const prop = state.props[propId];
  if (!prop) return 1;
  if (prop.hotel) return state.rules.rentFactors.hotel;
  return state.rules.rentFactors[String(prop.houses)] ?? 1;
}

export function computeRent(state, propId) {
  const p = state.props[propId];
  if (!p || !p.owner) return 0;
  // العقار المرهون لا يحق لمالكه تحصيل إيجار
  if (p.mortgaged) return 0;
  const def = state.defs.properties[propId];
  const owner = state.players.find((pl) => pl.id === p.owner);
  let rent = def.baseRent * (def.rentMultiplier || 1);
  const factor = rentFactorFor(state, propId);
  rent = rent * factor;
  if (p.houses === 0 && !p.hotel && owner && ownsFullGroup(state, owner.id, def.group)) {
    rent = rent * state.rules.fullSetRentMultiplier;
  }
  return Math.round(rent);
}

export function ownsFullGroup(state, playerId, group) {
  const groupProps = Object.keys(state.defs.properties).filter(
    (id) => state.defs.properties[id].group === group
  );
  if (!groupProps.length) return false;
  return groupProps.every((id) => state.props[id] && state.props[id].owner === playerId);
}

export function groupProgress(state, playerId, group) {
  const ids = Object.keys(state.defs.properties).filter((id) => state.defs.properties[id].group === group);
  const owned = ids.filter((id) => state.props[id] && state.props[id].owner === playerId);
  return { owned: owned.length, total: ids.length, complete: ids.length > 0 && owned.length === ids.length };
}

// هل يمنع البناء المتوازن هذه الخطوة؟
function evenBuildBlocked(state, playerId, propId) {
  const def = state.defs.properties[propId];
  const group = def.group;
  const siblings = Object.keys(state.defs.properties).filter((id) => state.defs.properties[id].group === group);
  const levels = siblings.map((id) => {
    const st = state.props[id];
    if (!st) return 0;
    if (st.hotel) return (state.rules.housesMax || 3) + 1;
    return st.houses || 0;
  });
  const mine = state.props[propId];
  const myLevel = mine.hotel ? (state.rules.housesMax || 3) + 1 : (mine.houses || 0);
  const maxLevel = Math.max(...levels);
  return myLevel < maxLevel; // لا يمكن أن يزيد عن أقل عقار في المجموعة بأكثر من مستوى
}

export function canBuild(state, playerId, propId) {
  const def = state.defs.properties[propId];
  const p = state.props[propId];
  const player = state.players.find((pl) => pl.id === playerId);
  if (!def || !p || !player) return { ok: false, reason: 'العقار غير موجود' };
  if (p.owner !== playerId) return { ok: false, reason: 'العقار ليس ملكك' };
  if (p.mortgaged) return { ok: false, reason: 'العقار مرهون — لا يمكن البناء عليه قبل فك الرهن' };
  if (state.rules.building.requireFullGroup && !ownsEnoughOfGroup(state, playerId, def.group)) {
    return { ok: false, reason: `لازم تملك ${state.rules.building.minGroupOwned} دول من نفس اللون الأول` };
  }
  if (p.hotel) return { ok: false, reason: 'العقار وصل لفندق بالفعل' };
  if (!state.rules.hotelAllowed && p.houses >= state.rules.housesMax) {
    return { ok: false, reason: 'الفنادق غير مسموح بها في هذه القواعد' };
  }
  if (state.rules.building.evenBuild && evenBuildBlocked(state, playerId, propId)) {
    return { ok: false, reason: 'قاعدة البناء المتوازن: طوّر عقاراً آخر في نفس المجموعة أولاً' };
  }
  const cost = nextBuildCost(state, propId);
  if (player.balance < cost) return { ok: false, reason: 'رصيدك لا يكفي للتطوير' };
  return { ok: true, cost };
}

export function nextBuildCost(state, propId) {
  const def = state.defs.properties[propId];
  const p = state.props[propId];
  const dev = def.devCost;
  if (p.houses >= state.rules.housesMax) return dev * 2; // الفندق
  return dev;
}

export function buildingValue(state, propId) {
  const def = state.defs.properties[propId];
  const st = state.props[propId];
  if (!st) return 0;
  if (st.hotel) return def.devCost * 2;
  return (st.houses || 0) * def.devCost;
}

export function propertyValue(state, propId) {
  const def = state.defs.properties[propId];
  const st = state.props[propId];
  if (!def || !st) return 0;
  // العقار المرهون لا يُحتسب بسعره الكامل في الثروة، إنما بفارق قيمته عن الدين
  const base = st.mortgaged ? Math.max(0, def.price - mortgageValue(state, propId)) : def.price;
  return base + buildingValue(state, propId);
}

export function mortgageValue(state, propId) {
  const def = state.defs.properties[propId];
  if (!def) return 0;
  return Math.round(def.price * state.rules.mortgage.ratio);
}

export function mortgageRepayCost(state, propId) {
  const principal = mortgageValue(state, propId);
  const interest = Math.round(principal * state.rules.mortgage.interestRate);
  const fee = Math.round(principal * state.rules.mortgage.feePercent);
  return { principal, interest, fee, total: principal + interest + fee };
}

export function sellToBankValue(state, propId) {
  const def = state.defs.properties[propId];
  const st = state.props[propId];
  if (!def || !st) return 0;
  let value = Math.round(def.price * state.rules.sellToBank.ratio);
  value += Math.round(buildingValue(state, propId) * state.rules.sellHouseRatio);
  return value;
}

export function mortgageDebt(state, playerId) {
  let total = 0;
  for (const id of Object.keys(state.props)) {
    const st = state.props[id];
    if (st.owner === playerId && st.mortgaged) total += mortgageRepayCost(state, id).total;
  }
  return total;
}

export function loanDebt(state, playerId) {
  let total = 0;
  for (const loan of state.loans || []) {
    if (loan.playerId === playerId && loan.status === 'active') total += Math.max(0, loan.dueTotal - loan.paid);
  }
  return total;
}

export function netWorth(state, player, options = {}) {
  const includeDebt = options.includeDebt !== false;
  let total = player.balance;
  for (const id of player.props) {
    total += propertyValue(state, id);
  }
  if (includeDebt) total -= mortgageDebt(state, player.id) + loanDebt(state, player.id);
  return total;
}

export function richestPlayer(state) {
  const alive = state.players.filter((p) => !p.eliminated);
  if (!alive.length) return null;
  return alive.reduce((best, p) => (netWorth(state, p) > netWorth(state, best) ? p : best), alive[0]);
}

export function sellValue(state, propId) {
  const def = state.defs.properties[propId];
  const p = state.props[propId];
  if (p.hotel) return Math.round(def.devCost * 2 * state.rules.sellHouseRatio);
  if (p.houses > 0) return Math.round(def.devCost * state.rules.sellHouseRatio);
  return 0;
}

export function rentalIncome(state, playerId) {
  let total = 0;
  for (const id of Object.keys(state.props)) {
    if (state.props[id].owner === playerId) total += computeRent(state, id);
  }
  return total;
}

export function ownsEnoughOfGroup(state, playerId, group) {
  const ids = Object.keys(state.defs.properties).filter((id) => state.defs.properties[id].group === group);
  const need = Math.min(state.rules.building.minGroupOwned || ids.length, ids.length);
  return ids.filter((id) => state.props[id] && state.props[id].owner === playerId).length >= need;
}
