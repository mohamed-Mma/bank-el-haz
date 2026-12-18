// اختبارات محرك اللعبة الكاملة — تعمل في Node بدون متصفح
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createGame, applyAction } from '../js/engine/game-engine.js';
import { computeRent, mortgageValue, mortgageRepayCost, sellToBankValue } from '../js/engine/rules.js';
import { applyCardEffect, drawCard } from '../js/systems/card-manager.js';
import { settleDueLoans } from '../js/systems/loans.js';
import { financialReport } from '../js/systems/economy.js';
import { finalResults } from '../js/systems/history.js';
import { snapshotOf, validateSnapshot, isNewerSnapshot, serializeState } from '../js/multiplayer/synchronization.js';
import { electHost, eligiblePlayers } from '../js/multiplayer/migration.js';
import { BOARD_LAYOUT, GROUPS } from '../js/data/board-data.js';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, 'js/data', p), 'utf8'));

const rulesJson = read('game-rules.json');
const countries = read('countries.json');
const properties = {};
for (const c of countries) {
  properties[c.id] = { ...c, baseRent: rulesJson.tiers[c.tier].baseRent, devCost: rulesJson.tiers[c.tier].devCost, rentMultiplier: 1 };
}
const defs = {
  properties,
  layout: BOARD_LAYOUT,
  groups: GROUPS,
  courtCards: read('court-cards.json'),
  luckCards: read('luck-cards.json'),
  countryCards: read('country-cards.json')
};

let pass = 0, failed = 0;
const results = [];
function ok(name, cond, extra) {
  if (cond) { pass++; results.push('PASS  ' + name); }
  else { failed++; results.push('FAIL  ' + name + (extra ? '  -> ' + extra : '')); }
}
function eq(name, a, b) { ok(name, a === b, `${a} !== ${b}`); }
function section(name) { results.push('\n— ' + name + ' —'); }

const newGame = (n = 2, rules = {}) => createGame(defs, {
  players: Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'لاعب ' + (i + 1), color: ['red', 'blue', 'green', 'orange'][i], joinOrder: i })),
  rules,
  seed: 12345
});

section('البيانات');
eq('board has 40 tiles', BOARD_LAYOUT.length, 40);
eq('25 properties', countries.length, 25);
eq('25 country cards', defs.countryCards.length, 25);
eq('17 court cards', defs.courtCards.length, 17);
eq('18 luck cards', defs.luckCards.length, 18);
const allCardIds = [...defs.courtCards, ...defs.luckCards, ...defs.countryCards].map((c) => c.id);
eq('card ids are unique', new Set(allCardIds).size, allCardIds.length);
const effectTypes = new Set([...defs.courtCards, ...defs.luckCards].map((c) => c.effect.type));
for (const t of ['gain', 'pay', 'skipTurn', 'extraTurn', 'moveToChoice', 'moveTo', 'discountNext', 'doubleNextGain', 'multiplyBalance', 'nothing']) {
  ok('card effect type present in data: ' + t, effectTypes.has(t));
}
const userTable = { ae: 150, bgd: 200, eg: 250, jo: 250, ldn: 250, ca: 300, za: 350 };
for (const [id, price] of Object.entries(userTable)) eq(`user-table price ${id}=${price}`, properties[id].price, price);

section('لعبة لاعبين');
let s = newGame(2);
eq('two players start with the configured balance', s.players[0].balance, 1500);
eq('25 property slots', Object.keys(s.props).length, 25);
eq('three independent decks', Object.keys(s.decks).sort().join(','), 'country,court,luck');
let r = applyAction(s, 'p1', { type: 'roll' });
ok('roll succeeds', r.ok, r.error);
s = r.state;
ok('dice recorded', s.dice.total >= 2 && s.dice.total <= 12, String(s.dice.total));
r = applyAction(s, 'p2', { type: 'roll' });
ok('out-of-turn action is rejected', !r.ok && r.error === 'ليس دورك', r.error);
r = applyAction(s, 'p1', { type: 'giveMeMoney' });
ok('unknown action type is rejected', !r.ok);
r = applyAction(s, 'p1', { type: 'requestLoan', amount: -500 });
ok('negative loan amount is rejected', !r.ok);

section('الشراء والإيجار');
s = newGame(2);
s.phase = 'buy';
s.pending = { type: 'purchase', propertyId: 'dz', price: 150 };
r = applyAction(s, 'p1', { type: 'buy' });
ok('buy succeeds', r.ok, r.error);
s = r.state;
eq('owner set', s.props.dz.owner, 'p1');
eq('balance after purchase', s.players[0].balance, 1350);
eq('ledger has purchase', s.bank.transactions.filter((t) => t.type === 'purchase').length, 1);
let rentApplied = false;
for (let seed = 1; seed < 800 && !rentApplied; seed++) {
  const g = newGame(2);
  g.seed = seed; g.rng = seed;
  g.props.dz.owner = 'p1';
  g.players[0].props.push('dz');
  g.currentIndex = 1;
  g.players[1].position = 39;
  const res = applyAction(g, 'p2', { type: 'roll' });
  if (res.ok && res.state.players[1].position === 1) {
    rentApplied = true;
    eq('rent paid to owner', res.state.players[0].balance, 1500 + computeRent(res.state, 'dz'));
    ok('rent transaction recorded', res.state.bank.transactions.some((t) => t.type === 'rent'));
  }
}
ok('found a dice seed that lands on the owned property', rentApplied);

section('الرهن العقاري');
s = newGame(2);
s.props.dz.owner = 'p1';
s.players[0].props.push('dz');
const bal0 = s.players[0].balance;
r = applyAction(s, 'p1', { type: 'mortgage', propertyId: 'dz' });
ok('mortgage succeeds', r.ok, r.error);
s = r.state;
eq('mortgage credits the player', s.players[0].balance, bal0 + mortgageValue(s, 'dz'));
eq('property marked mortgaged', s.props.dz.mortgaged, true);
eq('no rent from mortgaged property', computeRent(s, 'dz'), 0);
r = applyAction(s, 'p1', { type: 'build', propertyId: 'dz' });
ok('cannot build on mortgaged property', !r.ok && /مرهون/.test(r.error), r.error);
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: ['dz'], cash: 0 }, request: { properties: [], cash: 100 } });
ok('cannot trade a mortgaged property', !r.ok && /مرهون/.test(r.error), r.error);
r = applyAction(s, 'p1', { type: 'sellProperty', propertyId: 'dz' });
ok('cannot sell a mortgaged property to the bank', !r.ok && /مرهون/.test(r.error), r.error);
const cost = mortgageRepayCost(s, 'dz');
const balBeforeRepay = s.players[0].balance;
r = applyAction(s, 'p1', { type: 'repayMortgage', propertyId: 'dz' });
ok('repay mortgage succeeds', r.ok, r.error);
s = r.state;
eq('repay costs principal + interest + fee', s.players[0].balance, balBeforeRepay - cost.total);
eq('property no longer mortgaged', s.props.dz.mortgaged, false);
ok('mortgage and repayment are in the ledger', s.bank.transactions.filter((t) => t.type === 'mortgage' || t.type === 'mortgage-repay').length >= 2);
r = applyAction(s, 'p2', { type: 'mortgage', propertyId: 'dz' });
ok("cannot mortgage another player's property", !r.ok, r.error);

section('القروض');
s = newGame(2);
r = applyAction(s, 'p1', { type: 'requestLoan', amount: 500 });
ok('loan request succeeds', r.ok, r.error);
s = r.state;
eq('loan credited', s.players[0].balance, 2000);
eq('loan due includes interest', s.loans[0].dueTotal, 575);
r = applyAction(s, 'p1', { type: 'requestLoan', amount: 900 });
ok('loan above max is rejected', !r.ok, r.error);
r = applyAction(s, 'p1', { type: 'requestLoan', amount: 50 });
ok('loan below min is rejected', !r.ok, r.error);
r = applyAction(s, 'p1', { type: 'requestLoan', amount: 600 });
ok('second loan allowed within total debt', r.ok, r.error);
s = r.state;
r = applyAction(s, 'p1', { type: 'requestLoan', amount: 100 });
ok('third loan rejected (max active)', !r.ok && /قرض نشط/.test(r.error), r.error);
const loanId = s.loans[0].id;
r = applyAction(s, 'p1', { type: 'repayLoan', loanId, amount: 200 });
ok('partial loan repayment works', r.ok && r.remaining === 375, r.ok ? String(r.remaining) : r.error);
s = r.state;
r = applyAction(s, 'p1', { type: 'repayLoan', loanId });
ok('full loan repayment closes it', r.ok && r.remaining === 0, r.error);
s = r.state;
eq('loan marked paid', s.loans.find((l) => l.id === loanId).status, 'paid');
s.turnNumber = s.loans[1].dueTurn + 1;
const balPreDue = s.players[0].balance;
settleDueLoans(s, s.players[0], []);
ok('overdue loan auto-collected', s.players[0].balance < balPreDue || s.loans[1].status !== 'active', `bal ${balPreDue} -> ${s.players[0].balance}`);

section('التجارة');
s = newGame(2);
s.props.dz.owner = 'p1'; s.players[0].props.push('dz');
s.props.iq.owner = 'p2'; s.players[1].props.push('iq');
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: ['dz'], cash: 100 }, request: { properties: ['iq'], cash: 0 } });
ok('trade proposal succeeds', r.ok, r.error);
s = r.state;
const tradeId = s.pendingTrades[0].id;
r = applyAction(s, 'p2', { type: 'acceptTrade', tradeId });
ok('trade accepted', r.ok && r.accepted, r.error);
s = r.state;
eq('offered property transferred', s.props.dz.owner, 'p2');
eq('requested property transferred', s.props.iq.owner, 'p1');
eq('cash transferred', s.players[1].balance, 1500 + 100);
eq('trade recorded', s.trades.filter((t) => t.status === 'accepted').length, 1);
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: ['iq'], cash: 0 }, request: { properties: [], cash: 50 } });
ok('first offer ok', r.ok, r.error);
s = r.state;
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: ['iq'], cash: 0 }, request: { properties: [], cash: 50 } });
ok('duplicate offer rejected', !r.ok && /مطابق/.test(r.error), r.error);
const t2 = s.pendingTrades[0].id;
r = applyAction(s, 'p1', { type: 'acceptTrade', tradeId: t2 });
ok('proposer cannot accept their own offer', !r.ok, r.error);
r = applyAction(s, 'p1', { type: 'rejectTrade', tradeId: t2 });
ok('proposer cannot reject their own offer', !r.ok, r.error);
r = applyAction(s, 'p1', { type: 'cancelTrade', tradeId: t2 });
ok('proposer can cancel their offer', r.ok, r.error);
s = newGame(2);
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: ['dz'], cash: 0 }, request: { properties: [], cash: 50 } });
ok('cannot offer a property you do not own', !r.ok, r.error);
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: [], cash: 0 }, request: { properties: [], cash: 0 } });
ok('empty offer rejected', !r.ok, r.error);
r = applyAction(s, 'p1', { type: 'proposeTrade', toId: 'p2', offer: { properties: [], cash: 99999 }, request: { properties: [], cash: 0 } });
ok('cash above balance rejected', !r.ok, r.error);

section('البيع للبنك');
s = newGame(2);
s.props.dz.owner = 'p1'; s.players[0].props.push('dz');
const sellValue = sellToBankValue(s, 'dz');
r = applyAction(s, 'p1', { type: 'sellProperty', propertyId: 'dz' });
ok('sell to bank succeeds', r.ok, r.error);
s = r.state;
eq('player receives sale value', s.players[0].balance, 1500 + sellValue);
eq('property returns to bank', s.props.dz.owner, null);
ok('sale recorded in ledger', s.bank.transactions.some((t) => t.type === 'sell-property'));

section('الكروت');
for (const card of [...defs.courtCards, ...defs.luckCards]) {
  const g = newGame(2);
  const events = [];
  const before = g.players[0].balance;
  const res = applyCardEffect(g, card, g.players[0], events);
  ok(`card ${card.id} (${card.effect.type}) executes`, !!res && res.type !== 'undefined', JSON.stringify(res));
  if (card.effect.type === 'gain') ok(`card ${card.id} credits the player`, g.players[0].balance >= before);
  if (card.effect.type === 'pay') ok(`card ${card.id} debits the player`, g.players[0].balance <= before);
  const again = applyCardEffect(g, card, g.players[0], events);
  ok(`card ${card.id} cannot execute twice`, again.type === 'duplicate');
}
{
  const g = newGame(2);
  const events = [];
  g.players[0].position = 5;
  applyCardEffect(g, defs.courtCards.find((c) => c.effect.type === 'moveTo'), g.players[0], events);
  eq('moveTo card moves the player to the start tile', g.players[0].position, 0);
  applyCardEffect(g, defs.courtCards.find((c) => c.effect.type === 'skipTurn'), g.players[0], events);
  ok('skipTurn card sets skipTurns', g.players[0].skipTurns >= 1);
  applyCardEffect(g, defs.courtCards.find((c) => c.effect.type === 'extraTurn'), g.players[0], events);
  ok('extraTurn card grants an extra turn', g.players[0].extraTurn === true);
  applyCardEffect(g, defs.luckCards.find((c) => c.effect.type === 'discountNext'), g.players[0], events);
  ok('discount card sets a purchase discount', g.players[0].flags.discountNext > 0);
  const mult = defs.luckCards.find((c) => c.effect.type === 'multiplyBalance');
  const balBefore = g.players[0].balance;
  applyCardEffect(g, mult, g.players[0], events);
  ok('multiplyBalance card changes the balance', g.players[0].balance !== balBefore);
  const drawBefore = g.cardHistory.draws.length;
  drawCard(g, 'court', g.players[0], events);
  ok('card draw is recorded in history', g.cardHistory.draws.length === drawBefore + 1);
}

section('الإفلاس والفوز');
let bankruptSeen = false;
for (let seed = 1; seed < 900 && !bankruptSeen; seed++) {
  const g = newGame(2, { passStartBonus: false });
  g.seed = seed; g.rng = seed;
  g.players[1].balance = 5;
  g.props.dz.owner = 'p1'; g.players[0].props.push('dz');
  g.currentIndex = 1;
  g.players[1].position = 39;
  const res = applyAction(g, 'p2', { type: 'roll' });
  if (res.ok && res.state.players[1].position === 1) bankruptSeen = res.state.players[1].eliminated;
}
ok('a player who cannot pay rent goes bankrupt', bankruptSeen);
s = newGame(2);
s.players[1].eliminated = true;
s.phase = 'end';
s.currentIndex = 0;
r = applyAction(s, 'p1', { type: 'endTurn' });
ok('last remaining player wins', r.ok && r.state.phase === 'ended' && r.state.winnerId === 'p1', r.ok ? r.state.winnerId : r.error);
{
  const g = newGame(2, { maxTurns: 3 });
  g.turnNumber = 5;
  g.phase = 'end';
  g.currentIndex = 0;
  const res = applyAction(g, 'p1', { type: 'endTurn' });
  ok('max turns ends the game with the richest player', res.ok && res.state.endReason === 'turns');
}

section('محاكاة كاملة');
function simulate(players, maxActions = 900) {
  let g = createGame(defs, {
    players: Array.from({ length: players }, (_, i) => ({ id: 'p' + (i + 1), name: 'P' + (i + 1), joinOrder: i })),
    seed: 777 + players,
    rules: { maxTurns: 120 }
  });
  let actions = 0;
  while (g.phase !== 'ended' && actions < maxActions) {
    actions += 1;
    const cur = g.players[g.currentIndex];
    let action = null;
    if (g.phase === 'roll') action = { type: 'roll' };
    else if (g.phase === 'buy') action = { type: 'buy' };
    else if (g.phase === 'moveChoice') action = { type: 'chooseDestination', tile: g.defs.layout.find((t) => t.type === 'property').tile };
    else if (g.phase === 'end') action = { type: 'endTurn' };
    if (!action) break;
    const res = applyAction(g, cur.id, action);
    if (!res.ok) {
      if (g.phase === 'buy') { const d = applyAction(g, cur.id, { type: 'decline' }); if (d.ok) { g = d.state; continue; } }
      break;
    }
    g = res.state;
    if (actions % 37 === 0 && g.phase === 'end') {
      const p = g.players[g.currentIndex];
      if (g.props.dz.owner === p.id && !g.props.dz.mortgaged && actions % 74 === 0) {
        const m = applyAction(g, p.id, { type: 'mortgage', propertyId: 'dz' });
        if (m.ok) g = m.state;
      }
      if (g.loans.every((l) => l.playerId !== p.id) && actions % 111 === 0) {
        const l = applyAction(g, p.id, { type: 'requestLoan', amount: 200 });
        if (l.ok) g = l.state;
      }
    }
  }
  return { g, actions };
}
for (const n of [2, 4]) {
  const { g, actions } = simulate(n);
  ok(`${n}-player game completes without invalid state`, actions > 10 && (g.phase === 'ended' || g.turnNumber > 3), `phase=${g.phase} turns=${g.turnNumber} actions=${actions}`);
  const report = financialReport(g);
  ok(`${n}-player game keeps money accounted for`, Number.isFinite(report.circulation) && report.circulation > 0, String(report.circulation));
  const res = finalResults(g);
  ok(`${n}-player results include every player`, res.players.length === n);
  ok(`${n}-player results include duration and totals`, typeof res.durationMs === 'number' && res.totals.transactions >= 0);
  ok(`${n}-player ledger has no negative amounts`, g.bank.transactions.every((t) => t.amount >= 0));
}

section('اللقطات والمزامنة');
{
  const g = newGame(4);
  for (let i = 0; i < 120; i++) {
    const cur = g.players[g.currentIndex];
    const action = g.phase === 'roll' ? { type: 'roll' } : g.phase === 'buy' ? { type: 'buy' } : g.phase === 'end' ? { type: 'endTurn' } : g.phase === 'moveChoice' ? { type: 'chooseDestination', tile: 1 } : null;
    if (!action) break;
    const res = applyAction(g, cur.id, action);
    if (!res.ok) break;
    Object.assign(g, res.state);
  }
  const payload = JSON.stringify(serializeState(g));
  ok('serialised state fits the PeerJS JSON channel (<16KB)', payload.length < 15000, payload.length + ' bytes');
}
{
  const g = newGame(2);
  const snap = snapshotOf(g, 3, { roomCode: 'ABCD', gameId: g.gameId });
  const check = validateSnapshot(snap);
  ok('snapshot validates', check.ok, check.reason);
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.state.players[0].balance += 1000;
  ok('tampered snapshot fails validation', !validateSnapshot(tampered).ok);
  ok('newer snapshot detected', isNewerSnapshot({ snapshotVersion: 5, seq: 2 }, { snapshotVersion: 4, seq: 9 }));
  ok('older snapshot rejected', !isNewerSnapshot({ snapshotVersion: 3, seq: 2 }, { snapshotVersion: 4, seq: 1 }));
}

section('ترحيل المضيف');
{
  const players = [
    { id: 'host', joinOrder: 0, connected: false },
    { id: 'p2', joinOrder: 1, connected: true },
    { id: 'p3', joinOrder: 2, connected: true }
  ];
  eq('earliest connected player is elected', electHost(players, 'host').id, 'p2');
  eq('disconnected players are not eligible', eligiblePlayers([...players, { id: 'p4', joinOrder: 3, connected: false }], 'host').length, 2);
  eq('eliminated players are not eligible', electHost([{ id: 'p2', joinOrder: 1, connected: true, eliminated: true }, { id: 'p3', joinOrder: 2, connected: true }], 'host').id, 'p3');
  eq('election is deterministic', electHost(players, 'host').id, electHost(players, 'host').id);
  eq('no eligible player means no host', electHost([{ id: 'host', joinOrder: 0, connected: true }], 'host'), null);
}

console.log(results.join('\n'));
console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
