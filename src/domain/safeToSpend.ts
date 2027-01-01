import { addDays } from '../lib/dates';
import { spendingOf } from './balances';
import { countedIncome, nextAllowance } from './income';
import { dailyEssentialsOn, isDailyKind, upcomingOccurrences } from './recurring';
import type { AppData, Centavos, ID, LocalDate, Transaction } from './types';

/**
 * Spending that counts against the daily budget: expenses and transfer fees,
 * but not loan payments, bills paid from For bills, recurring items (already planned),
 * utang payments, or goal purchases.
 */
export function countsAgainstBudget(tx: Transaction, potId?: ID): boolean {
  if (tx.type === 'income') return false;
  if (tx.loanPaymentId || tx.recurringId || tx.utangId || tx.goalId) return false;
  if (potId && tx.walletId === potId) return false;
  return true;
}

export function countedSpendingOn(txs: Transaction[], day: LocalDate, potId?: ID): Centavos {
  return txs.filter((t) => t.date === day && countsAgainstBudget(t, potId)).reduce((s, t) => s + spendingOf(t), 0);
}

export interface SafeResult {
  spendable: Centavos;
  base: Centavos;
  setAsidePerDay: Centavos;
  setAsideTotal: Centavos;
  /** True when everything due is set aside in full (it is due before the next allowance). */
  setAsideAll: boolean;
  days: number;
  gap: number;
  lastIncome?: LocalDate;
  /** The allowance was expected by now, so the money is stretched a little further. */
  late: boolean;
  /** The person set the next allowance date themselves. */
  planned: boolean;
  upcomingRecurring: Centavos;
  goalAuto: Centavos;
  /** Daily costs like fare from today until the next allowance. */
  essentialsAhead: Centavos;
  pool: Centavos;
  dailyEssentials: Centavos;
  rawSafe: Centavos;
  safeToday: Centavos;
  spentToday: Centavos;
  remainingToday: Centavos;
  warning: boolean;
}

export interface PlanInput {
  setAsidePerDay: Centavos;
  /** What the planner still needs beyond what is in For bills. */
  unfunded: Centavos;
  /** Last day the planner covers; recurring costs up to here are already in `unfunded`. */
  horizonEnd: LocalDate;
}

export function safeToSpend(data: AppData, today: LocalDate, spendable: Centavos, potId: ID | undefined, planIn: PlanInput): SafeResult {
  const income = countedIncome(data.transactions, data.categories);
  const { days, gap, lastIncome, late, planned } = nextAllowance(income, data.categories, data.incomeProfile, today);
  const spentToday = countedSpendingOn(data.transactions, today, potId);
  // Daily costs logged today (fare) are reserved below, so add them back like other spending today.
  const dailyIds = new Set(data.recurring.filter(isDailyKind).map((r) => r.id));
  const essentialsLoggedToday = data.transactions
    .filter((t) => t.date === today && t.type === 'expense' && t.recurringId && dailyIds.has(t.recurringId) && t.walletId !== potId)
    .reduce((s, t) => s + t.amount, 0);
  // Start from what was spendable before today's spending, so nothing is counted twice.
  const base = spendable + spentToday + essentialsLoggedToday;
  // Set aside the daily amount for each day until the next allowance, but never more than is still needed.
  const unfunded = Math.max(0, planIn.unfunded);
  const spread = planIn.setAsidePerDay * days;
  const setAsideTotal = Math.min(unfunded, spread);
  const lastDay = addDays(today, days - 1);
  const from = planIn.horizonEnd > today ? planIn.horizonEnd : today;
  const upcomingRecurring = lastDay > from ? upcomingOccurrences(data.recurring, from, lastDay).reduce((s, o) => s + o.recurring.amount, 0) : 0;
  let essentialsAhead = 0;
  for (let i = 0; i < days; i++) essentialsAhead += dailyEssentialsOn(data.recurring, addDays(today, i));
  const goalAuto = 0;
  const pool = base - setAsideTotal - upcomingRecurring - essentialsAhead - goalAuto;
  const dailyEssentials = dailyEssentialsOn(data.recurring, today);
  const rawSafe = Math.floor(pool / days / 100) * 100;
  const safeToday = Math.max(0, rawSafe);
  return {
    spendable,
    base,
    setAsidePerDay: planIn.setAsidePerDay,
    setAsideTotal,
    setAsideAll: unfunded > 0 && unfunded <= spread,
    days,
    gap,
    lastIncome,
    late,
    planned,
    upcomingRecurring,
    goalAuto,
    essentialsAhead,
    pool,
    dailyEssentials,
    rawSafe,
    safeToday,
    spentToday,
    remainingToday: safeToday - spentToday,
    warning: pool <= 0
  };
}
