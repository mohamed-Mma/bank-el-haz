// كرت المحكمة
import * as svg from './svg.js';
import { openModal, closeModal } from './modal.js';

export function courtCardHtml(card) {
  return `
  <div class="play-card court">
    <span class="pc-deck">كروت المحكمة</span>
    <span class="pc-corner tl">${svg.icon('scales', 24, '#8a1a22')}</span>
    <span class="pc-corner br">${svg.icon('scales', 24, '#8a1a22')}</span>
    <div class="pc-art">${svg.cardArt(card.art, 150)}</div>
    <div class="pc-title">${card.title}</div>
    <div class="pc-desc">${card.description}</div>
    <div class="pc-effect ${effectClass(card.effect.type)}">${effectText(card.effect)}</div>
  </div>`;
}

export function effectClass(type) {
  if (type === 'gain') return 'gain';
  if (type === 'pay') return 'pay';
  return '';
}

export function effectText(effect) {
  if (!effect) return '—';
  switch (effect.type) {
    case 'gain': return `اقبض ${effect.value} جنيه`;
    case 'pay': return `ادفع ${effect.value} جنيه`;
    case 'skipTurn': return effect.value > 1 ? `تخطَّ ${effect.value} أدوار` : 'تخطَّ دورك القادم';
    case 'extraTurn': return 'العب دوراً إضافياً';
    case 'nothing':
    case 'noEffect': return 'لا شيء يحدث';
    case 'moveToChoice': return 'اختر دولة للانتقال إليها';
    case 'moveTo': return `انتقل إلى الخانة ${effect.tile}`;
    case 'discountNext': return `خصم ${effect.value}% على الشراء القادم`;
    case 'doubleNextGain': return 'مكسبك القادم مضاعف';
    case 'multiplyBalance': return effect.value >= 1 ? 'يتضاعف رصيدك' : 'ينخفض رصيدك إلى النصف';
    default: return '—';
  }
}

export function showCourtCard(card, onClose) {
  const entry = openModal({
    title: 'كرت محكمة',
    body: courtCardHtml(card),
    footer: '<div class="center"><button class="btn gold" id="card-ok" type="button">تم</button></div>',
    onClose
  });
  entry.modal.querySelector('#card-ok').addEventListener('click', () => closeModal(entry));
  return entry;
}
