import { initChat, addChatMessage, showChat, resetChat } from './ui/chat.js';
import { initCall, onCallSignal, showCall, resetCall } from './ui/call.js';
// ============ بنك الحظ — وحدة التحكم الرئيسية ============
import { APP, PLAYER_COLORS } from './config.js';
import { Settings, HistoryStore } from './services/storage/local-storage.js';
import { SaveManager } from './services/storage/save-manager.js';
import { Sound } from './services/sound/sound.js';
import { buildBoard, updateBoard, colorHex, fmtMoney } from './ui/board.js';
import { renderPlayers, escapeHtml } from './ui/player-panel.js';
import { renderDice, animateDice } from './ui/dice-ui.js';
import { openModal, closeModal, closeAllModals, toast } from './ui/modal.js';
import { propertyCardHtml, ownedListHtml, groupLegendHtml } from './ui/property-card.js';
import { showCourtCard } from './ui/court-card.js';
import { showLuckCard } from './ui/luck-card.js';
import { countryCardHtml } from './ui/country-card.js';
import * as svg from './ui/svg.js';
import { createGame, applyAction, resultsOf } from './engine/game-engine.js';
import {
  canBuild, nextBuildCost, mortgageValue, mortgageRepayCost, sellToBankValue,
  rentalIncome, mortgageDebt, loanDebt, netWorth
} from './engine/rules.js';
import { loanStatus, canRequestLoan } from './systems/loans.js';
import { mortgageSummary } from './systems/mortgage.js';
import { financialReport } from './systems/economy.js';
import { HostSession } from './multiplayer/host.js';
import { ClientSession } from './multiplayer/client.js';
import { describeError, qualityLabel, connectionDiagnostics } from './multiplayer/connection-manager.js';
import { isValidRoomCode, normalizeRoomCode } from './multiplayer/protocol.js';
import { hydrateState, snapshotOf } from './multiplayer/synchronization.js';
import { loadIdentity, clearIdentity } from './multiplayer/reconnect.js';
import { formatDuration } from './utils/format.js';

const reduceMotion = () => Settings.all().reducedMotion || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const App = {
  data: null,
  rules: null,
  state: null,
  mode: 'local',
  role: 'local',          // local | host | client
  myPlayerId: null,
  host: null,
  client: null,
  boardRefs: null,
  screen: 'menu',
  setupPlayers: [],
  pendingModal: null,
  lastRenderedTurn: 0,
  busy: false,
  lobby: null,
  isReady: false,
  connState: 'idle',
  rtt: null,
  paused: false,
  lastSnapshotSeq: 0,
  autoSkipTimer: null
};

/* ------------------------------ تحميل البيانات ------------------------------ */
async function loadData() {
  const base = new URL('./data/', import.meta.url);
  const [countries, rulesJson, court, luck, countryCards] = await Promise.all([
    fetch(new URL('countries.json', base)).then((r) => r.json()),
    fetch(new URL('game-rules.json', base)).then((r) => r.json()),
    fetch(new URL('court-cards.json', base)).then((r) => r.json()),
    fetch(new URL('luck-cards.json', base)).then((r) => r.json()),
    fetch(new URL('country-cards.json', base)).then((r) => r.json())
  ]);
  const { BOARD_LAYOUT, GROUPS } = await import('./data/board-data.js');
  const properties = {};
  for (const c of countries) {
    const tier = rulesJson.tiers[c.tier] || rulesJson.tiers.normal;
    properties[c.id] = { ...c, baseRent: tier.baseRent, devCost: tier.devCost, rentMultiplier: 1 };
  }
  App.data = { properties, layout: BOARD_LAYOUT, groups: GROUPS, courtCards: court, luckCards: luck, countryCards };
  App.rules = rulesJson;
  return App.data;
}

/* ------------------------------ التنقل بين الشاشات ------------------------------ */
function showScreen(name) {
  App.screen = name;
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  const el = document.getElementById('screen-' + name);
  if (el) el.classList.add('active');
  const home = document.getElementById('btn-home');
  if (home) home.classList.toggle('hidden', name === 'menu');
  document.getElementById('chip-turn').classList.toggle('hidden', name !== 'game');
  window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
}

/* ------------------------------ القائمة والزخارف ------------------------------ */
function paintMenu() {
  document.getElementById('menu-logo').innerHTML = svg.logoTitle(420);
  document.getElementById('deco-chest').innerHTML = svg.treasureChest(130);
  document.getElementById('deco-notes').innerHTML = svg.banknotesFan(150);
  document.getElementById('deco-dice').innerHTML = svg.dicePair(100);
  document.getElementById('deco-bank').innerHTML = svg.bankBuilding(150);
  document.getElementById('mode-local-icon').innerHTML = svg.icon('users', 54, '#123a80');
  document.getElementById('mode-online-icon').innerHTML = svg.icon('wifi', 54, '#123a80');
  document.getElementById('deck-court').insertAdjacentHTML('afterbegin', svg.icon('scales', 20, '#fff'));
  document.getElementById('deck-luck').insertAdjacentHTML('afterbegin', svg.icon('luck', 20, '#fff'));
  document.getElementById('deck-country').insertAdjacentHTML('afterbegin', svg.icon('home', 20, '#fff'));
  refreshResumeButton();
  refreshSoundButton();
  renderIceDiagnostics();
}

function refreshSoundButton() {
  const btn = document.getElementById('btn-sound');
  btn.innerHTML = Sound.muted ? svg.icon('mute', 18, '#fff') : svg.icon('sound', 18, '#fff');
}

function refreshResumeButton() {
  const btn = document.getElementById('btn-resume');
  const summary = SaveManager.summary();
  if (summary && !summary.ended) {
    btn.classList.remove('hidden');
    btn.textContent = `متابعة اللعبة (${summary.players.join(' × ')} — دور ${summary.turn})`;
  } else {
    btn.classList.add('hidden');
  }
}

function renderIceDiagnostics() {
  const host = document.getElementById('ice-diag');
  if (!host) return;
  const diag = connectionDiagnostics();
  host.innerHTML = diag.lines.map((l) => `<div>${escapeHtml(l)}</div>`).join('');
}

/* ------------------------------ إعداد اللاعبين ------------------------------ */
function initSetup() {
  const saved = Settings.all();
  App.setupPlayers = [
    { name: saved.playerName || 'محمد', color: 'red' },
    { name: 'سارة', color: 'blue' }
  ];
  renderSetup();
  document.getElementById('setup-balance').value = String(saved.startBalance || 1500);
  document.getElementById('setup-turns').value = String(saved.maxTurns || 0);
}

function renderSetup() {
  const host = document.getElementById('setup-players');
  host.innerHTML = App.setupPlayers.map((p, i) => `
    <div class="player-setup-row">
      <span class="dot" style="background:${colorHex(p.color)}"></span>
      <input type="text" maxlength="18" value="${escapeHtml(p.name)}" data-index="${i}" placeholder="اسم اللاعب ${i + 1}" aria-label="اسم اللاعب ${i + 1}">
      <div class="color-pick row">${PLAYER_COLORS.map((c) => `
        <button type="button" class="btn sm ${c.id === p.color ? 'gold' : 'ghost'}" data-color="${c.id}" data-index="${i}"
          style="background:${c.hex};color:#fff;border-color:rgba(0,0,0,.2)" title="${c.ar}">${c.ar}</button>`).join('')}</div>
    </div>`).join('');

  host.querySelectorAll('input').forEach((input) => {
    input.addEventListener('input', (e) => {
      const i = Number(e.target.dataset.index);
      App.setupPlayers[i].name = e.target.value;
    });
  });
  host.querySelectorAll('button[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.index);
      App.setupPlayers[i].color = btn.dataset.color;
      renderSetup();
    });
  });
}

function setupRulesFromForm() {
  const balance = Number(document.getElementById('setup-balance').value) || 1500;
  const maxTurns = Number(document.getElementById('setup-turns').value) || 0;
  const mortgageRatio = Number(document.getElementById('setup-mortgage').value) || 0.5;
  const loanMax = Number(document.getElementById('setup-loan').value) || 800;
  const tradeOn = document.getElementById('setup-trade').value === 'on';
  return {
    startingBalance: balance,
    maxTurns,
    mortgage: { ratio: mortgageRatio },
    loans: { maxAmount: loanMax, maxTotalDebt: Math.round(loanMax * 1.5) },
    trading: { enabled: tradeOn }
  };
}

/* ------------------------------ بدء اللعبة ------------------------------ */
function startLocalGame() {
  const players = App.setupPlayers.filter((p) => p.name.trim()).map((p, i) => ({
    id: 'p' + (i + 1),
    name: p.name.trim().slice(0, 18),
    color: p.color,
    joinOrder: i
  }));
  if (players.length < 2) {
    toast('تحتاج لاعبين اثنين على الأقل', 'err');
    return;
  }
  const used = new Set(players.map((p) => p.color));
  if (used.size !== players.length) {
    toast('كل لاعب يحتاج لوناً مختلفاً', 'err');
    return;
  }
  const rules = setupRulesFromForm();
  Settings.set({ playerName: players[0].name, startBalance: rules.startingBalance, maxTurns: rules.maxTurns, lastMode: 'local' });

  App.mode = 'local';
  App.role = 'local';
  App.myPlayerId = null;
  App.paused = false;
  App.state = createGame(App.data, { players, rules, mode: 'local' });
  SaveManager.save(App.state);
  enterGame();
  toast('بدأت اللعبة — بالتوفيق!', 'ok');
  if (!Settings.all().tutorialSeen) setTimeout(() => openTutorial(true), 500);
}

function enterGame() {
  document.getElementById('chip-mode').textContent = App.mode === 'online' ? 'أونلاين' : 'محلي';
  document.getElementById('chip-room').classList.toggle('hidden', App.mode !== 'online');
  document.getElementById('chip-conn').classList.toggle('hidden', App.mode !== 'online');
  if (App.mode === 'online' && (App.host || App.client)) {
    const code = App.host ? App.host.roomCode : (App.client ? App.client.roomCode : '');
    if (code) document.getElementById('chip-room').textContent = 'غرفة ' + code;
  }
  if (!App.boardRefs) {
    App.boardRefs = buildBoard(document.getElementById('board'), App.data, {
      onTileClick: (tileIndex) => handleTileClick(tileIndex)
    });
  }
  showScreen('game');
  renderAll();
  syncPhaseUI();
}

/* ------------------------------ العرض ------------------------------ */
function setState(state) {
  App.state = state;
  if (App.mode === 'local') SaveManager.save(state);
  if (App.mode === 'online' && state && App.role === 'host' && App.host) {
    SaveManager.saveOnlineSnapshot(snapshotOf(state, App.host.seq, { roomCode: App.host.roomCode, gameId: App.host.gameId }));
  }
}

function renderAll() {
  const state = App.state;
  if (!state) return;
  updateBoard(App.boardRefs, state);
  renderPlayers(document.getElementById('players'), state, {
    onPlayerClick: openPlayerInfo,
    myPlayerId: App.mode === 'online' ? App.myPlayerId : null
  });
  renderBank();
  renderLog();
  renderTurnBar();
  renderTradeBanner();
  showChat(App.mode === 'online');
  showCall(App.mode === 'online');
  const cur = state.players[state.currentIndex];
  document.getElementById('chip-turn').textContent = `دور ${cur.name} · ${state.turnNumber}`;
  document.getElementById('deck-court-count').textContent = ` (${state.decks.court.draw.length})`;
  document.getElementById('deck-luck-count').textContent = ` (${state.decks.luck.draw.length})`;
  document.getElementById('deck-country-count').textContent = state.decks.country ? ` (${state.decks.country.draw.length})` : '';
  renderDice(document.getElementById('dice-area'), state.dice.d1, state.dice.d2);
  updateConnChip();
  scheduleDisconnectedSkip();
}

function renderBank() {
  const b = App.state.bank;
  document.getElementById('bank-treasury').textContent = b.unlimited ? 'غير محدودة' : fmtMoney(b.treasury);
  document.getElementById('bank-distributed').textContent = fmtMoney(b.distributed) + ' ج';
  document.getElementById('bank-collected').textContent = fmtMoney(b.collected) + ' ج';
  const list = b.transactions.slice(-14).reverse();
  const host = document.getElementById('bank-tx');
  host.innerHTML = list.length
    ? list.map((t) => {
      const isIn = t.to === 'bank';
      const who = t.from === 'bank' ? 'البنك' : playerName(t.from);
      const to = t.to === 'bank' ? 'البنك' : playerName(t.to);
      return `<div class="tx-row">
        <span class="kind">${txLabel(t.type)}</span>
        <span>${escapeHtml(who)} ← ${escapeHtml(to)}</span>
        <span class="amt ${isIn ? 'in' : 'out'}">${fmtMoney(t.amount)}</span>
      </div>`;
    }).join('')
    : '<div class="muted">لا توجد معاملات بعد</div>';
}

function txLabel(type) {
  const map = {
    salary: 'راتب', purchase: 'شراء', rent: 'إيجار', tax: 'ضريبة', insurance: 'تأمين',
    develop: 'تطوير', 'card-gain': 'كرت', 'card-pay': 'كرت', bail: 'كفالة',
    'sell-building': 'بيع مبنى', settlement: 'تسوية', mortgage: 'رهن',
    'mortgage-repay': 'فك رهن', loan: 'قرض', 'loan-repay': 'سداد قرض', 'loan-due': 'قسط قرض',
    'loan-interest': 'فائدة قرض', 'mortgage-fee': 'رسوم رهن', 'mortgage-interest': 'فائدة رهن',
    'sell-property': 'بيع للبنك', trade: 'تجارة', 'trade-cash': 'نقد صفقة', 'card-multiply': 'كرت'
  };
  return map[type] || type;
}

function playerName(id) {
  if (id === 'bank') return 'البنك';
  const p = App.state && App.state.players.find((x) => x.id === id);
  return p ? p.name : id;
}

function renderLog() {
  const host = document.getElementById('log-list');
  const rows = App.state.log.slice(-60).reverse();
  host.innerHTML = rows.map((r) => `<div class="log-row k-${r.kind || 'turn'}">${escapeHtml(r.text)}</div>`).join('');
}

function renderTurnBar() {
  const state = App.state;
  const player = state.players[state.currentIndex];
  const bar = document.getElementById('action-bar');
  document.getElementById('turn-who').innerHTML = `دور <span>${escapeHtml(player.name)}</span>`;
  const mine = canIAct(player.id);
  const buttons = [];
  if (state.phase === 'ended') {
    buttons.push('<button class="btn gold" data-action="results" type="button">النتائج</button>');
  } else if (!mine) {
    const label = player.connected === false ? `بانتظار ${escapeHtml(player.name)} (غير متصل)…` : `بانتظار ${escapeHtml(player.name)}…`;
    buttons.push(`<span class="muted">${label}</span>`);
  } else if (state.phase === 'roll') {
    if (player.inJail) {
      buttons.push('<button class="btn red" data-action="roll" type="button">ارمِ النرد (محاولة خروج)</button>');
      buttons.push(`<button class="btn ghost" data-action="payBail" type="button">ادفع كفالة ${state.rules.jailBail}</button>`);
    } else {
      buttons.push('<button class="btn gold" data-action="roll" type="button">ارمِ النرد</button>');
    }
  } else if (state.phase === 'buy') {
    buttons.push('<button class="btn green" data-action="buy" type="button">شراء العقار</button>');
    buttons.push('<button class="btn ghost" data-action="decline" type="button">تخطّي الشراء</button>');
  } else if (state.phase === 'moveChoice') {
    buttons.push('<button class="btn gold" data-action="chooseDest" type="button">اختر الدولة</button>');
  } else if (state.phase === 'end') {
    buttons.push('<button class="btn" data-action="endTurn" type="button">إنهاء الدور</button>');
  }
  if (App.mode === 'online' && App.role === 'host' && player.connected === false && state.phase !== 'ended') {
    buttons.push('<button class="btn ghost sm" data-action="skipDisconnected" type="button">تخطي دور اللاعب غير المتصل</button>');
  }
  bar.innerHTML = buttons.join('');
  bar.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => onActionButton(btn.dataset.action));
  });
}

function renderTradeBanner() {
  const host = document.getElementById('trade-banner');
  if (!host) return;
  const meId = actorId();
  const state = App.state;
  const incoming = state && state.pendingTrades ? state.pendingTrades.filter((t) => t.toId === meId) : [];
  const outgoing = state && state.pendingTrades ? state.pendingTrades.filter((t) => t.fromId === meId) : [];
  if (!incoming.length && !outgoing.length) {
    host.classList.add('hidden');
    host.innerHTML = '';
    return;
  }
  host.classList.remove('hidden');
  const describe = (t) => {
    const from = state.players.find((p) => p.id === t.fromId);
    const to = state.players.find((p) => p.id === t.toId);
    const names = (ids) => ids.map((id) => state.defs.properties[id].ar).join('، ') || 'لا شيء';
    return `${from ? from.name : '?'} يعرض: ${names(t.offer.properties)}${t.offer.cash ? ' + ' + t.offer.cash + ' ج' : ''} — ويطلب: ${names(t.request.properties)}${t.request.cash ? ' + ' + t.request.cash + ' ج' : ''} (${to ? to.name : ''})`;
  };
  host.innerHTML = [
    ...incoming.map((t) => `<div class="trade-offer-row" data-trade="${t.id}">
        <div>${escapeHtml(describe(t))}</div>
        <div class="row">
          <button class="btn green sm" data-trade-accept="${t.id}" type="button">قبول</button>
          <button class="btn ghost sm" data-trade-reject="${t.id}" type="button">رفض</button>
        </div>
      </div>`),
    ...outgoing.map((t) => `<div class="trade-offer-row" data-trade="${t.id}">
        <div>${escapeHtml(describe(t))} — بانتظار الرد</div>
        <div class="row"><button class="btn ghost sm" data-trade-cancel="${t.id}" type="button">إلغاء العرض</button></div>
      </div>`)
  ].join('');
  host.querySelectorAll('[data-trade-accept]').forEach((b) => b.addEventListener('click', () => dispatch({ type: 'acceptTrade', tradeId: b.dataset.tradeAccept })));
  host.querySelectorAll('[data-trade-reject]').forEach((b) => b.addEventListener('click', () => dispatch({ type: 'rejectTrade', tradeId: b.dataset.tradeReject })));
  host.querySelectorAll('[data-trade-cancel]').forEach((b) => b.addEventListener('click', () => dispatch({ type: 'cancelTrade', tradeId: b.dataset.tradeCancel })));
}

function canIAct(playerId) {
  if (!App.state) return false;
  if (App.state.phase === 'ended') return true;
  if (App.mode === 'online' && App.role === 'client') return App.myPlayerId === playerId;
  if (App.mode === 'online' && App.role === 'host') return App.myPlayerId === playerId || playerId === 'host';
  return true; // محلي: نفس الجهاز يتحكم بالدور الحالي
}

function actorId() {
  if (App.mode === 'online') return App.myPlayerId;
  if (!App.state) return null;
  const p = App.state.players[App.state.currentIndex];
  return p ? p.id : null;
}

/* ------------------------------ تنفيذ الإجراءات ------------------------------ */
function dispatch(action) {
  if (!App.state || App.busy) return;
  if (App.paused) { toast('اللعبة متوقفة مؤقتاً', 'err'); return; }
  const current = App.state.players[App.state.currentIndex];
  if (App.mode === 'online') {
    if (App.role === 'host') {
      const res = App.host.submitAction(App.myPlayerId || 'host', action);
      if (!res.ok) { toast(res.error || 'إجراء غير صالح', 'err'); Sound.error(); }
      return;
    }
    if (App.role === 'client') {
      const isResponse = ['proposeTrade', 'acceptTrade', 'rejectTrade', 'cancelTrade'].includes(action.type);
      if (!isResponse && App.myPlayerId !== current.id) { toast('ليس دورك الآن', 'err'); return; }
      App.client.sendAction(action);
      return;
    }
  }
  const res = applyAction(App.state, current.id, action);
  if (!res.ok) { toast(res.error || 'إجراء غير صالح', 'err'); Sound.error(); return; }
  setState(res.state);
  playEvents(res.events);
  renderAll();
  syncPhaseUI();
  if (action.type === 'proposeTrade' && res.trade) askLocalTrade(res.trade);
}

// اللعب على جهاز واحد: الطرف التاني يرد على العرض فوراً من غير ما يستنى دوره
function askLocalTrade(trade) {
  const from = App.state.players.find((p) => p.id === trade.fromId);
  const to = App.state.players.find((p) => p.id === trade.toId);
  const list = (side) => [...side.properties.map((id) => App.state.defs.properties[id].ar), side.cash ? side.cash + ' ج' : '']
    .filter(Boolean).join('، ') || 'لا شيء';
  const entry = openModal({
    title: 'عرض صفقة',
    body: `<p>ادّي الجهاز لـ <b>${escapeHtml(to.name)}</b></p>
      <p>${escapeHtml(from.name)} هيديك: <b>${list(trade.offer)}</b></p><p>وعايز منك: <b>${list(trade.request)}</b></p>`,
    footer: '<div class="row end"><button class="btn ghost" id="lt-no" type="button">رفض</button><button class="btn green" id="lt-yes" type="button">قبول</button></div>'
  });
  const answer = (type) => {
    closeModal(entry);
    const res = applyAction(App.state, to.id, { type, tradeId: trade.id });
    if (!res.ok) { toast(res.error, 'err'); return; }
    setState(res.state);
    playEvents(res.events);
    renderAll();
    syncPhaseUI();
  };
  entry.modal.querySelector('#lt-no').addEventListener('click', () => answer('rejectTrade'));
  entry.modal.querySelector('#lt-yes').addEventListener('click', () => answer('acceptTrade'));
}

function onActionButton(action) {
  Sound.unlock();
  if (action === 'results') { showResults(); return; }
  if (action === 'chooseDest') { openDestinationPicker(); return; }
  if (action === 'skipDisconnected') {
    const p = App.state.players[App.state.currentIndex];
    dispatch({ type: 'skipDisconnected', targetId: p.id });
    return;
  }
  dispatch({ type: action });
}

/* ------------------------------ الأحداث والحركات ------------------------------ */
function playEvents(events) {
  if (!events || !events.length) return;
  const dice = events.find((e) => e.type === 'dice');
  for (const ev of events) {
    switch (ev.type) {
      case 'dice': Sound.dice(); break;
      case 'move': Sound.move(); break;
      case 'money':
        if (ev.to === 'bank') Sound.moneyOut(); else Sound.moneyIn();
        break;
      case 'card': Sound.card(); showCardEvent(ev.card, ev.deck); break;
      case 'country-card': break;
      case 'purchase': Sound.buy(); break;
      case 'build': Sound.build(); break;
      case 'mortgage': toast(`${playerName(ev.playerId)} رهن عقاراً مقابل ${ev.amount} جنيه`); break;
      case 'mortgage-repay': toast(`${playerName(ev.playerId)} فك الرهن بـ ${ev.amount} جنيه`); break;
      case 'loan': toast(`${playerName(ev.playerId)} حصل على قرض ${ev.amount} جنيه`); break;
      case 'loan-due': toast(`خصم قسط قرض من ${playerName(ev.playerId)}: ${ev.amount} جنيه`, 'err'); break;
      case 'sell-property': toast(`${playerName(ev.playerId)} باع عقاراً للبنك بـ ${ev.amount} جنيه`); break;
      case 'trade-accepted': toast('تمت صفقة بين لاعبين'); break;
      case 'trade-offer': toast('وصلك عرض صفقة جديد'); break;
      case 'bankrupt':
      case 'eliminated': Sound.eliminated(); toast(`${playerName(ev.playerId)} خرج من اللعبة`, 'err', 3600); break;
      case 'win': Sound.victory(); break;
      case 'rent-skipped': toast('العقار مرهون — لا إيجار'); break;
      default: break;
    }
  }
  if (dice && !reduceMotion()) {
    animateDice(document.getElementById('dice-area'), dice.d1, dice.d2);
  }
}

function showCardEvent(card, deck) {
  if (!card) return;
  const delay = reduceMotion() ? 0 : 260 * (Sound.speedFactor ? Sound.speedFactor() : 1);
  setTimeout(() => {
    if (deck === 'court') showCourtCard(card);
    else if (deck === 'luck') showLuckCard(card);
  }, delay);
}

/* ------------------------------ واجهة المرحلة ------------------------------ */
function syncPhaseUI() {
  const state = App.state;
  if (!state) return;
  const player = state.players[state.currentIndex];
  if (state.phase === 'buy' && state.pending && state.pending.type === 'purchase') {
    if (canIAct(player.id)) openPurchaseModal(state.pending.propertyId);
  } else if (state.phase === 'moveChoice' && canIAct(player.id)) {
    openDestinationPicker();
  } else if (state.phase === 'ended') {
    closeAllModals();
    showResults();
  }
}

/* ------------------------------ نوافذ العقارات ------------------------------ */
function openPurchaseModal(propId) {
  if (App.pendingModal === 'purchase:' + propId) return;
  App.pendingModal = 'purchase:' + propId;
  const state = App.state;
  const player = state.players[state.currentIndex];
  const def = state.defs.properties[propId];
  const price = state.pending.price;
  const affordable = player.balance >= price;
  const body = propertyCardHtml(state, propId, {
    playerId: player.id,
    price,
    actions: `
      <button class="btn green" id="pc-buy" type="button" ${affordable ? '' : 'disabled'}>اشترِ بـ ${price} ج</button>
      <button class="btn ghost" id="pc-decline" type="button">لا، شكراً</button>`
  }) + (affordable ? '' : `<p class="center muted">رصيدك ${fmtMoney(player.balance)} جنيه — لا يكفي لشراء ${def.ar}.</p>`);
  const entry = openModal({
    title: 'عقار متاح للشراء',
    body,
    onClose: () => { App.pendingModal = null; }
  });
  entry.modal.querySelector('#pc-decline').addEventListener('click', () => {
    closeModal(entry);
    dispatch({ type: 'decline' });
  });
  const buyBtn = entry.modal.querySelector('#pc-buy');
  if (buyBtn) {
    buyBtn.addEventListener('click', () => {
      closeModal(entry);
      dispatch({ type: 'buy' });
    });
  }
}

function openPropertyDetails(propId) {
  const state = App.state;
  const st = state.props[propId];
  const meId = actorId();
  const mine = st.owner && st.owner === meId;
  const myTurn = App.mode === 'online' ? (App.role === 'host' ? App.myPlayerId === state.players[state.currentIndex].id : App.myPlayerId === state.players[state.currentIndex].id) : true;
  const canManage = mine && myTurn && (state.phase === 'end' || state.phase === 'roll') && !App.paused;
  const check = canBuild(state, st.owner || '', propId);
  const actions = [];
  if (canManage && check.ok) {
    actions.push(`<button class="btn green" id="pc-build" type="button">طوّر (${nextBuildCost(state, propId)} ج)</button>`);
  }
  if (canManage && (st.houses > 0 || st.hotel)) {
    actions.push('<button class="btn ghost" id="pc-sell" type="button">بِع مبنى</button>');
  }
  if (canManage && !st.mortgaged && !st.houses && !st.hotel) {
    actions.push(`<button class="btn ghost" id="pc-mortgage" type="button">ارهن (${mortgageValue(state, propId)} ج)</button>`);
  }
  if (canManage && st.mortgaged) {
    const cost = mortgageRepayCost(state, propId).total;
    actions.push(`<button class="btn ghost" id="pc-repay" type="button">افك الرهن (${cost} ج)</button>`);
  }
  if (canManage && !st.mortgaged) {
    actions.push(`<button class="btn ghost" id="pc-sellbank" type="button">بِع للبنك (${sellToBankValue(state, propId)} ج)</button>`);
  }
  if (canManage && state.players.length > 1) {
    actions.push('<button class="btn ghost" id="pc-trade" type="button">اعرضها للتجارة</button>');
  }
  const entry = openModal({
    title: 'تفاصيل العقار',
    body: propertyCardHtml(state, propId, { playerId: st.owner || '', actions: actions.join(''), showBuildHint: !!mine })
  });
  const on = (id, fn) => {
    const btn = entry.modal.querySelector(id);
    if (btn) btn.addEventListener('click', () => { closeModal(entry); fn(); });
  };
  on('#pc-build', () => dispatch({ type: 'build', propertyId: propId }));
  on('#pc-sell', () => dispatch({ type: 'sellHouse', propertyId: propId }));
  on('#pc-mortgage', () => dispatch({ type: 'mortgage', propertyId: propId }));
  on('#pc-repay', () => dispatch({ type: 'repayMortgage', propertyId: propId }));
  on('#pc-sellbank', () => confirmDialog('بيع العقار للبنك', `ستبيع ${state.defs.properties[propId].ar} للبنك مقابل ${sellToBankValue(state, propId)} جنيه. هل أنت متأكد؟`, () => dispatch({ type: 'sellProperty', propertyId: propId })));
  on('#pc-trade', () => openTradeModal(propId));
}

function handleTileClick(tileIndex) {
  const tile = App.data.layout[tileIndex];
  if (!tile) return;
  if (tile.type === 'property') {
    openPropertyDetails(tile.ref);
  } else {
    const info = {
      court: 'خانة محكمة: اسحب كرت محكمة عند الوقوف عليها.',
      luck: 'خانة حظك: اسحب كرت حظ عند الوقوف عليها.',
      tax: `خانة ضريبة: ادفع ${tile.amount} جنيه للبنك.`,
      insurance: `شركة التأمين: ادفع ${tile.amount} جنيه قسط تأمين.`,
      jail: 'السجن: زيارة فقط، أو انتظار انتهاء الحكم إن دخلت بالسجن.',
      gotoJail: 'اذهب إلى السجن: تنتقل مباشرة إلى خانة السجن.',
      start: 'البداية: تمر عليها فتقبض راتبك.',
      rest: 'استراحة: لا شيء يحدث.'
    }[tile.type] || '';
    openModal({ title: tile.ar || tile.type, body: `<p>${info}</p>` });
  }
}

function openPlayerInfo(playerId) {
  const state = App.state;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return;
  const owned = player.props.length
    ? ownedListHtml(state, playerId)
    : '<p class="muted">لا يملك عقارات.</p>';
  const loans = loanStatus(state, playerId);
  const ms = mortgageSummary(state, playerId);
  const entry = openModal({
    title: escapeHtml(player.name),
    body: `<div class="stat-grid">
        <div class="stat-box"><b>${fmtMoney(player.balance)}</b><span>الرصيد</span></div>
        <div class="stat-box"><b>${fmtMoney(netWorth(state, player))}</b><span>الثروة الصافية</span></div>
        <div class="stat-box"><b>${fmtMoney(rentalIncome(state, playerId))}</b><span>دخل الإيجار المتوقع</span></div>
        <div class="stat-box"><b>${fmtMoney(ms.debt)}</b><span>دين الرهن</span></div>
        <div class="stat-box"><b>${fmtMoney(loans.debt)}</b><span>دين القروض</span></div>
        <div class="stat-box"><b>${player.props.length}</b><span>عقارات (${ms.mortgaged} مرهون)</span></div>
      </div>
      <p>${player.inJail ? 'في السجن' : 'خارج السجن'}${player.eliminated ? ' · خارج اللعبة' : ''}${player.connected === false ? ' · غير متصل' : ''}</p>
      ${owned}`
  });
  entry.modal.querySelectorAll('.owned-item').forEach((el) => {
    el.addEventListener('click', () => { closeModal(entry); openPropertyDetails(el.dataset.prop); });
  });
}

function openDestinationPicker() {
  if (document.getElementById('dest-modal')) return;
  const state = App.state;
  const options = state.defs.layout.filter((t) => t.type === 'property');
  const body = `<p class="muted">اختر الدولة التي تريد الانتقال إليها (لا تحصل على راتب المرور).</p>
    <div class="dest-grid">${options.map((t) => {
    const def = state.defs.properties[t.ref];
    const owner = state.props[t.ref].owner;
    return `<button class="dest-item" data-tile="${t.tile}" type="button">
        <img src="assets/svg/flags/${def.flag}.svg" alt="">
        <span>${def.ar}</span>
        <span class="muted" style="font-size:10px">${owner ? 'مملوك' : def.price + ' ج'}</span>
      </button>`;
  }).join('')}</div>`;
  const entry = openModal({ title: 'رحلة مجانية', body, wide: true });
  entry.modal.id = 'dest-modal';
  entry.modal.querySelectorAll('.dest-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeModal(entry);
      dispatch({ type: 'chooseDestination', tile: Number(btn.dataset.tile) });
    });
  });
}

function confirmDialog(title, message, onYes, yesLabel = 'تأكيد') {
  const entry = openModal({
    title,
    body: `<p>${escapeHtml(message)}</p>`,
    footer: `<div class="row end">
      <button class="btn ghost" id="cf-no" type="button">إلغاء</button>
      <button class="btn gold" id="cf-yes" type="button">${escapeHtml(yesLabel)}</button>
    </div>`
  });
  entry.modal.querySelector('#cf-no').addEventListener('click', () => closeModal(entry));
  entry.modal.querySelector('#cf-yes').addEventListener('click', () => { closeModal(entry); onYes(); });
}

/* ------------------------------ شاشة النتائج ------------------------------ */

function showResults() {
  const state = App.state;
  const res = resultsOf(state);
  const banner = document.getElementById('winner-banner');
  const winner = state.players.find((p) => p.id === state.winnerId);
  if (winner) {
    banner.innerHTML = `${svg.icon('trophy', 74, '#3b2a02')}<h2>${escapeHtml(winner.name)} فاز باللعبة!</h2>
      <p>${state.endReason === 'turns' ? 'انتهت المدة المحددة، والفائز صاحب أعلى ثروة.' : 'آخر لاعب صامد في اللعبة.'}</p>`;
  } else {
    banner.innerHTML = `<h2>انتهت اللعبة</h2><p>لا يوجد فائز.</p>`;
  }
  document.getElementById('results-summary').innerHTML = `
    <div class="rs-line"><span>مدة المباراة</span><b>${formatDuration(res.durationMs)}</b></div>
    <div class="rs-line"><span>عدد الأدوار</span><b>${res.turns}</b></div>
    <div class="rs-line"><span>عدد المعاملات المالية</span><b>${res.totals.transactions}</b></div>
    <div class="rs-line"><span>إجمالي الإيجارات المدفوعة</span><b>${fmtMoney(res.totals.rentPaid)} ج</b></div>
    <div class="rs-line"><span>إجمالي الضرائب</span><b>${fmtMoney(res.totals.taxes)} ج</b></div>
    <div class="rs-line"><span>الرهون العقارية القائمة</span><b>${res.totals.mortgages} (${fmtMoney(res.totals.mortgageDebt)} ج)</b></div>
    <div class="rs-line"><span>القروض القائمة</span><b>${fmtMoney(res.totals.loanDebt)} ج</b></div>
    <div class="rs-line"><span>الصفقات المكتملة</span><b>${res.totals.trades}</b></div>
    <div class="rs-line"><span>الكروت المسحوبة</span><b>${res.totals.cardsDrawn}</b></div>`;
  document.getElementById('results-table').innerHTML = `
    <thead><tr><th>اللاعب</th><th>الرصيد</th><th>قيمة العقارات</th><th>دين الرهن</th><th>دين القروض</th><th>الثروة</th><th>إيجار مدفوع</th><th>إيجار مقبوض</th><th>الحالة</th></tr></thead>
    <tbody>${res.players.map((r) => `<tr class="${winner && r.id === winner.id ? 'win' : ''}">
      <td>${escapeHtml(r.name)}</td><td>${fmtMoney(r.balance)} ج</td><td>${fmtMoney(r.propertyValue)} ج</td>
      <td>${fmtMoney(r.mortgageDebt)} ج</td><td>${fmtMoney(r.loanDebt)} ج</td><td><b>${fmtMoney(r.netWorth)} ج</b></td>
      <td>${fmtMoney(r.rentPaid)} ج</td><td>${fmtMoney(r.rentReceived)} ج</td><td>${r.eliminated ? 'خرج' : 'صامد'}</td></tr>`).join('')}</tbody>`;
  showScreen('results');
  if (state.phase === 'ended' && !state._saved) {
    state._saved = true;
    HistoryStore.add({
      date: new Date().toISOString(),
      mode: state.mode,
      players: state.players.map((p) => p.name),
      winner: winner ? winner.name : null,
      turns: state.turnNumber,
      transactions: res.totals.transactions,
      durationMs: res.durationMs
    });
    SaveManager.clear();
    SaveManager.clearOnlineSnapshot();
    refreshResumeButton();
  }
}

/* ------------------------------ الأونلاين ------------------------------ */
function updateConnChip() {
  const chip = document.getElementById('chip-conn');
  if (!chip) return;
  if (App.mode !== 'online') { chip.classList.add('hidden'); return; }
  chip.classList.remove('hidden');
  const q = qualityLabel(App.rtt, App.paused ? 'paused' : App.connState);
  chip.textContent = q.label + (App.rtt != null && App.connState === 'connected' ? ` ${Math.round(App.rtt)}ms` : '');
  chip.className = 'chip conn ' + q.kind;
}

function showConnBanner(text, kind = 'warn', sticky = false) {
  const el = document.getElementById('conn-banner');
  if (!el) return;
  if (!text) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.className = 'status-banner ' + kind;
  el.textContent = text;
  if (!sticky) setTimeout(() => { if (el.textContent === text) { el.classList.add('hidden'); el.textContent = ''; } }, 4000);
}

function showPause(reason) {
  App.paused = true;
  const overlay = document.getElementById('pause-overlay');
  document.getElementById('pause-reason').textContent = reason || 'انقطع اتصال المضيف.';
  overlay.classList.remove('hidden');
  updateConnChip();
}

function hidePause() {
  App.paused = false;
  document.getElementById('pause-overlay').classList.add('hidden');
  updateConnChip();
}

function scheduleDisconnectedSkip() {
  if (App.mode !== 'online' || App.role !== 'host' || !App.state || App.state.phase === 'ended') return;
  const cur = App.state.players[App.state.currentIndex];
  if (!cur || cur.connected !== false) {
    if (App.autoSkipTimer) { clearTimeout(App.autoSkipTimer); App.autoSkipTimer = null; }
    return;
  }
  if (App.autoSkipTimer) return;
  App.autoSkipTimer = setTimeout(() => {
    App.autoSkipTimer = null;
    if (!App.state || App.role !== 'host') return;
    const p = App.state.players[App.state.currentIndex];
    if (p && p.connected === false) {
      toast('تخطي دور لاعب غير متصل', '', 3000);
      App.host.submitAction(App.myPlayerId || 'host', { type: 'skipDisconnected', targetId: p.id });
    }
  }, APP.disconnectedSkipMs);
}

function hostCallbacks(statusEl) {
  return {
    onLobby: (lobby) => { App.lobby = lobby; renderLobby(lobby, true); },
    onState: (state, events) => {
      setState(state);
      if (App.screen !== 'game') enterGame();
      playEvents(events);
      renderAll();
      syncPhaseUI();
    },
    onError: (err) => {
      const msg = describeError(err);
      if (statusEl) statusEl.innerHTML = `<div class="status-banner err">${msg}</div>`;
      else showConnBanner(msg, 'warn');
    },
    onPeerStatus: (s) => {
      App.connState = s === 'open' ? 'connected' : 'reconnecting';
      updateConnChip();
      if (s === 'offline' || s === 'disconnected') {
        showConnBanner('انقطع الاتصال بخادم الإشارات. اللاعبون المتصلون يمكنهم الاستمرار، لكن لا يمكن انضمام لاعب جديد.', 'warn', true);
      }
    },
    onPlayers: (players) => { if (App.host) App.lobby = { ...(App.lobby || {}), players }; },
    onChat: (chat) => addChatMessage(chat, chat.playerId === App.myPlayerId),
    onCall: onCallSignal,
    onPaused: (paused, reason) => { if (paused) showPause(reason); else hidePause(); }
  };
}

async function createRoom() {
  const name = (document.getElementById('create-name').value || '').trim() || 'المضيف';
  const color = App.createColor || 'red';
  const status = document.getElementById('create-status');
  status.innerHTML = '<div class="status-banner info">جارٍ إنشاء الغرفة والاتصال بخادم الإشارات…</div>';
  App.mode = 'online';
  App.role = 'host';
  App.myPlayerId = 'host';
  App.paused = false;
  const rules = setupRulesFromForm();
  const host = new HostSession({
    data: App.data,
    rules,
    maxPlayers: APP.maxPlayers,
    hostName: name,
    hostColor: color,
    ...hostCallbacks(status)
  });
  App.host = host;
  try {
    const code = await host.createRoom();
    document.getElementById('chip-room').textContent = 'غرفة ' + code;
    document.getElementById('chip-room').classList.remove('hidden');
    document.getElementById('lobby-code').textContent = code;
    document.getElementById('lobby-status').innerHTML = '<div class="status-banner ok">الغرفة جاهزة. شارك الرمز مع أصحابك.</div>';
    document.getElementById('lobby-start').classList.remove('hidden');
    document.getElementById('lobby-host-tools').classList.remove('hidden');
    renderLobby({
      roomCode: code,
      hostId: 'host',
      players: [{ id: 'host', name, color, connected: true, isHost: true, ready: true }],
      maxPlayers: APP.maxPlayers,
      locked: false
    }, true);
    showScreen('lobby');
  } catch (err) {
    status.innerHTML = `<div class="status-banner err">${describeError(err)}</div>`;
    App.mode = 'local';
    App.role = 'local';
  }
}

function clientCallbacks(statusEl) {
  return {
    onLobby: (lobby) => {
      App.lobby = lobby;
      if (App.screen !== 'lobby' && App.screen !== 'game') showScreen('lobby');
      renderLobby(lobby, false);
    },
    onStart: (payload) => {
      setState(hydrateState(payload.state, App.data));
      enterGame();
    },
    onState: (payload, events, meta) => {
      setState(hydrateState(payload.state, App.data));
      if (meta && meta.paused) showPause('المضيف أوقف اللعبة مؤقتاً.'); else if (App.paused) hidePause();
      playEvents(events);
      renderAll();
      syncPhaseUI();
    },
    onReject: (reason) => {
      const msg = describeError(reason);
      if (statusEl) statusEl.innerHTML = `<div class="status-banner err">${msg}</div>`;
      else toast(msg, 'err', 5000);
      // الرفض لا ينهي جلسة قائمة بالفعل (قد يكون رفضاً عابراً أثناء إعادة الاتصال)
      const established = App.client && App.client.playerId;
      if (!established) {
        App.role = 'local';
        if (App.client) { App.client.leave(); App.client = null; }
      }
    },
    onError: (err) => {
      const msg = describeError(err);
      if (statusEl) statusEl.innerHTML = `<div class="status-banner err">${msg}</div>`;
      else toast(msg, 'err', 4500);
    },
    onHostLeft: () => {
      toast('غادر المضيف الغرفة', 'err', 5000);
    },
    onStatus: (s) => {
      App.connState = s.startsWith('reconnecting') ? 'reconnecting' : s;
      updateConnChip();
      if (s === 'reconnecting') showConnBanner('انقطع الاتصال بالمضيف — جارٍ إعادة المحاولة…', 'warn', true);
      else if (s === 'migrating') showConnBanner('جارٍ ترحيل دور المضيف إلى لاعب آخر…', 'info', true);
      else if (s === 'connected') showConnBanner('', 'ok');
    },
    onQuality: (rtt) => { App.rtt = rtt; updateConnChip(); },
    onChat: (chat) => addChatMessage(chat, chat.playerId === App.myPlayerId),
    onCall: onCallSignal,
    onPaused: (reason) => showPause(reason),
    onResumed: () => { hidePause(); toast('استؤنفت اللعبة', 'ok'); },
    onKicked: (reason) => {
      toast(reason, 'err', 6000);
      App.client = null;
      App.role = 'local';
      showScreen('menu');
    },
    onBecomeHost: (payload) => becomeHost(payload),
    onAck: (p) => {
      App.myPlayerId = p.playerId;
      document.getElementById('chip-room').textContent = 'غرفة ' + (App.client ? App.client.roomCode : '');
      document.getElementById('chip-room').classList.remove('hidden');
      if (statusEl) statusEl.innerHTML = '<div class="status-banner ok">تم الاتصال. بانتظار بدء المضيف.</div>';
    }
  };
}

async function joinRoom() {
  const code = normalizeRoomCode(document.getElementById('join-code').value);
  const name = (document.getElementById('join-name').value || '').trim() || 'لاعب';
  const color = App.joinColor || 'blue';
  const status = document.getElementById('join-status');
  if (!isValidRoomCode(code)) {
    status.innerHTML = `<div class="status-banner err">رمز الغرفة يجب أن يكون ${APP.roomCodeLength} حروف أو أرقام.</div>`;
    return;
  }
  status.innerHTML = '<div class="status-banner info">جارٍ الاتصال بالغرفة…</div>';
  // إغلاق أي جلسة عميل قديمة قبل محاولة انضمام جديدة (منع اتصال مزدوج)
  if (App.client) { App.client.leave(); App.client = null; }
  App.mode = 'online';
  App.role = 'client';
  App.paused = false;
  const identity = loadIdentity(code);
  const client = new ClientSession(clientCallbacks(status));
  client.profile = { name, color, playerId: identity ? identity.playerId : null, token: identity ? identity.token : null };
  App.client = client;
  try {
    await client.join(code, client.profile);
    document.getElementById('lobby-code').textContent = code;
    document.getElementById('lobby-start').classList.add('hidden');
    document.getElementById('lobby-host-tools').classList.add('hidden');
    showScreen('lobby');
  } catch (err) {
    status.innerHTML = `<div class="status-banner err">${describeError(err)}</div>`;
    App.role = 'local';
  }
}

// يصبح العميل مضيفاً جديداً بعد ترحيل آمن
async function becomeHost({ roomCode, gameId, snapshot }) {
  const state = hydrateState(snapshot.state, App.data);
  const me = state.players.find((p) => p.id === App.myPlayerId);
  const host = new HostSession({
    data: App.data,
    rules: state.rules,
    maxPlayers: 4,
    hostName: me ? me.name : 'المضيف',
    hostColor: me ? me.color : 'red',
    ...hostCallbacks(null)
  });
  host.myPlayerId = App.myPlayerId;
  if (App.client) { App.client.leave(); App.client = null; }
  await host.resume({
    roomCode,
    gameId,
    state,
    players: snapshot.roster || snapshot.players || state.players.map((p) => ({ id: p.id, name: p.name, color: p.color, connected: p.connected, joinOrder: p.joinOrder })),
    seq: snapshot.seq
  });
  App.host = host;
  App.role = 'host';
  App.mode = 'online';
  App.paused = false;
  hidePause();
  setState(state);
  enterGame();
  renderAll();
  toast('تم ترحيل دور المضيف إليك — اللعبة مستمرة من نفس الحالة', 'ok', 5000);
  showConnBanner('أنت المضيف الجديد للغرفة. اللاعبون سيعيدون الاتصال تلقائياً.', 'ok', true);
}

function renderLobby(lobby, isHost) {
  if (!lobby) return;
  document.getElementById('lobby-code').textContent = lobby.roomCode || '----';
  document.getElementById('lobby-count').textContent = String(lobby.players.length);
  document.getElementById('lobby-max-label').textContent = String(lobby.maxPlayers || APP.maxPlayers);
  document.getElementById('lobby-players').innerHTML = lobby.players.map((p) => `
    <div class="lobby-player" data-player="${p.id}">
      <span class="lp-dot" style="background:${colorHex(p.color)}"></span>
      <span class="lp-name">${escapeHtml(p.name)}</span>
      ${p.isHost ? '<span class="lp-tag host">المضيف</span>' : '<span class="lp-tag">لاعب</span>'}
      <span class="lp-ready ${p.ready ? '' : 'no'}">${p.ready ? 'جاهز' : 'غير جاهز'}</span>
      <span class="lp-status ${p.connected ? '' : 'off'}">
        <i class="${p.connected ? 'dot-live' : 'dot-off'}"></i>${p.connected ? 'متصل' : 'غير متصل'}
      </span>
      ${isHost && !p.isHost && !lobby.started ? `<span class="lp-actions"><button class="btn ghost sm" data-kick="${p.id}" type="button">إخراج</button></span>` : ''}
    </div>`).join('');
  document.querySelectorAll('[data-kick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!App.host) return;
      const res = App.host.kick(btn.dataset.kick);
      if (!res.ok) toast(res.reason, 'err');
    });
  });
  const startBtn = document.getElementById('lobby-start');
  startBtn.classList.toggle('hidden', !isHost);
  const connected = lobby.players.filter((p) => p.connected).length;
  startBtn.disabled = connected < 2;
  startBtn.textContent = connected < 2 ? 'بانتظار لاعبين (٢ على الأقل)' : 'ابدأ اللعبة';
  const lock = document.getElementById('lobby-lock');
  if (lock) lock.checked = !!lobby.locked;
  const maxSel = document.getElementById('lobby-max');
  if (maxSel) maxSel.value = String(lobby.maxPlayers || APP.maxPlayers);
  document.getElementById('lobby-host-tools').classList.toggle('hidden', !isHost);
}

function startHostGame() {
  if (!App.host) return;
  const lobby = App.lobby;
  const notReady = lobby ? lobby.players.filter((p) => p.connected && !p.isHost && !p.ready) : [];
  const start = () => {
    try {
      App.host.startGame();
    } catch (err) {
      toast(err.message || 'تعذّر بدء اللعبة', 'err');
    }
  };
  if (notReady.length) {
    confirmDialog('بعض اللاعبين غير جاهزين', `اللاعبون: ${notReady.map((p) => p.name).join('، ')} — هل تبدأ اللعبة على أي حال؟`, start, 'ابدأ على أي حال');
    return;
  }
  start();
}

/* ------------------------------ البنك والقروض والرهن والتجارة ------------------------------ */
function openBankDashboard() {
  const state = App.state;
  const r = financialReport(state);
  const body = `
    <div class="stat-grid">
      <div class="stat-box"><b>${r.unlimited ? 'غير محدودة' : fmtMoney(r.treasury)}</b><span>خزينة البنك</span></div>
      <div class="stat-box"><b>${fmtMoney(r.circulation)}</b><span>إجمالي المال المتداول</span></div>
      <div class="stat-box"><b>${fmtMoney(r.balances)}</b><span>إجمالي أرصدة اللاعبين</span></div>
      <div class="stat-box"><b>${fmtMoney(r.distributed)}</b><span>موزّع من البنك</span></div>
      <div class="stat-box"><b>${fmtMoney(r.collected)}</b><span>محصّل للبنك</span></div>
      <div class="stat-box"><b>${fmtMoney(r.mortgages)}</b><span>إجمالي الرهون</span></div>
      <div class="stat-box"><b>${fmtMoney(r.loans)}</b><span>إجمالي القروض القائمة</span></div>
      <div class="stat-box"><b>${fmtMoney(r.rent)}</b><span>إجمالي الإيجارات</span></div>
      <div class="stat-box"><b>${fmtMoney(r.taxes)}</b><span>إجمالي الضرائب</span></div>
      <div class="stat-box"><b>${r.transactions}</b><span>عدد المعاملات</span></div>
    </div>
    <p class="muted">كل عملية مالية تمر من دالة دفع واحدة تُسجَّل في الدفتر: لا يوجد إنشاء أو إفناء صامت للمال.</p>`;
  openModal({ title: 'لوحة البنك المركزي', body, wide: true });
}

function openReports() {
  const state = App.state;
  const r = financialReport(state);
  const rows = Object.entries(r.byType).sort((a, b) => b[1].amount - a[1].amount);
  const body = `
    <div class="stat-grid">
      <div class="stat-box"><b>${fmtMoney(r.circulation)}</b><span>المال المتداول</span></div>
      <div class="stat-box"><b>${fmtMoney(r.rent)}</b><span>إجمالي الإيجار</span></div>
      <div class="stat-box"><b>${fmtMoney(r.taxes)}</b><span>إجمالي الضرائب</span></div>
      <div class="stat-box"><b>${fmtMoney(r.mortgages)}</b><span>الرهون</span></div>
      <div class="stat-box"><b>${fmtMoney(r.loans)}</b><span>القروض</span></div>
      <div class="stat-box"><b>${r.transactions}</b><span>المعاملات</span></div>
    </div>
    <h3>التقرير المالي حسب النوع</h3>
    <table class="results-table"><thead><tr><th>النوع</th><th>عدد العمليات</th><th>الإجمالي</th></tr></thead>
      <tbody>${rows.map(([type, v]) => `<tr><td>${txLabel(type)}</td><td>${v.count}</td><td>${fmtMoney(v.amount)} ج</td></tr>`).join('') || '<tr><td colspan="3" class="muted">لا توجد معاملات</td></tr>'}</tbody></table>
    <h3>سجل اللاعبين</h3>
    <table class="results-table"><thead><tr><th>اللاعب</th><th>الرصيد</th><th>إيجار مدفوع</th><th>إيجار مقبوض</th><th>ضرائب</th><th>رهون</th><th>قروض</th></tr></thead>
      <tbody>${state.players.map((p) => {
        const rec = p.stats || {};
        return `<tr><td>${escapeHtml(p.name)}</td><td>${fmtMoney(p.balance)} ج</td>
          <td>${fmtMoney(rec.rentPaid || 0)} ج</td><td>${fmtMoney(rec.rentReceived || 0)} ج</td><td>${fmtMoney(rec.taxesPaid || 0)} ج</td>
          <td>${fmtMoney(mortgageDebt(state, p.id))} ج</td><td>${fmtMoney(loanDebt(state, p.id))} ج</td></tr>`;
      }).join('')}</tbody></table>`;
  openModal({ title: 'التقرير المالي', body, wide: true });
}

function openLoans() {
  const state = App.state;
  const meId = actorId();
  const me = state.players.find((p) => p.id === meId);
  if (!me) return;
  const st = loanStatus(state, meId);
  const policy = state.rules.loans;
  const myTurn = canIAct(state.players[state.currentIndex].id);
  const active = st.loans.filter((l) => l.status === 'active');
  const body = `
    <div class="stat-grid">
      <div class="stat-box"><b>${fmtMoney(st.debt)}</b><span>إجمالي دينك</span></div>
      <div class="stat-box"><b>${st.active} / ${st.maxActive}</b><span>قروض نشطة</span></div>
      <div class="stat-box"><b>${fmtMoney(st.maxAmount)}</b><span>أقصى قرض</span></div>
      <div class="stat-box"><b>${Math.round(st.interestRate * 100)}%</b><span>الفائدة</span></div>
      <div class="stat-box"><b>${st.termTurns}</b><span>مدة السداد (أدوار)</span></div>
      <div class="stat-box"><b>${fmtMoney(st.maxTotalDebt)}</b><span>أقصى دين مسموح</span></div>
    </div>
    <div class="loan-form">
      <label>مبلغ القرض <input type="number" id="loan-amount" min="${policy.minAmount}" max="${policy.maxAmount}" step="50" value="${Math.min(policy.maxAmount, 300)}"></label>
      <button class="btn gold" id="loan-request" type="button" ${policy.enabled && myTurn ? '' : 'disabled'}>اطلب قرضاً</button>
    </div>
    ${policy.enabled ? '' : '<p class="status-banner warn">القروض غير مفعّلة في قواعد هذه اللعبة.</p>'}
    <h3>قروضك</h3>
    ${active.length ? active.map((l) => {
      const remaining = Math.max(0, l.dueTotal - l.paid);
      return `<div class="loan-card">
        <div class="loan-head"><b>قرض ${fmtMoney(l.principal)} ج</b><span class="loan-meta">متبقٍ ${fmtMoney(remaining)} ج · يستحق قبل دور ${l.dueTurn}</span></div>
        <div class="loan-meta">أصل ${l.principal} + فائدة ${l.interest} = ${l.dueTotal} ج · مدفوع ${l.paid} ج</div>
        <div class="row" style="margin-top:6px"><button class="btn ghost sm" data-repay="${l.id}" type="button" ${myTurn ? '' : 'disabled'}>سدّد المتبقي</button></div>
      </div>`;
    }).join('') : '<p class="muted">لا توجد قروض نشطة.</p>'}
    ${st.loans.filter((l) => l.status !== 'active').length ? `<h3>سجل القروض</h3>${st.loans.filter((l) => l.status !== 'active').map((l) => `<div class="debt-line"><span>${l.id}</span><span>${l.status === 'paid' ? 'مُسدَّد' : l.status === 'defaulted' ? 'متعثر' : l.status}</span></div>`).join('')}` : ''}`;
  const entry = openModal({ title: 'القروض والمديونية', body, wide: true });
  const req = entry.modal.querySelector('#loan-request');
  if (req) {
    req.addEventListener('click', () => {
      const amount = Number(entry.modal.querySelector('#loan-amount').value);
      const check = canRequestLoan(state, meId, amount);
      if (!check.ok) { toast(check.reason, 'err'); return; }
      closeModal(entry);
      dispatch({ type: 'requestLoan', amount });
    });
  }
  entry.modal.querySelectorAll('[data-repay]').forEach((btn) => {
    btn.addEventListener('click', () => { closeModal(entry); dispatch({ type: 'repayLoan', loanId: btn.dataset.repay }); });
  });
}

function openMortgages() {
  const state = App.state;
  const meId = actorId();
  const me = state.players.find((p) => p.id === meId);
  if (!me) return;
  const ms = mortgageSummary(state, meId);
  const myTurn = canIAct(state.players[state.currentIndex].id);
  const rows = me.props.map((id) => {
    const def = state.defs.properties[id];
    const st = state.props[id];
    const canM = !st.mortgaged && !st.houses && !st.hotel;
    return `<div class="loan-card">
      <div class="loan-head"><b>${def.ar}</b><span class="loan-meta">${st.mortgaged ? 'مرهون' : 'غير مرهون'} · ${st.hotel ? 'فندق' : (st.houses || 0) + ' بيوت'}</span></div>
      <div class="loan-meta">قيمة الرهن ${mortgageValue(state, id)} ج · فك الرهن ${mortgageRepayCost(state, id).total} ج</div>
      <div class="row" style="margin-top:6px">
        ${st.mortgaged
          ? `<button class="btn ghost sm" data-repay-mortgage="${id}" type="button" ${myTurn ? '' : 'disabled'}>افك الرهن</button>`
          : `<button class="btn ghost sm" data-mortgage="${id}" type="button" ${myTurn && canM ? '' : 'disabled'}>ارهن العقار</button>`}
      </div>
    </div>`;
  }).join('');
  const body = `
    <div class="stat-grid">
      <div class="stat-box"><b>${ms.owned}</b><span>عقاراتك</span></div>
      <div class="stat-box"><b>${ms.mortgaged}</b><span>مرهونة</span></div>
      <div class="stat-box"><b>${fmtMoney(ms.debt)}</b><span>إجمالي دين الرهن</span></div>
      <div class="stat-box"><b>${fmtMoney(rentalIncome(state, meId))}</b><span>دخل الإيجار المتوقع</span></div>
    </div>
    <p class="muted">العقار المرهون لا يُحصَّل منه إيجار ولا يمكن البناء عليه أو تداوله قبل فك الرهن.</p>
    ${rows || '<p class="muted">لا تملك عقارات.</p>'}`;
  const entry = openModal({ title: 'الرهن العقاري', body, wide: true });
  entry.modal.querySelectorAll('[data-mortgage]').forEach((b) => b.addEventListener('click', () => { closeModal(entry); dispatch({ type: 'mortgage', propertyId: b.dataset.mortgage }); }));
  entry.modal.querySelectorAll('[data-repay-mortgage]').forEach((b) => b.addEventListener('click', () => { closeModal(entry); dispatch({ type: 'repayMortgage', propertyId: b.dataset.repayMortgage }); }));
}

function openTradeModal(preselectProp) {
  const state = App.state;
  const meId = actorId();
  const me = state.players.find((p) => p.id === meId);
  if (!me) return;
  const others = state.players.filter((p) => p.id !== meId && !p.eliminated);
  if (!others.length) { toast('لا يوجد لاعب آخر للتجارة', 'err'); return; }
  let targetId = others[0].id;
  const myProps = me.props.slice();
  const body = `
    <div class="loan-form">
      <label>اللاعب الآخر
        <select id="trade-target">${others.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}</select>
      </label>
    </div>
    <div class="trade-grid">
      <div class="trade-side">
        <h4>أنت تعرض</h4>
        <div class="trade-list" id="trade-mine">${myProps.map((id) => {
          const def = state.defs.properties[id];
          const st = state.props[id];
          const blocked = st.mortgaged || st.houses || st.hotel;
          return `<label class="trade-item"><input type="checkbox" data-offer="${id}" ${blocked ? 'disabled' : ''} ${preselectProp === id ? 'checked' : ''}>
            <img src="assets/svg/flags/${def.flag}.svg" alt=""><span>${def.ar}${blocked ? ' (مرهون/عليه مبانٍ)' : ''}</span></label>`;
        }).join('') || '<span class="muted">لا تملك عقارات</span>'}</div>
        <div class="trade-cash">نقد <input type="number" id="trade-offer-cash" min="0" step="50" value="0"> ج</div>
      </div>
      <div class="trade-side">
        <h4>أنت تطلب</h4>
        <div class="trade-list" id="trade-theirs"></div>
        <div class="trade-cash">نقد <input type="number" id="trade-request-cash" min="0" step="50" value="0"> ج</div>
      </div>
    </div>
    <p class="muted">لا يمكن تداول عقار مرهون أو عليه مبانٍ. الصفقة تحتاج قبول الطرف الآخر.</p>`;
  const entry = openModal({
    title: 'عرض صفقة',
    body,
    wide: true,
    footer: '<div class="row end"><button class="btn ghost" id="trade-cancel" type="button">إغلاق</button><button class="btn gold" id="trade-send" type="button">إرسال العرض</button></div>'
  });
  const renderTheirs = () => {
    const target = state.players.find((p) => p.id === targetId);
    const list = entry.modal.querySelector('#trade-theirs');
    list.innerHTML = (target ? target.props : []).map((id) => {
      const def = state.defs.properties[id];
      const st = state.props[id];
      const blocked = st.mortgaged || st.houses || st.hotel;
      return `<label class="trade-item"><input type="checkbox" data-request="${id}" ${blocked ? 'disabled' : ''}>
        <img src="assets/svg/flags/${def.flag}.svg" alt=""><span>${def.ar}${blocked ? ' (مرهون/عليه مبانٍ)' : ''}</span></label>`;
    }).join('') || '<span class="muted">لا يملك عقارات</span>';
  };
  entry.modal.querySelector('#trade-target').addEventListener('change', (e) => { targetId = e.target.value; renderTheirs(); });
  renderTheirs();
  entry.modal.querySelector('#trade-cancel').addEventListener('click', () => closeModal(entry));
  entry.modal.querySelector('#trade-send').addEventListener('click', () => {
    const offerProps = Array.from(entry.modal.querySelectorAll('[data-offer]:checked')).map((i) => i.dataset.offer);
    const requestProps = Array.from(entry.modal.querySelectorAll('[data-request]:checked')).map((i) => i.dataset.request);
    const offerCash = Number(entry.modal.querySelector('#trade-offer-cash').value) || 0;
    const requestCash = Number(entry.modal.querySelector('#trade-request-cash').value) || 0;
    if (!offerProps.length && !requestProps.length && !offerCash && !requestCash) { toast('العرض فارغ', 'err'); return; }
    closeModal(entry);
    dispatch({ type: 'proposeTrade', toId: targetId, offer: { properties: offerProps, cash: offerCash }, request: { properties: requestProps, cash: requestCash } });
  });
}

function openMyProperties() {
  const state = App.state;
  const meId = actorId();
  const me = state.players.find((p) => p.id === meId) || state.players[0];
  const ms = mortgageSummary(state, me.id);
  const loans = loanStatus(state, me.id);
  const entry = openModal({
    title: 'لوحة عقارات ' + escapeHtml(me.name),
    wide: true,
    body: `<div class="stat-grid">
        <div class="stat-box"><b>${me.props.length}</b><span>عقارات</span></div>
        <div class="stat-box"><b>${fmtMoney(me.props.reduce((s, id) => s + state.defs.properties[id].price, 0))}</b><span>إجمالي قيمة الشراء</span></div>
        <div class="stat-box"><b>${ms.mortgaged}</b><span>عقارات مرهونة</span></div>
        <div class="stat-box"><b>${me.props.filter((id) => state.props[id].houses > 0).length}</b><span>عقارات عليها بيوت</span></div>
        <div class="stat-box"><b>${me.props.filter((id) => state.props[id].hotel).length}</b><span>فنادق</span></div>
        <div class="stat-box"><b>${fmtMoney(rentalIncome(state, me.id))}</b><span>دخل الإيجار المتوقع</span></div>
        <div class="stat-box"><b>${fmtMoney(ms.debt)}</b><span>دين الرهن</span></div>
        <div class="stat-box"><b>${fmtMoney(loans.debt)}</b><span>دين القروض</span></div>
      </div>
      <p>الرصيد: <b>${fmtMoney(me.balance)}</b> جنيه · الثروة الصافية: <b>${fmtMoney(netWorth(state, me))}</b> جنيه</p>
      ${ownedListHtml(state, me.id)}
      <div style="margin-top:12px">${groupLegendHtml(state)}</div>`
  });
  entry.modal.querySelectorAll('.owned-item').forEach((el) => {
    el.addEventListener('click', () => { closeModal(entry); openPropertyDetails(el.dataset.prop); });
  });
}

/* ------------------------------ النوافذ المساعدة ------------------------------ */
function openHistory() {
  const list = HistoryStore.list();
  const body = list.length
    ? `<table class="results-table"><thead><tr><th>التاريخ</th><th>اللاعبون</th><th>الفائز</th><th>الأدوار</th><th>المعاملات</th></tr></thead>
       <tbody>${list.map((h) => `<tr><td>${new Date(h.date).toLocaleString('ar-EG')}</td><td>${escapeHtml((h.players || []).join(' × '))}</td>
       <td>${escapeHtml(h.winner || '—')}</td><td>${h.turns || 0}</td><td>${h.transactions || 0}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">لا توجد ألعاب محفوظة في السجل بعد.</p>';
  openModal({ title: 'سجل الألعاب', body, wide: true });
}

function openHelp() {
  openModal({
    title: 'كيف تلعب بنك الحظ',
    wide: true,
    body: `
      <h3>الهدف</h3>
      <p>آخر لاعب يبقى في اللعبة هو الفائز. تُخرج من اللعبة إذا أفلسْتَ ولم تستطع سداد ما عليك.</p>
      <h3>الدور</h3>
      <p>ارمِ النرد، تحرّك بعدد الخانات، ثم إما تشتري العقار الذي تقف عليه أو تدفع الإيجار لمالكه. لو رميت مزدوجاً تلعب مرة أخرى، وثلاث مزدوجات متتالية ترسلك إلى السجن.</p>
      <h3>البناء</h3>
      <p>لو امتلكت دولتين من نفس اللون يمكنك بناء ٣ بيوت ثم فندق، والإيجار يتضاعف مع كل مبنى. اضغط على العقار لترى تفاصيله وخيارات التطوير.</p>
      <h3>الرهن العقاري</h3>
      <p>تقدر ترهن عقاراً للبنك مقابل نسبة من سعره (٥٠٪ افتراضياً) لو مفيش عليه مبانٍ. العقار المرهون لا يُحصَّل منه إيجار ولا يمكن البناء عليه أو تداوله. لفك الرهن تدفع الأصل + فائدة + رسوم، وكلها قابلة للتعديل في القواعد.</p>
      <h3>القروض</h3>
      <p>تقدر تطلب قرضاً من البنك بحد أقصى وفائدة ومدة سداد. لو انتهت المدة ولم تسدد، يُخصم المتبقي تلقائياً من رصيدك. لا يمكن الحصول على قروض غير محدودة: هناك حد للمبلغ وعدد القروض النشطة وإجمالي الدين.</p>
      <h3>التجارة بين اللاعبين</h3>
      <p>تقدر تعرض عقارات ونقد على لاعب آخر، أو تطلب منه عقارات ونقد. العرض يحتاج قبول الطرف الآخر، ولا يمكن تداول عقار مرهون أو عليه مبانٍ.</p>
      <h3>الكروت</h3>
      <p>ثلاث مجموعات مستقلة: كروت الدولة (لكل عقار كرت)، كروت المحكمة، وكروت الحظ. كل كرت ينفّذ تأثيره فعلياً على رصيدك أو دورك أو حركتك، ومحرك اللعبة هو من يتحقق من التأثير.</p>
      <h3>البنك المركزي</h3>
      <p>كل مبلغ يخرج أو يدخل يُسجَّل في دفتر البنك (المرسل، المستلم، المبلغ، النوع، الدور). زر «التقرير المالي» يعرض المال المتداول والإيجارات والضرائب والرهون والقروض.</p>
      <h3>الأونلاين</h3>
      <p>المضيف هو المتحكم الرسمي: هو من يرمي النرد ويحسب الإيجار ويوزّع الكروت، والعملاء يرسلون طلبات فقط. لو انقطع اتصال المضيف يحاول النظام ترحيل دوره إلى لاعب آخر بنفس الحالة؛ ولو لم يكن الترحيل آمناً تتوقف اللعبة مؤقتاً بدل أن تختلف الحالة بين اللاعبين.</p>
      <h3>حدود الأمان</h3>
      <p>هذه لعبة بين أصدقاء عبر WebRTC، والمضيف لاعب مثلهم وليس خادماً موثوقاً. التحقق يمنع التلاعب العادي (اللعب خارج الدور، تعديل الأرصدة، تكرار الرسائل)، لكنه لا يوفّر حماية بمستوى خادم مخصص.</p>`
  });
}

const TUTORIAL_STEPS = [
  {
    title: '١. الهدف من اللعبة',
    icon: 'trophy',
    text: 'كن آخر لاعب صامد، أو صاحب أعلى ثروة لو انتهت المدة المحددة. الثروة = رصيدك + قيمة عقاراتك − ديون الرهن والقروض.'
  },
  {
    title: '٢. دورك',
    icon: 'dice',
    text: 'اضغط «ارمِ النرد»، تحرّك، وبعدها إما تشتري العقار أو تدفع الإيجار. المزدوج يمنحك دوراً إضافياً، وثلاث مزدوجات ترسلك للسجن.'
  },
  {
    title: '٣. اشترِ وابنِ',
    icon: 'home',
    text: 'اضغط على أي عقار لترى سعره وإيجاره. لو ملكت كل دول المجموعة اللونية تقدر تبني ٣ بيوت ثم فندق، والإيجار يزيد مع كل مبنى.'
  },
  {
    title: '٤. البنك: رهن وقروض',
    icon: 'bank',
    text: 'من أزرار البنك: ارهن عقاراً للحصول على نقد، أو خد قرضاً بفائدة ومدة سداد. المديونية تظهر في لوحتك، وفك الرهن يحتاج أصل + فائدة + رسوم.'
  },
  {
    title: '٥. تاجر مع اللاعبين',
    icon: 'users',
    text: 'من «التجارة مع اللاعبين» اعرض عقاراتك ونقدك مقابل عقارات أو نقد من خصمك. العرض يحتاج موافقة الطرف الآخر ولا يشمل العقارات المرهونة.'
  },
  {
    title: '٦. الأونلاين',
    icon: 'wifi',
    text: 'أنشئ غرفة وشارك الرمز، أو انضم برمز صاحبك. لو انقطع المضيف يحاول النظام ترحيل الحكم للاعب آخر بنفس الحالة، ولو مش آمن تتوقف اللعبة مؤقتاً بدل ما الحالة تختلف.'
  }
];

function openTutorial(firstRun = false) {
  let step = 0;
  const body = `<div class="tut-body">${TUTORIAL_STEPS.map((s, i) => `
      <div class="tut-step ${i === 0 ? 'active' : ''}" data-step="${i}">
        <div class="tut-icon">${svg.icon(s.icon, 56, '#123a80')}</div>
        <h3>${s.title}</h3>
        <p>${s.text}</p>
      </div>`).join('')}</div>
    <div class="tut-dots">${TUTORIAL_STEPS.map((_, i) => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div>`;
  const entry = openModal({
    title: 'الشرح التفاعلي',
    body,
    footer: `<div class="row end">
      <button class="btn ghost" id="tut-prev" type="button">السابق</button>
      <button class="btn gold" id="tut-next" type="button">التالي</button>
      <button class="btn ghost" id="tut-skip" type="button">${firstRun ? 'تخطي' : 'إغلاق'}</button>
    </div>`,
    onClose: () => Settings.set({ tutorialSeen: true })
  });
  const render = () => {
    entry.modal.querySelectorAll('.tut-step').forEach((el, i) => el.classList.toggle('active', i === step));
    entry.modal.querySelectorAll('.tut-dots i').forEach((el, i) => el.classList.toggle('on', i === step));
    entry.modal.querySelector('#tut-next').textContent = step === TUTORIAL_STEPS.length - 1 ? 'تم' : 'التالي';
  };
  entry.modal.querySelector('#tut-next').addEventListener('click', () => {
    if (step === TUTORIAL_STEPS.length - 1) { closeModal(entry); return; }
    step += 1; render();
  });
  entry.modal.querySelector('#tut-prev').addEventListener('click', () => { step = Math.max(0, step - 1); render(); });
  entry.modal.querySelector('#tut-skip').addEventListener('click', () => closeModal(entry));
}

function openSettings() {
  const s = Settings.all();
  const body = `
    <div class="settings-row"><span>الصوت</span><label class="switch"><input type="checkbox" id="set-sound" ${s.sound ? 'checked' : ''}> <span>مفعّل</span></label></div>
    <div class="settings-row"><span>مستوى الصوت</span><input type="range" id="set-volume" min="0" max="100" value="${Math.round((s.volume || 0.7) * 100)}"></div>
    <div class="settings-row"><span>سرعة الحركة</span>
      <select id="set-speed">
        <option value="slow" ${s.animationSpeed === 'slow' ? 'selected' : ''}>بطيئة</option>
        <option value="normal" ${s.animationSpeed === 'normal' ? 'selected' : ''}>عادية</option>
        <option value="fast" ${s.animationSpeed === 'fast' ? 'selected' : ''}>سريعة</option>
      </select>
    </div>
    <div class="settings-row"><span>تقليل الحركة</span><label class="switch"><input type="checkbox" id="set-reduced" ${s.reducedMotion ? 'checked' : ''}> <span>مفعّل</span></label></div>
    <div class="settings-row"><span>اللغة</span><span>العربية (RTL)</span></div>
    <h3 style="margin-top:14px">تشخيص الاتصال</h3>
    <div class="diag-box" style="color:#241a0c">${connectionDiagnostics().lines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}</div>`;
  const entry = openModal({ title: 'الإعدادات', body });
  entry.modal.querySelector('#set-sound').addEventListener('change', (e) => { Sound.setMuted(!e.target.checked); refreshSoundButton(); });
  entry.modal.querySelector('#set-volume').addEventListener('input', (e) => { Sound.setVolume(Number(e.target.value) / 100); });
  entry.modal.querySelector('#set-speed').addEventListener('change', (e) => { Settings.set({ animationSpeed: e.target.value }); });
  entry.modal.querySelector('#set-reduced').addEventListener('change', (e) => {
    Settings.set({ reducedMotion: e.target.checked });
    document.body.classList.toggle('reduced-motion', e.target.checked);
  });
}

function openAllTransactions() {
  const list = App.state.bank.transactions.slice().reverse();
  const body = `<p class="muted">عدد المعاملات: ${list.length} · الخزينة: ${App.state.bank.unlimited ? 'غير محدودة' : fmtMoney(App.state.bank.treasury)} جنيه</p>
    <table class="results-table"><thead><tr><th>#</th><th>من</th><th>إلى</th><th>المبلغ</th><th>النوع</th><th>الوصف</th><th>الدور</th></tr></thead>
    <tbody>${list.map((t, i) => `<tr><td>${list.length - i}</td><td>${escapeHtml(playerName(t.from))}</td>
      <td>${escapeHtml(playerName(t.to))}</td><td>${fmtMoney(t.amount)}</td><td>${txLabel(t.type)}</td>
      <td>${escapeHtml(t.description || '')}</td><td>${t.turn}</td></tr>`).join('')}</tbody></table>`;
  openModal({ title: 'دفتر معاملات البنك', body, wide: true });
}

function openGameLog() {
  const rows = App.state.log.slice().reverse();
  openModal({
    title: 'سجل اللعبة الكامل',
    wide: true,
    body: `<div class="log-list" style="max-height:60vh">${rows.map((r) => `<div class="log-row k-${r.kind || 'turn'}">[${r.turn}] ${escapeHtml(r.text)}</div>`).join('')}</div>`
  });
}

function openDeckInfo(deck) {
  const state = App.state;
  const cards = deck === 'court' ? App.data.courtCards : deck === 'luck' ? App.data.luckCards : App.data.countryCards;
  const title = deck === 'court' ? 'كروت المحكمة' : deck === 'luck' ? 'كروت حظك' : 'كروت الدول';
  const remaining = state.decks[deck] ? state.decks[deck].draw.length : 0;
  const draws = ((state.cardHistory && state.cardHistory.draws) || []).filter((d) => d.deck === deck).slice(-10).reverse();
  const list = deck === 'country'
    ? `<div class="country-grid">${cards.map((c) => countryCardHtml(state, c)).join('')}</div>`
    : `<div class="owned-list">${cards.map((c) => `<div class="owned-item"><span class="oi-name">${escapeHtml(c.title)}</span>
      <span class="oi-meta">${escapeHtml(c.description || '')}</span></div>`).join('')}</div>`;
  openModal({
    title,
    wide: true,
    body: `<p class="muted">${remaining} كرت متبقٍ في السحب · ${draws.length} سحب حديث${deck === 'country' ? ' · كرت لكل دولة يُسحب عند الوقوف عليها' : ''}</p>
      ${list}
      ${draws.length ? `<h3>آخر السحوبات</h3>${draws.map((d) => `<div class="debt-line"><span>دور ${d.turn}</span><span>${escapeHtml(playerName(d.playerId))}</span></div>`).join('')}` : ''}`
  });
}

/* ------------------------------ الأحداث العامة ------------------------------ */
function wireEvents() {
  document.getElementById('btn-new-game').addEventListener('click', () => showScreen('mode'));
  document.getElementById('btn-help').addEventListener('click', openHelp);
  document.getElementById('btn-tutorial').addEventListener('click', () => openTutorial());
  document.getElementById('btn-history').addEventListener('click', openHistory);
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('btn-sound').addEventListener('click', () => {
    Sound.setMuted(!Sound.muted);
    refreshSoundButton();
    if (!Sound.muted) Sound.unlock();
  });
  document.getElementById('btn-home').addEventListener('click', () => {
    if (App.host) { App.host.leave({ handoff: false }); App.host = null; }
    resetChat();
    resetCall();
    if (App.client) { App.client.leave(); App.client = null; }
    App.state = null;
    App.mode = 'local';
    App.role = 'local';
    App.myPlayerId = null;
    hidePause();
    closeAllModals();
    showScreen('menu');
    refreshResumeButton();
  });

  document.getElementById('mode-back').addEventListener('click', () => showScreen('menu'));
  const goLocal = () => { showScreen('setup'); initSetup(); };
  document.getElementById('mode-local').addEventListener('click', goLocal);
  document.getElementById('mode-local').addEventListener('keydown', (e) => { if (e.key === 'Enter') goLocal(); });
  document.getElementById('mode-online').addEventListener('click', () => {
    showScreen('create');
    document.getElementById('create-name').value = Settings.all().playerName || '';
    renderColorPicker('create-colors', 'create');
    document.getElementById('join-code').value = '';
    document.getElementById('join-name').value = Settings.all().playerName || '';
    renderIceDiagnostics();
  });

  document.getElementById('setup-add').addEventListener('click', () => {
    if (App.setupPlayers.length >= 4) { toast('٤ لاعبين كحد أقصى', 'err'); return; }
    const used = App.setupPlayers.map((p) => p.color);
    const color = PLAYER_COLORS.find((c) => !used.includes(c.id));
    App.setupPlayers.push({ name: 'لاعب ' + (App.setupPlayers.length + 1), color: color ? color.id : 'green' });
    renderSetup();
  });
  document.getElementById('setup-remove').addEventListener('click', () => {
    if (App.setupPlayers.length <= 2) { toast('٢ لاعبين كحد أدنى', 'err'); return; }
    App.setupPlayers.pop();
    renderSetup();
  });
  document.getElementById('setup-back').addEventListener('click', () => showScreen('mode'));
  document.getElementById('setup-start').addEventListener('click', startLocalGame);

  document.getElementById('btn-resume').addEventListener('click', () => {
    const snap = SaveManager.load();
    if (!snap) { toast('لا توجد لعبة محفوظة صالحة', 'err'); return; }
    App.mode = 'local';
    App.role = 'local';
    App.myPlayerId = null;
    App.state = snap.state;
    enterGame();
    toast('تم استئناف اللعبة المحفوظة', 'ok');
  });

  document.getElementById('create-back').addEventListener('click', () => showScreen('mode'));
  document.getElementById('create-go').addEventListener('click', createRoom);
  document.getElementById('create-join').addEventListener('click', () => {
    document.getElementById('join-code').value = '';
    document.getElementById('join-name').value = Settings.all().playerName || '';
    renderColorPicker('join-colors', 'join');
    showScreen('join');
  });
  document.getElementById('join-back').addEventListener('click', () => showScreen('mode'));
  document.getElementById('join-go').addEventListener('click', joinRoom);
  document.getElementById('join-code').addEventListener('input', (e) => {
    e.target.value = normalizeRoomCode(e.target.value);
  });
  document.getElementById('lobby-start').addEventListener('click', startHostGame);
  document.getElementById('lobby-lock').addEventListener('change', (e) => {
    if (App.host) App.host.setLocked(e.target.checked);
  });
  document.getElementById('lobby-max').addEventListener('change', (e) => {
    if (App.host) App.host.setMaxPlayers(Number(e.target.value));
  });
  document.getElementById('lobby-ready').addEventListener('click', () => {
    App.isReady = !App.isReady;
    document.getElementById('lobby-ready').textContent = App.isReady ? 'إلغاء الجاهزية' : 'أنا جاهز';
    if (App.client) App.client.setReady(App.isReady);
    else if (App.host) App.host.setReady(App.myPlayerId || 'host', true);
  });
  document.getElementById('lobby-copy').addEventListener('click', async () => {
    const code = document.getElementById('lobby-code').textContent.trim();
    try {
      await navigator.clipboard.writeText(code);
      toast('تم نسخ رمز الغرفة', 'ok');
    } catch (e) {
      toast('رمز الغرفة: ' + code, '', 4000);
    }
  });
  document.getElementById('lobby-share').addEventListener('click', async () => {
    const code = document.getElementById('lobby-code').textContent.trim();
    const url = `${location.origin}${location.pathname}#room=${code}`;
    const text = `تعال نلعب بنك الحظ — رمز الغرفة: ${code}\n${url}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'بنك الحظ', text, url }); return; } catch (e) { /* تجاهل */ }
    }
    try { await navigator.clipboard.writeText(text); toast('تم نسخ رابط الغرفة', 'ok'); } catch (e) { toast(text, '', 5000); }
  });
  document.getElementById('lobby-leave').addEventListener('click', () => {
    if (App.host) { App.host.leave({ handoff: true }); App.host = null; }
    resetChat();
    resetCall();
    if (App.client) { App.client.leave(); App.client = null; }
    document.getElementById('chip-room').classList.add('hidden');
    clearIdentity();
    showScreen('menu');
  });

  document.getElementById('btn-bank-full').addEventListener('click', openAllTransactions);
  document.getElementById('btn-game-log').addEventListener('click', openGameLog);
  document.getElementById('btn-my-props').addEventListener('click', openMyProperties);
  document.getElementById('btn-loans').addEventListener('click', openLoans);
  document.getElementById('btn-mortgages').addEventListener('click', openMortgages);
  document.getElementById('btn-trade').addEventListener('click', () => openTradeModal());
  document.getElementById('btn-reports').addEventListener('click', openReports);
  document.getElementById('deck-court').addEventListener('click', () => openDeckInfo('court'));
  document.getElementById('deck-luck').addEventListener('click', () => openDeckInfo('luck'));
  document.getElementById('deck-country').addEventListener('click', () => openDeckInfo('country'));

  document.getElementById('pause-retry').addEventListener('click', () => {
    hidePause();
    if (App.client) { App.client.attemptMigration('manual-retry'); }
    else if (App.host) { toast('أنت المضيف — اللعبة تعمل', 'ok'); }
  });
  document.getElementById('pause-menu').addEventListener('click', () => {
    hidePause();
    resetChat();
    resetCall();
    if (App.client) { App.client.leave(); App.client = null; }
    showScreen('menu');
  });

  document.getElementById('results-menu').addEventListener('click', () => { showScreen('menu'); refreshResumeButton(); });
  document.getElementById('results-again').addEventListener('click', () => {
    if (App.mode === 'online') {
      toast('لبدء لعبة أونلاين جديدة، أنشئ غرفة جديدة من المضيف', '', 4200);
      showScreen('menu');
      return;
    }
    showScreen('setup');
    initSetup();
  });

}

// رابط غرفة من الخارج #room=CODE يفتح شاشة الانضمام مباشرة (يُنفَّذ بعد الإقلاع)
function applyRoomDeepLink() {
  const hash = location.hash.match(/room=([A-Z0-9]{4,8})/i);
  if (!hash) return false;
  document.getElementById('join-code').value = normalizeRoomCode(hash[1]);
  document.getElementById('join-name').value = Settings.all().playerName || '';
  renderColorPicker('join-colors', 'join');
  showScreen('join');
  return true;
}

function renderColorPicker(containerId, target) {
  const host = document.getElementById(containerId);
  const current = target === 'create' ? (App.createColor || 'red') : (App.joinColor || 'blue');
  host.innerHTML = PLAYER_COLORS.map((c) => `
    <button type="button" class="btn sm ${c.id === current ? 'gold' : 'ghost'}" data-color="${c.id}"
      style="background:${c.hex};color:#fff;border-color:rgba(0,0,0,.2)">${c.ar}</button>`).join('');
  host.querySelectorAll('button[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (target === 'create') App.createColor = btn.dataset.color;
      else App.joinColor = btn.dataset.color;
      renderColorPicker(containerId, target);
    });
  });
}

/* ------------------------------ الإقلاع ------------------------------ */
async function boot() {
  const overlay = document.getElementById('boot-overlay');
  const bootText = document.getElementById('boot-text');
  document.body.classList.toggle('reduced-motion', !!Settings.all().reducedMotion);
  try {
    await loadData();
  } catch (err) {
    bootText.innerHTML = `تعذّر تحميل بيانات اللعبة (${escapeHtml(err.message)}). شغّل الصفحة عبر خادم ويب (مثل GitHub Pages) وليس بفتح الملف مباشرة.`;
    return;
  }
  paintMenu();
  wireEvents();
  renderColorPicker('join-colors', 'join');
  document.getElementById('lobby-start').disabled = true;
  document.getElementById('lobby-host-tools').classList.add('hidden');
  showScreen('menu');
  applyRoomDeepLink();
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
  overlay.classList.add('hidden');
}

boot();

// واجهة تشخيصية للاختبار الآلي (قراءة فقط) — لا تؤثر على منطق اللعبة
window.__BEH__ = {
  get state() { return App.state; },
  get screen() { return App.screen; },
  get mode() { return App.mode; },
  get role() { return App.role; },
  get myPlayerId() { return App.myPlayerId; },
  get host() { return App.host; },
  get client() { return App.client; },
  get paused() { return App.paused; },
  get connState() { return App.connState; },
  App,
  dispatch,
  showScreen,
  openTradeModal,
  openLoans,
  openMortgages,
  openReports,
  openBankDashboard,
  showResults
};

/* ------------------------------ قفل وفتح اللوحات الجانبية ------------------------------ */
document.querySelectorAll('.panel-tab').forEach((tab) => {
  const cls = tab.dataset.panel;
  const layout = document.querySelector('.game-layout');
  const apply = (closed) => {
    layout.classList.toggle(cls, closed);
    tab.setAttribute('aria-expanded', String(!closed));
  };
  try { apply(localStorage.getItem('beh-' + cls) === '1'); } catch { /* التخزين غير متاح */ }
  tab.addEventListener('click', () => {
    const closed = !layout.classList.contains(cls);
    apply(closed);
    try { localStorage.setItem('beh-' + cls, closed ? '1' : '0'); } catch { /* التخزين غير متاح */ }
  });
});

initChat((text) => {
  const ok = App.role === 'host' ? App.host && App.host.submitChat(App.myPlayerId || 'host', text) : App.client && App.client.sendChat(text);
  if (!ok) toast('الرسالة ما اتبعتتش، استنى ثانية وجرّب', 'err');
  return !!ok;
});

initCall({
  send: (data) => App.role === 'host' ? !!App.host && App.host.submitCall(App.myPlayerId || 'host', data) : !!App.client && App.client.sendCall(data),
  me: () => App.myPlayerId || (App.role === 'host' ? 'host' : null),
  onError: (text) => toast(text, 'err')
});
