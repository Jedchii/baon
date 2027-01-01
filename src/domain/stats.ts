import { addDays, addMonths, daysBetween, endOfMonth, fmtDate, startOfMonth, startOfWeek } from '../lib/dates';
import { incomeOf, spendingOf, txEffects } from './balances';
import type { Category, Centavos, ID, LocalDate, Transaction, Wallet } from './types';

export type Period = 'week' | 'month' | 'year';

export interface Range {
  from: LocalDate;
  to: LocalDate;
}

export function periodRange(period: Period, anchor: LocalDate, weekStartsOn: 0 | 1): Range {
  if (period === 'week') {
    const from = startOfWeek(anchor, weekStartsOn);
    return { from, to: addDays(from, 6) };
  }
  if (period === 'month') return { from: startOfMonth(anchor), to: endOfMonth(anchor) };
  const y = anchor.slice(0, 4);
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

export function shiftAnchor(period: Period, anchor: LocalDate, by: number): LocalDate {
  if (period === 'week') return addDays(anchor, 7 * by);
  if (period === 'month') return addMonths(startOfMonth(anchor), by);
  return addMonths(anchor.slice(0, 4) + '-01-01', 12 * by);
}

export function rangeLabel(period: Period, r: Range, today: LocalDate): string {
  const current = today >= r.from && today <= r.to;
  if (period === 'week') return current ? 'This week' : `${fmtDate(r.from)} to ${fmtDate(r.to)}`;
  if (period === 'month') return current ? `${fmtDate(r.from, 'MMMM')} so far` : fmtDate(r.from, 'MMMM yyyy');
  return current ? `${r.from.slice(0, 4)} so far` : r.from.slice(0, 4);
}

export function inRange(t: Transaction, r: Range) {
  return t.date >= r.from && t.date <= r.to;
}

export function totalsFor(txs: Transaction[], r: Range): { income: Centavos; spending: Centavos; net: Centavos } {
  let income = 0;
  let spending = 0;
  for (const t of txs) {
    if (!inRange(t, r)) continue;
    income += incomeOf(t);
    spending += spendingOf(t);
  }
  return { income, spending, net: income - spending };
}

/** The previous period, cut to the same number of days when the current one is still running. */
export function comparisonRange(period: Period, r: Range, today: LocalDate, weekStartsOn: 0 | 1): Range {
  const prev = periodRange(period, shiftAnchor(period, r.from, -1), weekStartsOn);
  if (today >= r.from && today <= r.to) {
    const elapsed = daysBetween(r.from, today);
    const to = addDays(prev.from, elapsed);
    return { from: prev.from, to: to < prev.to ? to : prev.to };
  }
  return prev;
}

export function pctChange(now: Centavos, before: Centavos): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

export interface Bucket {
  label: string;
  from: LocalDate;
  to: LocalDate;
  income: Centavos;
  spending: Centavos;
  future: boolean;
}

export function buckets(period: Period, r: Range, txs: Transaction[], today: LocalDate): Bucket[] {
  const spans: Array<[string, LocalDate, LocalDate]> = [];
  if (period === 'week') {
    for (let i = 0; i < 7; i++) {
      const d = addDays(r.from, i);
      spans.push([fmtDate(d, 'EEEEE'), d, d]);
    }
  } else if (period === 'month') {
    let start = r.from;
    while (start <= r.to) {
      let end = addDays(start, 6);
      if (end > r.to || daysBetween(end, r.to) < 3) end = r.to;
      spans.push([`${Number(start.slice(8))}-${Number(end.slice(8))}`, start, end]);
      start = addDays(end, 1);
    }
  } else {
    for (let m = 0; m < 12; m++) {
      const from = addMonths(r.from, m);
      spans.push([fmtDate(from, 'MMMMM'), from, endOfMonth(from)]);
    }
  }
  return spans.map(([label, from, to]) => {
    const t = totalsFor(txs, { from, to });
    return { label, from, to, income: t.income, spending: t.spending, future: from > today };
  });
}

export interface CategorySlice {
  id: ID | 'fees' | 'none';
  name: string;
  amount: Centavos;
  count: number;
}

export function spendingByCategory(txs: Transaction[], r: Range, categories: Category[]): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const m = new Map<string, CategorySlice>();
  const add = (id: CategorySlice['id'], name: string, amount: Centavos) => {
    const s = m.get(id) ?? { id, name, amount: 0, count: 0 };
    s.amount += amount;
    s.count += 1;
    m.set(id, s);
  };
  for (const t of txs) {
    if (!inRange(t, r)) continue;
    if (t.type === 'expense') {
      const mine = spendingOf(t);
      if (!mine) continue;
      const c = t.categoryId ? byId.get(t.categoryId) : undefined;
      add(c ? c.id : 'none', c ? c.name : 'Uncategorised', mine);
    } else if (t.type === 'transfer' && t.fee) {
      add('fees', 'Fees', t.fee);
    }
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

/** Total balance at the end of each day in the range (stops at today). */
export function balanceSeries(wallets: Wallet[], txs: Transaction[], r: Range, today: LocalDate): Array<{ date: LocalDate; total: Centavos }> {
  const live = new Set(wallets.filter((w) => !w.archived).map((w) => w.id));
  let running = wallets.filter((w) => !w.archived).reduce((s, w) => s + w.openingBalance, 0);
  const sorted = [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const delta = (t: Transaction) => txEffects(t).reduce((s, [wid, d]) => s + (live.has(wid) ? d : 0), 0);
  let i = 0;
  while (i < sorted.length && sorted[i].date < r.from) running += delta(sorted[i++]);
  const out: Array<{ date: LocalDate; total: Centavos }> = [];
  const end = r.to < today ? r.to : today;
  for (let d = r.from; d <= end; d = addDays(d, 1)) {
    while (i < sorted.length && sorted[i].date === d) running += delta(sorted[i++]);
    out.push({ date: d, total: running });
  }
  return out;
}

export function biggestExpenses(txs: Transaction[], r: Range, n = 5): Transaction[] {
  return txs
    .filter((t) => t.type === 'expense' && inRange(t, r) && spendingOf(t) > 0)
    .sort((a, b) => spendingOf(b) - spendingOf(a))
    .slice(0, n);
}
