import { addDays, fmtDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { Totals } from './balances';
import { incomeOf, spendingOf } from './balances';
import { transactionsCsv } from './csv';
import type { IncomeEstimate } from './income';
import { lateFeeFor, loanRemaining, loanTotal, nextUnpaid, paidCount } from './loans';
import type { PlanResult } from './planner';
import { monthlyCost } from './recurring';
import type { SafeResult } from './safeToSpend';
import { spendingByCategory } from './stats';
import type { AppData, LocalDate, Transaction } from './types';
import { utangRemaining } from './utang';

export type ExportRange = 'all' | '90d' | '365d';

export interface ClaudeExportOptions {
  range: ExportRange;
  includeNotes: boolean;
  question?: string;
}

export interface ClaudeExportInput {
  data: AppData;
  today: LocalDate;
  totals: Totals;
  plan: PlanResult;
  safe: SafeResult;
  income: IncomeEstimate;
  goalSaved: Map<string, number>;
}

const p = (c: number) => formatMoney(c);
const d = (s: LocalDate) => fmtDate(s, 'd MMM yyyy');

const INTERVAL: Record<string, string> = {
  daily: 'every day',
  weekly: 'every week',
  biweekly: 'every two weeks',
  monthly: 'every month',
  irregular: 'at no fixed time'
};

const FREQ: Record<string, string> = {
  daily: 'every day',
  weekdays: 'every school day',
  weekly: 'weekly',
  monthly: 'monthly',
  custom_days: 'every few days'
};

export function rangeStart(range: ExportRange, today: LocalDate, txs: Transaction[]): LocalDate {
  if (range === '90d') return addDays(today, -89);
  if (range === '365d') return addDays(today, -364);
  return txs.reduce((m, t) => (t.date < m ? t.date : m), today);
}

/**
 * One plain-text block to paste into Claude: a short brief, the current picture,
 * loans, recurring costs, utang, goals, totals, and every transaction as CSV.
 */
export function buildClaudeExport(input: ClaudeExportInput, opts: ClaudeExportOptions): { text: string; count: number } {
  const { data, today, totals, plan, safe, income, goalSaved } = input;
  const from = rangeStart(opts.range, today, data.transactions);
  const txs = data.transactions.filter((t) => t.date >= from && t.date <= today);
  const L: string[] = [];

  L.push('# My money, exported from Baon');
  L.push('');
  L.push(
    "I'm a college student in the Philippines. All amounts are in Philippine pesos (PHP). My allowance changes in amount and timing, I keep money as cash and in e-wallets, and I sometimes use PayLater."
  );
  L.push('');
  L.push('Please read my data below and give me honest, practical advice:');
  L.push('1. Where is most of my money going, and what could I cut without making student life miserable?');
  L.push('2. Can I pay my PayLater loans and other bills on time? What should I pay first?');
  L.push('3. How much should I set aside each day or week, and how fast can I reach my savings goals?');
  L.push('4. Anything risky you notice, like late fees, lots of small buys, or debts to friends?');
  L.push('Use my real numbers, keep it short, and ask me if something is unclear.');
  if (opts.question?.trim()) {
    L.push('');
    L.push(`My question: ${opts.question.trim()}`);
  }
  L.push('');
  L.push(`Exported ${d(today)}. Transactions cover ${d(from)} to ${d(today)}.`);

  L.push('');
  L.push('## Right now');
  L.push(`- Total balance: ${p(totals.total)}`);
  L.push(`- Spendable (not set aside): ${p(totals.spendable)}`);
  L.push(`- In my "For bills" pot (kept for PayLater and bills): ${p(totals.billsPot)}`);
  L.push(`- Saved toward goals: ${p(totals.goalReserve)}`);
  L.push(`- Safe to spend today, as Baon works it out: ${p(safe.safeToday)} (${p(safe.spentToday)} spent so far today)`);
  const interval = data.incomeProfile.usualInterval ? INTERVAL[data.incomeProfile.usualInterval] : 'unknown';
  L.push(
    `- Money coming in lately: about ${p(income.perWeek)} a week${income.early ? ' (early estimate, little history)' : ''}${income.slowWeek ? ', and this week has been slow' : ''}. Usually arrives ${interval}.${
      safe.late ? ' The next one looks late.' : safe.planned && data.incomeProfile.nextDate ? ` The next one is expected on ${d(data.incomeProfile.nextDate)}.` : ''
    }`
  );
  if (plan.setAsidePerDay > 0) {
    L.push(
      `- To cover upcoming payments, Baon suggests setting aside ${p(plan.setAsidePerDay)} a day${plan.setAsideUntil ? ` until ${d(plan.setAsideUntil)}` : ''} (${plan.status === 'tight' ? 'tight compared with my income' : 'within my usual income'}).`
    );
  }

  L.push('');
  L.push('## Wallets');
  L.push('| Wallet | Kind | Balance |');
  L.push('| --- | --- | --- |');
  for (const w of data.wallets.filter((x) => !x.archived).sort((a, b) => a.sortOrder - b.sortOrder)) {
    const kind = w.kind === 'bills_pot' ? 'For bills pot' : w.kind === 'emoney' ? 'E-wallet' : w.kind === 'bank' ? 'Bank' : 'Cash';
    L.push(`| ${w.name} | ${kind} | ${p(totals.balances.get(w.id) ?? 0)} |`);
  }

  const loans = data.loans.filter((l) => l.status === 'active');
  L.push('');
  L.push('## PayLater loans');
  if (!loans.length) L.push('None active.');
  for (const l of loans) {
    const n = nextUnpaid(l);
    const late = l.lateFee.kind === 'fixed' ? `${p(l.lateFee.value)} per missed payment` : `${l.lateFee.value}% per missed payment`;
    const parts = [
      `- ${l.provider}${l.label ? ` (${l.label})` : ''}: ${p(loanRemaining(l))} left of ${p(loanTotal(l))}`,
      `${paidCount(l)} of ${l.installments.length} payments made`,
      `interest ${p(l.interest)} total`,
      `late fee ${late}`
    ];
    if (n) parts.push(`next ${p(n.amount)} due ${d(n.dueDate)}${n.dueDate < today ? ` (OVERDUE, late fee would be ${p(lateFeeFor(l, n))})` : ''}`);
    L.push(parts.join('; ') + '.');
  }
  const paidLoans = data.loans.filter((l) => l.status === 'paid');
  if (paidLoans.length) L.push(`Paid off before: ${paidLoans.map((l) => `${l.provider}${l.label ? ` (${l.label})` : ''}`).join(', ')}.`);

  const wallet = new Map(data.wallets.map((w) => [w.id, w.name]));
  const rec = data.recurring.filter((r) => r.active);
  L.push('');
  L.push('## Recurring costs');
  if (!rec.length) L.push('None set up.');
  for (const r of rec) {
    L.push(`- ${r.name}: ${p(r.amount)} ${FREQ[r.frequency]} from ${wallet.get(r.walletId) ?? 'a wallet'}, about ${p(monthlyCost(r))} a month (${r.kind})`);
  }

  const open = data.utang.filter((u) => u.status === 'open');
  L.push('');
  L.push('## Utang (money between me and friends)');
  if (!open.length) L.push('Nothing open.');
  for (const u of open) {
    const who = u.direction === 'owes_me' ? `${u.person} owes me` : `I owe ${u.person}`;
    L.push(`- ${who} ${p(utangRemaining(u))}${u.reason ? ` for ${u.reason}` : ''}, since ${d(u.date)}${u.dueDate ? `, due ${d(u.dueDate)}` : ''}`);
  }

  const goals = data.goals.filter((g) => g.status !== 'archived');
  L.push('');
  L.push('## Savings goals');
  if (!goals.length) L.push('None yet.');
  for (const g of goals) {
    L.push(`- ${g.name}: ${p(Math.max(0, goalSaved.get(g.id) ?? 0))} saved of ${p(g.target)}${g.targetDate ? `, by ${d(g.targetDate)}` : ''}${g.status === 'reached' ? ' (reached)' : ''}`);
  }

  const months = new Map<string, { income: number; spending: number }>();
  for (const t of txs) {
    const k = t.date.slice(0, 7);
    const v = months.get(k) ?? { income: 0, spending: 0 };
    v.income += incomeOf(t);
    v.spending += spendingOf(t);
    months.set(k, v);
  }
  L.push('');
  L.push('## Month by month');
  L.push('| Month | Money in | Spent | Kept |');
  L.push('| --- | --- | --- | --- |');
  for (const [k, v] of [...months.entries()].sort()) {
    L.push(`| ${fmtDate(k + '-01', 'MMM yyyy')} | ${p(v.income)} | ${p(v.spending)} | ${p(v.income - v.spending)} |`);
  }

  const cats = spendingByCategory(txs, { from, to: today }, data.categories);
  const spentAll = cats.reduce((s, c) => s + c.amount, 0);
  L.push('');
  L.push('## Spending by category');
  L.push('| Category | Spent | Share | Times |');
  L.push('| --- | --- | --- | --- |');
  for (const c of cats) {
    L.push(`| ${c.name} | ${p(c.amount)} | ${spentAll ? Math.round((c.amount / spentAll) * 100) : 0}% | ${c.count} |`);
  }

  L.push('');
  L.push(`## All transactions (${txs.length})`);
  L.push('Types: expense is money spent, income is money received, transfer moves money between my own wallets (only the fee is spending).');
  if (txs.some((t) => t.notMine)) {
    L.push('my_share_php is filled in for bills I split with friends: only that part is my spending. When a friend pays me back it is 0.00, because it is not new money in.');
  }
  L.push('```csv');
  L.push(transactionsCsv(data, txs, opts.includeNotes));
  L.push('```');

  return { text: L.join('\n'), count: txs.length };
}
