import { addDays, addMonths, daysBetween, weekday } from '../lib/dates';
import type { Centavos, LocalDate, Recurring, RecurringSkip, Transaction, Wallet } from './types';

export const isDailyKind = (r: Recurring) => r.frequency === 'daily' || r.frequency === 'weekdays';

/** The due date an entry covers, even if the entry itself was moved to another day. */
export const occurrenceOf = (t: Transaction): LocalDate => t.recurringDate ?? t.date;

/** Auto-log needs a wallet that is still in use. Otherwise the item asks first. */
export const logsItself = (r: Recurring, wallets: Wallet[]) => r.autoLog && wallets.some((w) => w.id === r.walletId && !w.archived);

/** Every date the item falls on between from and to (inclusive). */
export function occurrences(r: Recurring, from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  if (!r.active) return out;
  const end = r.endDate && r.endDate < to ? r.endDate : to;
  if (end < from || end < r.startDate) return out;
  const start = r.startDate > from ? r.startDate : from;

  if (r.frequency === 'daily' || r.frequency === 'weekdays') {
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const wd = weekday(d);
      if (r.frequency === 'weekdays' && (wd === 0 || wd === 6)) continue;
      out.push(d);
    }
    return out;
  }
  if (r.frequency === 'monthly') {
    for (let i = 0; i < 1200; i++) {
      const d = addMonths(r.startDate, i);
      if (d > end) break;
      if (d >= start) out.push(d);
    }
    return out;
  }
  const step = r.frequency === 'weekly' ? 7 : Math.max(1, r.interval ?? 1);
  const offset = daysBetween(r.startDate, start);
  const k = Math.max(0, Math.ceil(offset / step));
  for (let d = addDays(r.startDate, k * step); d <= end; d = addDays(d, step)) out.push(d);
  return out;
}

/** Average cost per month, for the "₱548 a month" header. */
export function monthlyCost(r: Recurring): Centavos {
  if (!r.active) return 0;
  switch (r.frequency) {
    case 'daily':
      return Math.round(r.amount * 30.44);
    case 'weekdays':
      return Math.round(r.amount * 21.7);
    case 'weekly':
      return Math.round((r.amount * 30.44) / 7);
    case 'monthly':
      return r.amount;
    case 'custom_days':
      return Math.round((r.amount * 30.44) / Math.max(1, r.interval ?? 1));
  }
}

/** Daily costs (like fare) that apply on a given day. */
export function dailyEssentialsOn(items: Recurring[], day: LocalDate): Centavos {
  const wd = weekday(day);
  return items
    .filter((r) => r.active && isDailyKind(r) && r.startDate <= day && (!r.endDate || r.endDate >= day))
    .filter((r) => r.frequency === 'daily' || (wd !== 0 && wd !== 6))
    .reduce((s, r) => s + r.amount, 0);
}

export function isLogged(r: Recurring, date: LocalDate, txs: Transaction[]): boolean {
  return txs.some((t) => t.recurringId === r.id && occurrenceOf(t) === date);
}

export interface PendingOccurrence {
  recurring: Recurring;
  date: LocalDate;
}

/**
 * Non-daily occurrences due up to today that are not logged or skipped yet.
 * Looks back at most 45 days, and never before the item was created.
 */
export function dueOccurrences(
  items: Recurring[],
  txs: Transaction[],
  skips: RecurringSkip[],
  today: LocalDate
): PendingOccurrence[] {
  const skipped = new Set(skips.map((s) => s.id));
  const logged = new Set(txs.filter((t) => t.recurringId).map((t) => `${t.recurringId}:${occurrenceOf(t)}`));
  const out: PendingOccurrence[] = [];
  for (const r of items) {
    if (!r.active || isDailyKind(r)) continue;
    const floor = [addDays(today, -45), r.createdOn ?? r.startDate, r.startDate].sort().pop() as LocalDate;
    for (const d of occurrences(r, floor, today)) {
      const key = `${r.id}:${d}`;
      if (!logged.has(key) && !skipped.has(key)) out.push({ recurring: r, date: d });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Non-daily occurrences after today up to `to`. */
export function upcomingOccurrences(items: Recurring[], today: LocalDate, to: LocalDate): PendingOccurrence[] {
  const out: PendingOccurrence[] = [];
  for (const r of items) {
    if (!r.active || isDailyKind(r)) continue;
    for (const d of occurrences(r, addDays(today, 1), to)) out.push({ recurring: r, date: d });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
