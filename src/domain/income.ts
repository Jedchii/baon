import { addDays, daysBetween, toLocalDate } from '../lib/dates';
import type { Category, Centavos, IncomeInterval, IncomeProfile, LocalDate, Transaction } from './types';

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

/** When the allowance is late, stretch what is left over this many days. */
const LATE_DAYS = 3;
/** Forget a planned date this long after it passes. */
const PLANNED_GRACE_DAYS = 14;

export interface NextIncome {
  days: number;
  gap: number;
  lastIncome?: LocalDate;
  /** It was expected by now and has not been logged. */
  late: boolean;
  /** The days come from a date the person set. */
  planned: boolean;
}

/** Allowance entries when there are recent ones, so a small gift does not restart the count. */
export function allowanceOnly(income: Transaction[], categories: Category[], since: LocalDate): Transaction[] {
  const ids = new Set(categories.filter((c) => c.type === 'income' && /allowance/i.test(c.name)).map((c) => c.id));
  const only = income.filter((t) => t.categoryId && ids.has(t.categoryId));
  return only.some((t) => t.date >= since) ? only : income;
}

/** Days until the next allowance: the date the person set if there is one, else their usual rhythm. */
export function nextAllowance(income: Transaction[], categories: Category[], profile: IncomeProfile, today: LocalDate): NextIncome {
  const past = income.filter((t) => t.date <= today);
  const interval = profile.usualInterval;
  const gap = incomeGap(past, interval, today);
  const rhythm = interval && interval !== 'irregular' ? allowanceOnly(past, categories, addDays(today, -2 * Math.max(7, gap))) : past;
  const usual = daysUntilNextIncome(rhythm, interval, today);
  const { nextDate, nextDateSetAt } = profile;
  if (!nextDate || !nextDateSetAt || nextDate < addDays(today, -PLANNED_GRACE_DAYS)) return usual;
  const setOn = toLocalDate(new Date(nextDateSetAt));
  const arrived = allowanceOnly(past, categories, '').some((t) => t.createdAt > nextDateSetAt && t.date >= setOn);
  if (arrived) return usual;
  if (nextDate > today) return { ...usual, days: daysBetween(today, nextDate), late: false, planned: true };
  return { ...usual, days: Math.min(gap, LATE_DAYS), late: true, planned: true };
}

/** Days until the next money is expected, at least 1. If it is late, a few more days so the money lasts. */
export function daysUntilNextIncome(income: Transaction[], interval: IncomeInterval | undefined, today: LocalDate): NextIncome {
  const gap = incomeGap(income, interval, today);
  const last = income.filter((t) => t.date <= today).reduce<LocalDate | undefined>((m, t) => (!m || t.date > m ? t.date : m), undefined);
  if (!last) return { days: Math.min(gap, 7), gap, late: false, planned: false };
  const left = gap - daysBetween(last, today);
  const late = left < 1 && gap > 1;
  return { days: late ? Math.min(gap, LATE_DAYS) : Math.max(1, left), gap, lastIncome: last, late, planned: false };
}
