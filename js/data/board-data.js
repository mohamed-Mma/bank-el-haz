// تخطيط اللوحة: 40 خانة تسير عكس عقارب الساعة من الزاوية العليا اليسرى (بنك الحظ)
// كل خانة تحتوي على النوع ورقم الخانة، والخصائص تأتي من countries.json
export const BOARD_LAYOUT = [
  { tile: 0,  type: 'start',   ar: 'بنك الحظ',        en: 'START',        corner: true, desc: 'اقبض راتبك عند المرور' },
  { tile: 1,  type: 'property', ref: 'dz' },
  { tile: 2,  type: 'property', ref: 'iq' },
  { tile: 3,  type: 'property', ref: 'ma' },
  { tile: 4,  type: 'insurance', ar: 'شركة التأمين',   amount: 100, desc: 'قسط تأمين للمزود' },
  { tile: 5,  type: 'property', ref: 'fr' },
  { tile: 6,  type: 'property', ref: 'sd' },
  { tile: 7,  type: 'property', ref: 'ke' },
  { tile: 8,  type: 'property', ref: 'om' },
  { tile: 9,  type: 'court',  ar: 'محكمة',            desc: 'اسحب كرت محكمة' },
  { tile: 10, type: 'rest',   ar: 'استراحة الحظ',      en: 'REST',         corner: true, desc: 'لا شيء يحدث' },
  { tile: 11, type: 'property', ref: 'ae' },
  { tile: 12, type: 'property', ref: 'eg' },
  { tile: 13, type: 'court',  ar: 'محكمة',            desc: 'اسحب كرت محكمة' },
  { tile: 14, type: 'property', ref: 'jo' },
  { tile: 15, type: 'luck',   ar: 'حظك',              desc: 'اسحب كرت حظ' },
  { tile: 16, type: 'property', ref: 'ldn' },
  { tile: 17, type: 'property', ref: 'bgd' },
  { tile: 18, type: 'property', ref: 'za' },
  { tile: 19, type: 'property', ref: 'ca' },
  { tile: 20, type: 'jail',   ar: 'السجن',            en: 'JAIL',         corner: true, desc: 'زيارة فقط أو قضاء الحكم' },
  { tile: 21, type: 'property', ref: 'mx' },
  { tile: 22, type: 'property', ref: 'bh' },
  { tile: 23, type: 'property', ref: 'ar' },
  { tile: 24, type: 'property', ref: 'pt' },
  { tile: 25, type: 'court',  ar: 'محكمة',            desc: 'اسحب كرت محكمة' },
  { tile: 26, type: 'property', ref: 'kw' },
  { tile: 27, type: 'luck',   ar: 'حظك',              desc: 'اسحب كرت حظ' },
  { tile: 28, type: 'property', ref: 'gb' },
  { tile: 29, type: 'property', ref: 'es' },
  { tile: 30, type: 'gotoJail', ar: 'اذهب إلى السجن', en: 'GO TO JAIL',   corner: true, desc: 'انتقل إلى السجن' },
  { tile: 31, type: 'property', ref: 'lb' },
  { tile: 32, type: 'luck',   ar: 'حظك',              desc: 'اسحب كرت حظ' },
  { tile: 33, type: 'property', ref: 'de' },
  { tile: 34, type: 'court',  ar: 'محكمة',            desc: 'اسحب كرت محكمة' },
  { tile: 35, type: 'property', ref: 'sn' },
  { tile: 36, type: 'property', ref: 'br' },
  { tile: 37, type: 'tax',    ar: 'ضريبة',            amount: 150, desc: 'ضريبة للبنك' },
  { tile: 38, type: 'luck',   ar: 'حظك',              desc: 'اسحب كرت حظ' },
  { tile: 39, type: 'tax',    ar: 'ضريبة الثروة',      amount: 200, desc: 'ضريبة للبنك' }
];

export const GROUPS = {
  sand:    { ar: 'المجموعة الرملية',  color: '#d8a13c' },
  nile:    { ar: 'المجموعة النيلية',  color: '#2f7fbf' },
  gold:    { ar: 'المجموعة الذهبية',  color: '#c9a227' },
  emerald: { ar: 'المجموعة الزمردية', color: '#1f8a5b' },
  royal:   { ar: 'المجموعة الملكية',  color: '#6b4fa0' }
};

export const JAIL_TILE = 20;
export const START_TILE = 0;

// موضع كل خانة في شبكة 11×11 (صف/عمود من 1)
export function tileGridPosition(tile) {
  if (tile === 0) return { col: 1, row: 1 };
  if (tile < 10) return { col: 1, row: tile + 1 };
  if (tile === 10) return { col: 1, row: 11 };
  if (tile < 20) return { col: tile - 9, row: 11 };
  if (tile === 20) return { col: 11, row: 11 };
  if (tile < 30) return { col: 11, row: 11 - (tile - 20) };
  if (tile === 30) return { col: 11, row: 1 };
  return { col: 11 - (tile - 30), row: 1 };
}

export function sideOf(tile) {
  if (tile === 0 || tile === 10 || tile === 20 || tile === 30) return 'corner';
  if (tile < 10) return 'left';
  if (tile < 20) return 'bottom';
  if (tile < 30) return 'right';
  return 'top';
}
