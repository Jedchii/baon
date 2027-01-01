import { addDays, addMonths, daysBetween } from '../lib/dates';
import { percentOf, splitEvenly } from '../lib/money';
import type { Centavos, ID, LocalDate, Loan, LoanInstallment } from './types';

export type LoanFrequency = 'monthly' | 'biweekly';

export interface ScheduleInput {
  total: Centavos;
  count: number;
  firstDue: LocalDate;
  frequency: LoanFrequency;
}

/** Even installments; the centavo remainder goes on the last one. */
export function buildSchedule(loanId: ID, input: ScheduleInput, makeId: () => ID): LoanInstallment[] {
  const n = Math.max(1, Math.floor(input.count));
  const amounts = splitEvenly(input.total, n);
  return amounts.map((amount, i) => ({
    id: makeId(),
    loanId,
    index: i + 1,
    amount,
    dueDate: input.frequency === 'monthly' ? addMonths(input.firstDue, i) : addDays(input.firstDue, i * 14)
  }));
}

/** Total interest from a monthly rate: principal x rate% x months, rounded to the centavo. */
export function interestFromMonthlyRate(principal: Centavos, ratePct: number, months: number): Centavos {
  return Math.round((principal * ratePct * Math.max(1, months)) / 100);
}

export function lateFeeFor(loan: Loan, inst: LoanInstallment): Centavos {
  return loan.lateFee.kind === 'fixed' ? Math.round(loan.lateFee.value) : percentOf(inst.amount, loan.lateFee.value);
}

export function isPaid(inst: LoanInstallment): boolean {
  return !!inst.paidAt;
}

export function isOverdue(inst: LoanInstallment, today: LocalDate): boolean {
  return !inst.paidAt && inst.dueDate < today;
}

/** What is owed on an installment now: overdue ones include the projected late fee. */
export function amountDueNow(loan: Loan, inst: LoanInstallment, today: LocalDate): Centavos {
  return inst.amount + (isOverdue(inst, today) ? lateFeeFor(loan, inst) : 0);
}

export function loanTotal(loan: Loan): Centavos {
  return loan.installments.reduce((s, i) => s + i.amount, 0);
}

export function loanPaid(loan: Loan): Centavos {
  return loan.installments.filter(isPaid).reduce((s, i) => s + (i.paidAmount ?? i.amount + (i.lateFeeApplied ?? 0)), 0);
}

export function loanRemaining(loan: Loan): Centavos {
  return loan.installments.filter((i) => !isPaid(i)).reduce((s, i) => s + i.amount, 0);
}

export function nextUnpaid(loan: Loan): LoanInstallment | undefined {
  return [...loan.installments].filter((i) => !isPaid(i)).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
}

export function paidCount(loan: Loan): number {
  return loan.installments.filter(isPaid).length;
}

/** Interest paid so far, spread evenly across installments. */
export function interestPaid(loan: Loan): Centavos {
  const n = loan.installments.length;
  if (!n) return 0;
  const parts = splitEvenly(loan.interest, n);
  return loan.installments.reduce((s, inst, i) => s + (isPaid(inst) ? parts[i] : 0), 0);
}

export type LoanStatus = 'paid' | 'overdue' | 'due_soon' | 'on_track' | 'cancelled';

export function loanStatus(loan: Loan, today: LocalDate, leadDays: number): LoanStatus {
  if (loan.status === 'cancelled') return 'cancelled';
  const next = nextUnpaid(loan);
  if (!next) return 'paid';
  if (next.dueDate < today || loan.installments.some((i) => isOverdue(i, today))) return 'overdue';
  if (daysBetween(today, next.dueDate) <= leadDays) return 'due_soon';
  return 'on_track';
}

export function totalOwed(loans: Loan[]): Centavos {
  return loans.filter((l) => l.status === 'active').reduce((s, l) => s + loanRemaining(l), 0);
}

/** Loan installments paid on or before their due date, counted back from the latest one. */
export function onTimeStreak(loans: Loan[]): number {
  const paid = loans
    .flatMap((l) => l.installments)
    .filter((i) => i.paidAt)
    .sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1));
  let n = 0;
  for (const i of paid) {
    if ((i.paidAt as string) <= i.dueDate) n++;
    else break;
  }
  return n;
}
