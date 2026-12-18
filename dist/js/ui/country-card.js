// كرت الدولة — المجموعة الثالثة المستقلة، لكل عقار كرت بعلمه وسعره
export function countryCardHtml(state, card) {
  const def = state.defs.properties[card.propertyId];
  const group = (state.defs.groups && state.defs.groups[def.group]) || { color: '#888', ar: '' };
  return `
  <div class="play-card country">
    <span class="pc-deck">كروت الدول</span>
    <div class="cc-flag"><img src="assets/svg/flags/${def.flag}.svg" alt="علم ${def.ar}"></div>
    <div class="pc-title">${def.ar}</div>
    <div class="pc-desc">${def.en || ''} · ${group.ar}</div>
    <div class="cc-rows">
      <div class="pc-row">سعر الشراء<b>${def.price} ج</b></div>
      <div class="pc-row">الإيجار الأساسي<b>${def.baseRent} ج</b></div>
      <div class="pc-row">تكلفة التطوير<b>${def.devCost} ج</b></div>
    </div>
  </div>`;
}
