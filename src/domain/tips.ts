import { addDays, daysBetween, startOfMonth, startOfWeek } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { spendingOf } from './balances';
import type { IncomeEstimate } from './income';
import type { PlanResult } from './planner';
import { monthlyCost } from './recurring';
import type { AppData, Centavos, LocalDate, Transaction } from './types';

export interface Tip {
  id: string;
  text: string;
  action?: { label: string; to: string };
  icon: string;
}

const peso = (c: Centavos) => formatMoney(c, { whole: true });

function expensesBetween(txs: Transaction[], from: LocalDate, to: LocalDate) {
  // Tips talk about what the person spent, so a split bill counts only their share.
  return txs
    .filter((t) => t.type === 'expense' && t.date >= from && t.date <= to && !t.loanPaymentId)
    .map((t) => (t.notMine ? { ...t, amount: spendingOf(t) } : t))
    .filter((t) => t.amount > 0);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function weekKey(today: LocalDate, weekStartsOn: 0 | 1): string {
  return startOfWeek(today, weekStartsOn);
}

const NEEDS = /transport|school|bill|health|load/i;
const MEAL = /lunch|breakfast|dinner|almusal|tanghalian|hapunan|ulam|silog|\bmeal|\brice\b|kanin|carinderia|karinderya|canteen/i;

/** Every tip that applies right now, built from the person's own numbers. */
export function allTips(data: AppData, today: LocalDate, plan: PlanResult, income: IncomeEstimate): Tip[] {
  const tips: Tip[] = [];
  const wk = startOfWeek(today, data.settings.weekStartsOn);
  const elapsed = daysBetween(wk, today);
  const lastWk = addDays(wk, -7);
  const thisWeek = expensesBetween(data.transactions, wk, today);
  const lastWeekSame = expensesBetween(data.transactions, lastWk, addDays(lastWk, elapsed));
  const catName = new Map(data.categories.map((c) => [c.id, c.name]));
  const goal = data.goals.find((g) => g.status === 'active');
  /** Something the person could choose to cut: not fare, school, bills, health, or a regular cost. */
  const optional = (t: Transaction) => !t.recurringId && !NEEDS.test(catName.get(t.categoryId ?? '') ?? '');

  // 1. Category growing fastest week on week.
  const sumBy = (list: Transaction[]) => {
    const m = new Map<string, { total: Centavos; n: number }>();
    for (const t of list) {
      const k = t.categoryId ?? 'none';
      const v = m.get(k) ?? { total: 0, n: 0 };
      v.total += t.amount;
      v.n += 1;
      m.set(k, v);
    }
    return m;
  };
  const now = sumBy(thisWeek);
  const before = sumBy(lastWeekSame);
  let best: { id: string; now: Centavos; pct: number; n: number } | null = null;
  for (const [id, v] of now) {
    const b = before.get(id)?.total ?? 0;
    if (b <= 0 || v.total < 20000) continue;
    const pct = Math.round(((v.total - b) / b) * 100);
    if (pct >= 25 && (!best || pct > best.pct)) best = { id, now: v.total, pct, n: v.n };
  }
  if (best) {
    const name = catName.get(best.id) ?? 'Spending';
    const avg = Math.round(best.now / Math.max(1, best.n));
    const save = Math.round((avg * 2) / 100) * 100;
    const action = /food/i.test(name)
      ? `Bringing baon twice this week saves about ${peso(save)}.`
      : NEEDS.test(name)
        ? 'If it was a one-time thing, no need to change anything.'
        : `Skipping two of those buys saves about ${peso(save)}.`;
    tips.push({ id: 'cat_up', icon: 'trending-up', text: `${name} is up ${best.pct}% on last week (${peso(best.now)} so far). ${action}` });
  }

  // 2. Lots of small buys.
  const small = thisWeek.filter((t) => t.amount < 6000 && optional(t));
  if (small.length >= 5) {
    const total = small.reduce((s, t) => s + t.amount, 0);
    tips.push({
      id: 'small_buys',
      icon: 'coins',
      text: `You made ${small.length} buys under ₱60 this week, ${peso(total)} in all. Picking one snack a day instead keeps about ${peso(Math.round(total / 2))} with you.`
    });
  }

  // 3. The same thing again and again.
  const notes = new Map<string, { label: string; n: number; total: Centavos }>();
  for (const t of thisWeek.filter(optional)) {
    const label = (t.note ?? '').trim();
    if (label.length < 3) continue;
    const k = label.toLowerCase();
    const v = notes.get(k) ?? { label, n: 0, total: 0 };
    v.n += 1;
    v.total += t.amount;
    notes.set(k, v);
  }
  const rep = [...notes.values()].filter((v) => v.n >= 3).sort((a, b) => b.total - a.total)[0];
  if (rep) {
    const half = Math.round(((rep.total / rep.n) * 2) / 100) * 100;
    tips.push({
      id: 'repeat',
      icon: 'repeat',
      text: `${rep.label}, ${rep.n} times this week: ${peso(rep.total)}. ${MEAL.test(rep.label) ? 'Bringing baon for two of them' : 'Skipping two'} puts ${peso(half)} ${goal ? `toward ${goal.name}` : 'back in your pocket'}.`,
      action: goal ? { label: 'Open goals', to: '/goals' } : undefined
    });
  }

  // 4. Transfer fees this month.
  const fees = data.transactions
    .filter((t) => t.type === 'transfer' && t.fee && t.date >= startOfMonth(today) && t.date <= today)
    .reduce((s, t) => s + (t.fee ?? 0), 0);
  if (fees >= 2000) {
    tips.push({
      id: 'fees',
      icon: 'arrow-left-right',
      text: `You paid ${peso(fees)} in cash-in and transfer fees this month. Cashing in bigger amounts less often cuts that down.`
    });
  }

  // 5. Next loan payment and how ready it is.
  const nextLoan = plan.obligations.find((o) => o.kind === 'loan' && daysBetween(today, o.dueDate) <= 10 && o.ready < o.amount);
  if (nextLoan) {
    const until = daysBetween(today, nextLoan.dueDate);
    const days = Math.max(1, until);
    const pct = Math.round((nextLoan.ready / nextLoan.amount) * 100);
    const perDay = Math.ceil((nextLoan.amount - nextLoan.ready) / days / 100) * 100;
    tips.push({
      id: 'due',
      icon: 'lock',
      text:
        until < 0
          ? `${nextLoan.title} is ${-until} ${until === -1 ? 'day' : 'days'} late. ${peso(perDay)} more covers it. Paying soon keeps late fees from growing.`
          : `${nextLoan.title} is due ${until === 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`} and ${pct}% is set aside. ${until === 0 ? `${peso(perDay)} more` : `${peso(perDay)} a day`} covers it.`,
      action: { label: 'Open planner', to: '/planner' }
    });
  }

  // 6. Subscriptions per month, in days of allowance.
  const subs = data.recurring.filter((r) => r.active && r.kind === 'subscription');
  if (subs.length && income.avgDaily > 0) {
    const monthly = subs.reduce((s, r) => s + monthlyCost(r), 0);
    const days = (monthly / income.avgDaily).toFixed(1);
    const names = subs.slice(0, 2).map((s) => s.name).join(' and ') + (subs.length > 2 ? ' and others' : '');
    tips.push({
      id: 'subs',
      icon: 'tv',
      text: `${names} ${subs.length === 1 ? 'costs' : 'cost'} ${peso(monthly)} a month. That's ${days} days of what usually comes in. Pausing one you rarely use helps.`,
      action: { label: 'See recurring', to: '/recurring' }
    });
  }

  // 7. Good news.
  const spentNow = thisWeek.reduce((s, t) => s + t.amount, 0);
  const spentBefore = lastWeekSame.reduce((s, t) => s + t.amount, 0);
  if (spentBefore > 0 && spentNow <= spentBefore * 0.85) {
    const pct = Math.round(((spentBefore - spentNow) / spentBefore) * 100);
    tips.push({ id: 'less', icon: 'sparkles', text: `You've spent ${pct}% less than this time last week. Nice work, keep it going.` });
  }

  return tips;
}

/** Up to 3 tips, rotated weekly, minus the ones dismissed this week. */
export function tipsForWeek(all: Tip[], dismissed: Set<string>, key: string, max = 3): Tip[] {
  return all
    .filter((t) => !dismissed.has(`${t.id}:${key}`))
    .sort((a, b) => hash(a.id + key) - hash(b.id + key))
    .slice(0, max);
}
