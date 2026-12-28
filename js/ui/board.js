// بناء اللوحة من بيانات JSON — كل خانة عنصر SVG/HTML مستقل
import { tileGridPosition, GROUPS } from '../data/board-data.js';
import * as svg from './svg.js';
import { colorHex, fmtMoney } from '../utils/format.js';

const TILE_ART = {
  court: 'assets/svg/icons/icon-scales.svg',
  luck: 'assets/svg/dice/dice-pair.svg',
  tax: 'assets/svg/money/coin.svg',
  insurance: 'assets/svg/icons/icon-users.svg'
};

export function buildBoard(root, data, handlers = {}) {
  root.innerHTML = '';
  const tiles = new Map();

  for (const tile of data.layout) {
    const el = document.createElement('div');
    const pos = tileGridPosition(tile.tile);
    el.style.gridColumn = String(pos.col);
    el.style.gridRow = String(pos.row);
    el.dataset.tile = String(tile.tile);
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');

    if (tile.type === 'property') {
      const def = data.properties[tile.ref];
      const group = GROUPS[def.group] || { color: '#888', ar: '' };
      el.className = 'tile property';
      el.innerHTML = `
        <div class="band" style="background:${group.color}"></div>
        <img class="flag" src="assets/svg/flags/${def.flag}.svg" alt="علم ${def.ar}" loading="lazy" decoding="async">
        <div class="name">${def.ar}</div>
        <div class="price">${def.price}</div>
        <div class="buildings"></div>
        <div class="tokens"></div>`;
      el.setAttribute('aria-label', `${def.ar} — ${def.price} جنيه`);
    } else if (tile.corner) {
      el.className = 'tile corner';
      el.innerHTML = `
        <div class="corner-art">${svg.cornerEmblem(tile.type)}</div>
        <div class="tokens"></div>`;
      el.setAttribute('aria-label', tile.ar);
    } else {
      el.className = 'tile special';
      const art = TILE_ART[tile.type];
      el.innerHTML = `
        <div class="band" style="background:#123a80"></div>
        ${art ? `<img class="art" src="${art}" alt="${tile.ar || ''}" loading="lazy">` : ''}
        <div class="name">${tile.ar || ''}</div>
        ${tile.amount ? `<div class="price">${tile.amount}</div>` : ''}
        <div class="tokens"></div>`;
      el.setAttribute('aria-label', tile.ar || tile.type);
    }

    const open = () => handlers.onTileClick && handlers.onTileClick(tile.tile);
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
    root.appendChild(el);
    tiles.set(tile.tile, el);
  }

  // منطقة المركز
  const center = document.createElement('div');
  center.className = 'board-center';
  center.innerHTML = `
    <div class="field-bg">${svg.centerField()}</div>
    <div class="center-deco chest">${svg.treasureChest(150)}</div>
    <div class="center-deco coins">${svg.coinsStack(60)}</div>
    <div class="center-deco notes">${svg.banknotesFan(170)}</div>
    <div class="center-deco gold">${svg.goldBars(110)}</div>
    <div class="center-deco tree1">${svg.tree(90)}</div>
    <div class="center-deco tree2">${svg.tree(90)}</div>
    <div class="center-deco dice">${svg.dicePair(90)}</div>
    <div class="center-deco coin-single">${svg.coin(40)}</div>
    <div class="center-content">
      <div class="center-title">${svg.logoTitle(420)}</div>
      <div class="center-bank">${svg.bankBuilding(300)}</div>
      <div class="center-stats" id="center-stats">
        <div class="center-stat"><b id="cs-treasury">—</b>خزينة البنك</div>
        <div class="center-stat"><b id="cs-distributed">—</b>موزّع</div>
        <div class="center-stat"><b id="cs-collected">—</b>محصّل</div>
      </div>
    </div>`;
  root.appendChild(center);

  return { tiles, center };
}

export function updateBoard(refs, state, options = {}) {
  const { tiles } = refs;

  for (const [index, el] of tiles.entries()) {
    const tile = state.defs.layout[index];
    el.classList.toggle('here', !!state.players.some((p) => p.position === index && !p.eliminated));
    if (tile.type !== 'property') continue;
    const st = state.props[tile.ref];
    const def = state.defs.properties[tile.ref];
    const owner = st.owner ? state.players.find((p) => p.id === st.owner) : null;
    el.classList.toggle('owned', !!owner);
    el.classList.toggle('mortgaged', !!(owner && st.mortgaged));
    if (owner) {
      el.style.setProperty('--owner', colorHex(owner.color));
      el.title = `${def.ar} — ${owner.name}${st.mortgaged ? ' (مرهون)' : ''}`;
    } else {
      el.style.removeProperty('--owner');
      el.title = def.ar;
    }
    let mortgageTag = el.querySelector('.mortgage-tag');
    if (owner && st.mortgaged) {
      if (!mortgageTag) {
        mortgageTag = document.createElement('div');
        mortgageTag.className = 'mortgage-tag';
        mortgageTag.textContent = 'مرهون';
        el.appendChild(mortgageTag);
      }
    } else if (mortgageTag) {
      mortgageTag.remove();
    }
    const buildings = el.querySelector('.buildings');
    if (buildings) {
      let html = '';
      if (st.hotel) html = svg.hotel(16);
      else if (st.houses > 0) html = new Array(st.houses).fill(svg.house(12)).join('');
      if (buildings.dataset.sig !== html) {
        buildings.innerHTML = html;
        buildings.dataset.sig = html;
      }
    }
  }

  // القطع
  const byTile = new Map();
  for (const p of state.players) {
    if (p.eliminated) continue;
    if (!byTile.has(p.position)) byTile.set(p.position, []);
    byTile.get(p.position).push(p);
  }
  for (const [index, el] of tiles.entries()) {
    const holder = el.querySelector('.tokens');
    if (!holder) continue;
    const players = byTile.get(index) || [];
    const activeId = state.players[state.currentIndex]?.id;
    el.classList.toggle('active-here', players.some((p) => p.id === activeId));
    const sig = players.map((p) => p.id).join(',') + '|' + activeId;
    if (holder.dataset.sig === sig) continue;
    holder.dataset.sig = sig;
    holder.innerHTML = players.map((p) => `<span class="pawn${p.id === activeId ? ' active' : ''}${players.length > 1 ? ' crowd' : ''}" style="--c:${colorHex(p.color)}">${svg.token(colorHex(p.color), 16)}</span>`).join('');
  }

  const t = document.getElementById('cs-treasury');
  if (t) {
    document.getElementById('cs-treasury').textContent = state.bank.unlimited ? 'غير محدودة' : fmtMoney(state.bank.treasury);
    document.getElementById('cs-distributed').textContent = fmtMoney(state.bank.distributed);
    document.getElementById('cs-collected').textContent = fmtMoney(state.bank.collected);
  }
}

export { colorHex, fmtMoney };

