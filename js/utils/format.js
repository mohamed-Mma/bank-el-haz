// دوال تنسيق مشتركة بين الواجهة والمحرك (بدون أي منطق لعبة)
export function fmtMoney(n) {
  return Number(n || 0).toLocaleString('ar-EG');
}

const COLOR_MAP = { red: '#d84343', blue: '#2f6fd0', green: '#2f9e58', orange: '#e08a2e' };

export function colorHex(colorId) {
  return COLOR_MAP[colorId] || colorId || '#888';
}

export function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

export function formatDuration(ms) {
  const total = Math.round((ms || 0) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h} س ${m} د`;
  if (m) return `${m} د ${s} ث`;
  return `${s} ث`;
}
