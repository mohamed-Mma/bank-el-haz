// نظام القروض البنكية: قرض اختياري بحد أقصى وفائدة ومدة سداد قابلة للتعديل
import { pay } from './economy.js';
import { loanDebt } from '../engine/rules.js';

export function loanPolicy(state) {
  return state.rules.loans;
}

export function activeLoans(state, playerId) {
  return (state.loans || []).filter((l) => l.playerId === playerId && l.status === 'active');
}

export function outstandingDebt(state, playerId) {
  return loanDebt(state, playerId);
}

export function canRequestLoan(state, playerId, amount) {
  const p = loanPolicy(state);
  const player = state.players.find((pl) => pl.id === playerId);
  if (!player) return { ok: false, reason: 'اللاعب غير موجود' };
  if (!p.enabled) return { ok: false, reason: 'القروض غير مفعّلة في قواعد هذه اللعبة' };
  const value = Math.round(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, reason: 'مبلغ القرض غير صالح' };
  if (value < p.minAmount) return { ok: false, reason: `أقل مبلغ للقرض ${p.minAmount} جنيه` };
  if (value > p.maxAmount) return { ok: false, reason: `أقصى مبلغ للقرض ${p.maxAmount} جنيه` };
  const active = activeLoans(state, playerId);
  if (active.length >= p.maxActive) return { ok: false, reason: `لا يمكنك الحصول على أكثر من ${p.maxActive} قرض نشط في نفس الوقت` };
  if (outstandingDebt(state, playerId) + value > p.maxTotalDebt) {
    return { ok: false, reason: `إجمالي دينك سيتجاوز الحد المسموح (${p.maxTotalDebt} جنيه)` };
  }
  if (player.eliminated) return { ok: false, reason: 'أنت خارج اللعبة' };
  return { ok: true, value };
}

export function requestLoan(state, player, amount, events) {
  const check = canRequestLoan(state, player.id, amount);
  if (!check.ok) return check;
  const p = loanPolicy(state);
  const principal = check.value;
  const interest = Math.round(principal * p.interestRate);
  const loan = {
    id: 'LN' + String((state.loans || []).length + 1).padStart(3, '0') + '-' + Math.floor(Math.random() * 1000),
    playerId: player.id,
    principal,
    interest,
    dueTotal: principal + interest,
    paid: 0,
    issuedTurn: state.turnNumber,
    dueTurn: state.turnNumber + p.termTurns,
    status: 'active'
  };
  if (!Array.isArray(state.loans)) state.loans = [];
  state.loans.push(loan);
  const res = pay(state, 'bank', player.id, principal, 'loan', 'قرض بنكي', events);
  if (!res.ok) {
    loan.status = 'cancelled';
    return res;
  }
  if (!player.stats) player.stats = {};
  player.stats.loansTaken = (player.stats.loansTaken || 0) + 1;
  state.log.push({ turn: state.turnNumber, text: `${player.name} حصل على قرض ${principal} جنيه (إجمالي السداد ${loan.dueTotal} جنيه قبل دور ${loan.dueTurn})`, kind: 'loan' });
  events.push({ type: 'loan', playerId: player.id, loanId: loan.id, amount: principal, dueTotal: loan.dueTotal });
  return { ok: true, loan };
}

export function canRepayLoan(state, playerId, loanId, amount) {
  const loan = (state.loans || []).find((l) => l.id === loanId && l.playerId === playerId);
  const player = state.players.find((p) => p.id === playerId);
  if (!loan) return { ok: false, reason: 'القرض غير موجود' };
  if (loan.status !== 'active') return { ok: false, reason: 'هذا القرض مُسدَّد بالفعل' };
  if (!player) return { ok: false, reason: 'اللاعب غير موجود' };
  const remaining = Math.max(0, loan.dueTotal - loan.paid);
  const value = amount == null ? remaining : Math.round(Number(amount));
  if (!Number.isFinite(value) || value <= 0) return { ok: false, reason: 'مبلغ السداد غير صالح' };
  if (value > remaining) return { ok: false, reason: `المتبقي على القرض ${remaining} جنيه فقط` };
  if (player.balance < value) return { ok: false, reason: 'رصيدك لا يكفي للسداد' };
  return { ok: true, loan, value, remaining };
}

export function repayLoan(state, player, loanId, amount, events) {
  const check = canRepayLoan(state, player.id, loanId, amount);
  if (!check.ok) return check;
  const { loan, value } = check;
  const res = pay(state, player.id, 'bank', value, 'loan-repay', 'سداد قرض', events);
  if (!res.ok) return res;
  loan.paid += value;
  if (loan.paid >= loan.dueTotal) {
    loan.status = 'paid';
    loan.paidTurn = state.turnNumber;
  }
  state.log.push({ turn: state.turnNumber, text: `${player.name} سدّد ${value} من قرضه (${loan.paid}/${loan.dueTotal})`, kind: 'loan' });
  events.push({ type: 'loan-repay', playerId: player.id, loanId, amount: value, remaining: Math.max(0, loan.dueTotal - loan.paid) });
  return { ok: true, paid: value, remaining: Math.max(0, loan.dueTotal - loan.paid), closed: loan.status === 'paid' };
}

// يُنفَّذ عند انتقال الدور: خصم تلقائي للأقساط المستحقة عند انتهاء المدة
export function settleDueLoans(state, player, events) {
  const p = loanPolicy(state);
  if (!p.enabled || !p.autoCollect) return [];
  const results = [];
  for (const loan of activeLoans(state, player.id)) {
    if (state.turnNumber <= loan.dueTurn) continue;
    const remaining = Math.max(0, loan.dueTotal - loan.paid);
    if (remaining <= 0) { loan.status = 'paid'; continue; }
    const res = pay(state, player.id, 'bank', remaining, 'loan-due', 'قسط قرض مستحق', events);
    if (res.ok) {
      loan.paid += res.paid;
      loan.status = loan.paid >= loan.dueTotal ? 'paid' : (res.bankrupt ? 'defaulted' : 'overdue');
      state.log.push({ turn: state.turnNumber, text: `خصم قسط قرض مستحق من ${player.name}: ${res.paid} جنيه`, kind: 'loan' });
      results.push({ loanId: loan.id, collected: res.paid, bankrupt: !!res.bankrupt });
      events.push({ type: 'loan-due', playerId: player.id, loanId: loan.id, amount: res.paid, bankrupt: !!res.bankrupt });
    }
  }
  return results;
}

export function loanStatus(state, playerId) {
  const active = activeLoans(state, playerId);
  const all = (state.loans || []).filter((l) => l.playerId === playerId);
  return {
    active: active.length,
    debt: outstandingDebt(state, playerId),
    loans: all,
    maxAmount: state.rules.loans.maxAmount,
    maxActive: state.rules.loans.maxActive,
    maxTotalDebt: state.rules.loans.maxTotalDebt,
    interestRate: state.rules.loans.interestRate,
    termTurns: state.rules.loans.termTurns
  };
}
