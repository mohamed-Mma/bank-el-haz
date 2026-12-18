// لوحات اللاعبين: الرصيد، الثروة، الرهن، القروض، حالة الاتصال
import { colorHex, fmtMoney } from './board.js';
import { escapeHtml } from '../utils/format.js';
import * as svg from './svg.js';
import { netWorth, mortgageDebt, loanDebt } from '../engine/rules.js';

export function renderPlayers(container, state, options = {}) {
  const currentId = state.players[state.currentIndex] ? state.players[state.currentIndex].id : null;
  container.innerHTML = '';
  for (const p of state.players) {
    const el = document.createElement('div');
    el.className = 'player-panel' + (p.id === currentId ? ' active' : '') + (p.eliminated ? ' out' : '');
    el.dataset.player = p.id;
    const props = p.props.map((id) => {
      const def = state.defs.properties[id];
      const st = state.props[id];
      const group = def ? def.group : '';
      const color = (state.defs.groups && state.defs.groups[group]) ? state.defs.groups[group].color : '#888';
      const mark = st.mortgaged ? 'م' : (st.hotel ? 'F' : (st.houses || ''));
      return `<span class="pp-prop${st.mortgaged ? ' mortgaged' : ''}" style="background:${color}" title="${def ? def.ar : id}${st.mortgaged ? ' (مرهون)' : ''}">${mark}</span>`;
    }).join('');
    const badges = [];
    if (p.inJail) badges.push('<span class="pp-badge jail">في السجن</span>');
    if (p.skipTurns > 0) badges.push('<span class="pp-badge">تخطي دور</span>');
    if (p.flags && p.flags.discountNext) badges.push('<span class="pp-badge">خصم شراء</span>');
    if (p.flags && p.flags.doubleNextGain) badges.push('<span class="pp-badge">مكسب مضاعف</span>');
    const mDebt = mortgageDebt(state, p.id);
    const lDebt = loanDebt(state, p.id);
    if (mDebt > 0) badges.push(`<span class="pp-badge debt">رهن ${fmtMoney(mDebt)}</span>`);
    if (lDebt > 0) badges.push(`<span class="pp-badge debt">قرض ${fmtMoney(lDebt)}</span>`);
    if (p.eliminated) badges.push('<span class="pp-badge jail">خارج اللعبة</span>');
    const isMe = options.myPlayerId && options.myPlayerId === p.id;
    el.innerHTML = `
      <div class="pp-head">
        <span class="pp-dot" style="background:${colorHex(p.color)}"></span>
        <span class="pp-name">${escapeHtml(p.name)}</span>
        ${isMe ? '<span class="pp-you">أنت</span>' : ''}
        ${p.id === currentId ? '<span class="pp-turn">دوره الآن</span>' : ''}
        <span class="pp-conn ${p.connected === false ? 'off' : 'on'}" title="${p.connected === false ? 'غير متصل' : 'متصل'}"></span>
      </div>
      <div class="pp-balance ${p.balance < 200 ? 'low' : ''}">${svg.coin(18)} ${fmtMoney(p.balance)} <small>جنيه</small></div>
      <div class="pp-meta">
        <span>${p.props.length} عقار · ثروة ${fmtMoney(netWorth(state, p))}</span>
        ${badges.join('')}
      </div>
      <div class="pp-props">${props || '<span class="muted">لا يملك عقارات بعد</span>'}</div>`;
    el.addEventListener('click', () => {
      if (options.onPlayerClick) options.onPlayerClick(p.id);
    });
    container.appendChild(el);
  }
}

export { escapeHtml };
