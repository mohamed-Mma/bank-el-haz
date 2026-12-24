// كرت الدولة — المجموعة الثالثة المستقلة، لكل عقار كرت بعلمه وسعره
import { escapeHtml } from '../utils/format.js';
import { openModal, closeModal } from './modal.js';
import { computeRent } from '../engine/rules.js';

// معرّف العقار من معرّف الكرت: "country-eg" ← "eg"
export function propertyIdOfCard(card) {
  if (!card) return null;
  if (card.propertyId) return card.propertyId;
  return String(card.id || '').replace(/^country-/, '') || null;
}

export function countryCardHtml(state, card) {
  const propId = propertyIdOfCard(card);
  const def = state.defs.properties[propId];
  if (!def) return `<div class="play-card country"><div class="pc-title">${escapeHtml(card && card.title ? card.title : 'كرت دولة')}</div></div>`;
  const group = (state.defs.groups && state.defs.groups[def.group]) || { color: '#888', ar: '' };
  const st = state.props[propId] || {};
  const owner = st.owner ? state.players.find((p) => p.id === st.owner) : null;
  return `
  <div class="play-card country">
    <span class="pc-deck">كروت الدول</span>
    <div class="cc-flag"><img src="assets/svg/flags/${def.flag}.svg" alt="علم ${def.ar}"></div>
    <div class="pc-title">${def.ar}</div>
    <div class="pc-desc">${def.en || ''} · ${group.ar}</div>
    <div class="cc-rows">
      <div class="pc-row">سعر الشراء<b>${def.price} ج</b></div>
      <div class="pc-row">الإيجار الأساسي<b>${def.baseRent} ج</b></div>
      <div class="pc-row">الإيجار الآن<b>${computeRent(state, propId)} ج</b></div>
      <div class="pc-row">تكلفة التطوير<b>${def.devCost} ج</b></div>
      <div class="pc-row">المالك<b>${owner ? escapeHtml(owner.name) : 'البنك'}</b></div>
    </div>
  </div>`;
}

export function showCountryCard(state, card, onClose) {
  const entry = openModal({
    title: 'كرت دولة',
    body: countryCardHtml(state, card),
    footer: '<div class="center"><button class="btn gold" id="card-ok" type="button">تم</button></div>',
    onClose
  });
  entry.modal.querySelector('#card-ok').addEventListener('click', () => closeModal(entry));
  return entry;
}
