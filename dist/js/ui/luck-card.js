// كرت الحظ
import * as svg from './svg.js';
import { openModal, closeModal } from './modal.js';
import { effectClass, effectText } from './court-card.js';

export function luckCardHtml(card) {
  return `
  <div class="play-card luck">
    <span class="pc-deck">كروت حظك</span>
    <span class="pc-corner tl">${svg.icon('luck', 24, '#1c53b0')}</span>
    <span class="pc-corner br">${svg.icon('luck', 24, '#1c53b0')}</span>
    <div class="pc-art">${svg.cardArt(card.art, 150)}</div>
    <div class="pc-title">${card.title}</div>
    <div class="pc-desc">${card.description}</div>
    <div class="pc-effect ${effectClass(card.effect.type)}">${effectText(card.effect)}</div>
  </div>`;
}

export function showLuckCard(card, onClose) {
  const entry = openModal({
    title: 'كرت حظ',
    body: luckCardHtml(card),
    footer: '<div class="center"><button class="btn gold" id="card-ok" type="button">تم</button></div>',
    onClose
  });
  entry.modal.querySelector('#card-ok').addEventListener('click', () => closeModal(entry));
  return entry;
}
