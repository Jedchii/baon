import { addDays, daysBetween } from '../lib/dates';
import type { Category, Centavos, IncomeInterval, LocalDate, Transaction } from './types';

export interface IncomeEstimate {
  avgDaily: Centavos;
  perWeek: Centavos;
  early: boolean;
  slowWeek: boolean;
  last7: Centavos;
  weeks: Centavos[]; // last 4 weeks, oldest first
  hasHistory: boolean;
}

const sumIn = (txs: Transaction[], from: LocalDate, to: LocalDate) =>
  txs.filter((t) => t.date >= from && t.date <= to).reduce((s, t) => s + t.amount, 0);

/** Income that counts for the estimate: real money in, not refunds. */
export function countedIncome(txs: Transaction[], categories: Category[]): Transaction[] {
  const refund = new Set(categories.filter((c) => c.type === 'income' && /refund/i.test(c.name)).map((c) => c.id));
  // Friends paying back utang and goal money coming back are not new income.
  return txs.filter((t) => t.type === 'income' && !t.utangId && !t.goalId && !(t.categoryId && refund.has(t.categoryId)));
}

/**
 * Average daily income from the last 28 days. The last 14 days count twice,
 * so the estimate follows changes faster. With under 14 days of history it is an early estimate.
 */
export function estimateIncome(allTxs: Transaction[], categories: Category[], today: LocalDate): IncomeEstimate {
  const income = countedIncome(allTxs, categories).filter((t) => t.date <= today);
  const firstEntry = allTxs.reduce<LocalDate | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const weeks = [3, 2, 1, 0].map((w) => sumIn(income, addDays(today, -7 * w - 6), addDays(today, -7 * w)));
  const last7 = weeks[3];
  if (!firstEntry) {
    return { avgDaily: 0, perWeek: 0, early: true, slowWeek: false, last7: 0, weeks, hasHistory: false };
  }
  const historyDays = Math.max(1, daysBetween(firstEntry, today) + 1);
  let avgDaily: number;
  let early = false;
  if (historyDays < 14) {
    early = true;
    avgDaily = sumIn(income, firstEntry, today) / Math.max(7, historyDays);
  } else {
    const recent = sumIn(income, addDays(today, -13), today);
    const prevDays = Math.min(14, historyDays - 14);
    const prev = prevDays > 0 ? sumIn(income, addDays(today, -27), addDays(today, -14)) : 0;
    avgDaily = (2 * recent + prev) / (28 + prevDays);
  }
  const avg = Math.round(avgDaily);
  const slowWeek = historyDays >= 14 && avg > 0 && last7 < 0.6 * avg * 7;
  return { avgDaily: avg, perWeek: avg * 7, early, slowWeek, last7, weeks, hasHistory: true };
}

const INTERVAL_DAYS: Record<Exclude<IncomeInterval, 'irregular'>, number> = {
  daily: 1,
  weekly: 7,
  biweekly: 14,
  monthly: 30
};

/** Typical days between income: from the profile, or the average gap between income days (default 7). */
export function incomeGap(income: Transaction[], interval: IncomeInterval | undefined, today: LocalDate): number {
  if (interval && interval !== 'irregular') return INTERVAL_DAYS[interval];
  const days = [...new Set(income.filter((t) => t.date <= today && t.date >= addDays(today, -90)).map((t) => t.date))].sort();
  if (days.length < 2) return 7;
  const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d));
  const avg = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  return Math.max(1, Math.round(avg));
}

/** Days until the next money is expected, at least 1. */
export function daysUntilNextIncome(
  income: Transaction[],
  interval: IncomeInterval | undefined,
  today: LocalDate
): { days: number; gap: number; lastIncome?: LocalDate } {
  const gap = incomeGap(income, interval, today);
  const last = income.filter((t) => t.date <= today).reduce<LocalDate | undefined>((m, t) => (!m || t.date > m ? t.date : m), undefined);
  if (!last) return { days: Math.min(gap, 7), gap };
  const since = daysBetween(last, today);
  let days = gap - since;
  if (days < 1) days = 1;
  return { days: Math.min(days, gap), gap, lastIncome: last };
}
