// بطاقة العقار (كرت الدولة) مع حالة الرهن والقيمة السوقية
import { escapeHtml } from './player-panel.js';
import { computeRent, canBuild, mortgageValue, mortgageRepayCost, sellToBankValue, buildingValue, nextBuildCost } from '../engine/rules.js';

export function propertyCardHtml(state, propId, opts = {}) {
  const def = state.defs.properties[propId];
  const st = state.props[propId];
  const group = (state.defs.groups && state.defs.groups[def.group]) || { color: '#888', ar: '' };
  const owner = st.owner ? state.players.find((p) => p.id === st.owner) : null;
  const rent = computeRent(state, propId);
  const fullSet = owner ? isFullSet(state, owner.id, def.group) : false;
  const buildInfo = opts.playerId ? canBuild(state, opts.playerId, propId) : { ok: false };
  const level = st.hotel ? 'فندق' : (st.houses ? `${st.houses} بيوت` : 'أرض فضاء');
  const repay = mortgageRepayCost(state, propId);
  return `
  <div class="property-card${st.mortgaged ? ' is-mortgaged' : ''}">
    <div class="pc-band" style="background:${group.color}">
      <img class="flag" src="assets/svg/flags/${def.flag}.svg" alt="">
      <span>${group.ar || 'عقار'}</span>
      ${st.mortgaged ? '<span class="pc-mortgage-flag">مرهون</span>' : ''}
    </div>
    <div class="pc-body">
      <img class="flag-big" src="assets/svg/flags/${def.flag}.svg" alt="علم ${def.ar}">
      <h3>${def.ar}</h3>
      <div class="en">${def.en || ''}</div>
      <div class="pc-rows">
        <div class="pc-row">سعر الشراء<b>${def.price} ج</b></div>
        <div class="pc-row">الإيجار الحالي<b>${rent} ج</b></div>
        <div class="pc-row">الإيجار الأساسي<b>${def.baseRent} ج</b></div>
        <div class="pc-row">${st.hotel ? 'التطوير<b>مكتمل</b>' : `${st.houses >= state.rules.housesMax ? 'تكلفة الفندق' : 'تكلفة البيت'}<b>${nextBuildCost(state, propId)} ج</b>`}</div>
        <div class="pc-row">المستوى<b>${level}</b></div>
        <div class="pc-row">قيمة الرهن<b>${mortgageValue(state, propId)} ج</b></div>
        <div class="pc-row">فك الرهن<b>${repay.total} ج</b></div>
        <div class="pc-row">البيع للبنك<b>${sellToBankValue(state, propId)} ج</b></div>
        <div class="pc-row">قيمة المبنى<b>${buildingValue(state, propId)} ج</b></div>
      </div>
      <div class="pc-owner">
        ${owner ? `المالك: ${escapeHtml(owner.name)}${fullSet ? ' — يملك المجموعة كاملة (إيجار مضاعف)' : ''}${st.mortgaged ? ' — العقار مرهون ولا يُحصَّل منه إيجار' : ''}` : 'العقار متاح للشراء'}
      </div>
      ${opts.price != null && !owner ? `<div class="pc-note">سعرك الآن بعد الخصم: ${opts.price} جنيه</div>` : ''}
      ${buildInfo && !buildInfo.ok && opts.showBuildHint ? `<div class="pc-note">${buildInfo.reason}</div>` : ''}
    </div>
    <div class="pc-actions">${opts.actions || ''}</div>
  </div>`;
}

function isFullSet(state, playerId, group) {
  return Object.keys(state.defs.properties)
    .filter((id) => state.defs.properties[id].group === group)
    .every((id) => state.props[id].owner === playerId);
}

export function ownedListHtml(state, playerId, onPick) {
  const owned = Object.keys(state.props).filter((id) => state.props[id].owner === playerId);
  if (!owned.length) return '<p class="muted">لا تملك عقارات بعد. اشترِ عقاراً عندما تتوقف عليه.</p>';
  return `<div class="owned-list">${owned.map((id) => {
    const def = state.defs.properties[id];
    const st = state.props[id];
    return `<div class="owned-item" data-prop="${id}">
      <img src="assets/svg/flags/${def.flag}.svg" alt="">
      <span class="oi-name">${def.ar}${st.mortgaged ? ' <span class="tag-mini">مرهون</span>' : ''}</span>
      <span class="oi-meta">${st.hotel ? 'فندق' : (st.houses ? st.houses + ' بيوت' : 'بدون مبانٍ')} · إيجار ${computeRent(state, id)} ج</span>
    </div>`;
  }).join('')}</div>`;
}

export function groupLegendHtml(state) {
  const groups = state.defs.groups || {};
  return `<div class="group-legend">${Object.entries(groups).map(([key, g]) => {
    const count = Object.keys(state.defs.properties).filter((id) => state.defs.properties[id].group === key).length;
    return `<span class="group-pill"><i style="background:${g.color}"></i>${g.ar} (${count})</span>`;
  }).join('')}</div>`;
}
