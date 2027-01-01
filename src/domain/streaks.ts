import { addDays } from '../lib/dates';
import { countedSpendingOn } from './safeToSpend';
import type { BudgetDay, ID, LocalDate, NoSpendDay, Transaction } from './types';

/**
 * Days in a row at or under the safe-to-spend amount worked out for that day.
 * Counts back from yesterday; today counts too while it is still under.
 */
export function underBudgetStreak(
  budgetDays: BudgetDay[],
  txs: Transaction[],
  potId: ID | undefined,
  today: LocalDate,
  safeToday: number
): number {
  const safeBy = new Map(budgetDays.map((b) => [b.date, b.safe]));
  let n = 0;
  for (let d = addDays(today, -1); ; d = addDays(d, -1)) {
    const safe = safeBy.get(d);
    if (safe === undefined) break;
    if (countedSpendingOn(txs, d, potId) > safe) break;
    n++;
    if (n > 3650) break;
  }
  if (countedSpendingOn(txs, today, potId) <= safeToday) n++;
  return n;
}

/** Days in a row with at least one entry or a "No spending today" tap. */
export function loggingStreak(txs: Transaction[], noSpend: NoSpendDay[], today: LocalDate): number {
  const days = new Set<LocalDate>([...txs.map((t) => t.date), ...noSpend.map((d) => d.date)]);
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d) && n < 3650) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function bestRun(dates: LocalDate[]): number {
  const s = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  let prev: LocalDate | null = null;
  for (const d of s) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}
