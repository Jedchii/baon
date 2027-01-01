import { describe, expect, it } from 'vitest';
import { addDays, addMonths, daysBetween, toLocalDate } from '../lib/dates';
import { formatMoney, parseMoneyInput, splitEvenly } from '../lib/money';
import { buildIcs } from '../reminders/ics';
import { computeTotals, walletBalances } from './balances';
import { buildClaudeExport } from './claudeExport';
import { csvCell, transactionsCsv } from './csv';
import { derive } from './derive';
import { countedIncome, daysUntilNextIncome, estimateIncome } from './income';
import { buildSchedule, interestFromMonthlyRate, lateFeeFor, loanRemaining, loanStatus, onTimeStreak } from './loans';
import { allocatePot, setAsidePerDay, type Obligation } from './planner';
import { dueOccurrences, occurrences } from './recurring';
import { countedSpendingOn } from './safeToSpend';
import { loggingStreak } from './streaks';
import { emptyData, id, tx } from './testkit';
import { allTips } from './tips';
import type { Loan, Recurring } from './types';
import { equalShares, splitRemainder, utangRemaining } from './utang';

describe('money', () => {
  it('formats pesos with a real minus sign', () => {
    expect(formatMoney(125000)).toBe('₱1,250.00');
    expect(formatMoney(12550)).toBe('₱125.50');
    expect(formatMoney(-2000)).toBe('−₱20.00');
    expect(formatMoney(0)).toBe('₱0.00');
    expect(formatMoney(150000, { hideZeroCents: true })).toBe('₱1,500');
    expect(formatMoney(150050, { hideZeroCents: true })).toBe('₱1,500.50');
    expect(formatMoney(500, { signed: true })).toBe('+₱5.00');
  });
  it('parses typed amounts into centavos', () => {
    expect(parseMoneyInput('125.5')).toBe(12550);
    expect(parseMoneyInput('₱1,250')).toBe(125000);
    expect(parseMoneyInput('0.05')).toBe(5);
    expect(parseMoneyInput('.5')).toBe(50);
    expect(parseMoneyInput('12.345')).toBeNull();
    expect(parseMoneyInput('-5')).toBeNull();
    expect(parseMoneyInput('abc')).toBeNull();
    expect(parseMoneyInput('')).toBeNull();
  });
  it('splits with the remainder on the last part', () => {
    expect(splitEvenly(131000, 3)).toEqual([43666, 43666, 43668]);
    expect(splitEvenly(100, 3).reduce((a, b) => a + b)).toBe(100);
    expect(splitEvenly(0, 2)).toEqual([0, 0]);
  });
});

describe('dates', () => {
  it('uses local dates and clamps month ends', () => {
    expect(toLocalDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-10', '2026-12-12')).toBe(2);
  });
});

describe('balances', () => {
  it('reconciles expenses, income and transfers with fees', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 100000;
    data.transactions = [
      tx({ type: 'expense', amount: 7500, walletId: 'cash', date: '2026-12-10' }),
      tx({ type: 'income', amount: 20000, walletId: 'gcash', date: '2026-12-10' }),
      tx({ type: 'transfer', amount: 50000, fee: 1500, walletId: 'cash', toWalletId: 'gcash', date: '2026-12-10' }),
      tx({ type: 'transfer', amount: 10000, walletId: 'gcash', toWalletId: 'pot', date: '2026-12-10' })
    ];
    const b = walletBalances(data.wallets, data.transactions);
    expect(b.get('cash')).toBe(100000 - 7500 - 51500);
    expect(b.get('gcash')).toBe(20000 + 50000 - 10000);
    expect(b.get('pot')).toBe(10000);
    const t = computeTotals(data.wallets, data.transactions, [], []);
    expect(t.total).toBe(100000 - 7500 + 20000 - 1500);
    expect(t.total).toBe(t.cash + t.emoney + t.billsPot);
    expect(t.spendable).toBe(t.total - 10000);
  });
  it('excludes goal reserves from spendable but not from the total', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 50000;
    const t = computeTotals(
      data.wallets,
      [],
      [{ id: 'g', name: 'Earphones', target: 180000, color: 'lavender', icon: 'target', status: 'active' }],
      [{ id: 'm', goalId: 'g', walletId: 'cash', amount: 20000, date: '2026-12-01', createdAt: '' }]
    );
    expect(t.total).toBe(50000);
    expect(t.goalReserve).toBe(20000);
    expect(t.spendable).toBe(30000);
  });
});

describe('loans', () => {
  const loan = (): Loan => ({
    id: 'L',
    provider: 'SPayLater',
    principal: 120000,
    interest: 11000,
    lateFee: { kind: 'fixed', value: 5000 },
    plan: 'installments',
    installments: buildSchedule('L', { total: 131000, count: 3, firstDue: '2026-11-12', frequency: 'monthly' }, id),
    purchaseDate: '2026-10-12',
    status: 'active'
  });
  it('builds an even schedule with the remainder last', () => {
    const l = loan();
    expect(l.installments.map((i) => i.amount)).toEqual([43666, 43666, 43668]);
    expect(l.installments.map((i) => i.dueDate)).toEqual(['2026-11-12', '2026-12-12', '2027-01-12']);
    expect(loanRemaining(l)).toBe(131000);
  });
  it('works out interest from a monthly rate', () => {
    expect(interestFromMonthlyRate(120000, 3, 3)).toBe(10800);
  });
  it('flags overdue and due soon, and previews late fees', () => {
    const l = loan();
    l.installments[0].paidAt = '2026-11-11';
    expect(loanStatus(l, '2026-12-10', 3)).toBe('due_soon');
    expect(loanStatus(l, '2026-12-13', 3)).toBe('overdue');
    expect(loanStatus(l, '2026-12-01', 3)).toBe('on_track');
    expect(lateFeeFor(l, l.installments[1])).toBe(5000);
    expect(lateFeeFor({ ...l, lateFee: { kind: 'percent', value: 3 } }, l.installments[1])).toBe(1310);
  });
  it('counts on-time payments back from the latest', () => {
    const l = loan();
    l.installments[0].paidAt = '2026-11-12';
    l.installments[1].paidAt = '2026-12-11';
    expect(onTimeStreak([l])).toBe(2);
    l.installments[1].paidAt = '2026-12-14';
    expect(onTimeStreak([l])).toBe(0);
  });
});

describe('recurring', () => {
  const r = (p: Partial<Recurring>): Recurring => ({
    id: 'r',
    name: 'Spotify',
    kind: 'subscription',
    amount: 14900,
    walletId: 'gcash',
    categoryId: 'bills',
    frequency: 'monthly',
    startDate: '2026-10-31',
    autoLog: false,
    active: true,
    ...p
  });
  it('lists monthly, weekly and weekday dates', () => {
    expect(occurrences(r({}), '2026-11-01', '2027-03-01')).toEqual(['2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28']);
    expect(occurrences(r({ frequency: 'weekly', startDate: '2026-12-01' }), '2026-12-05', '2026-12-20')).toEqual(['2026-12-08', '2026-12-15']);
    expect(occurrences(r({ frequency: 'weekdays', startDate: '2026-12-11' }), '2026-12-11', '2026-12-15')).toEqual([
      '2026-12-11',
      '2026-12-14',
      '2026-12-15'
    ]);
  });
  it('asks only about occurrences not logged or skipped', () => {
    const item = r({ startDate: '2026-11-10', createdOn: '2026-11-01' });
    const txs = [tx({ type: 'expense', amount: 14900, walletId: 'gcash', date: '2026-11-10', recurringId: 'r' })];
    expect(dueOccurrences([item], txs, [], '2026-12-12').map((p) => p.date)).toEqual(['2026-12-10']);
    expect(dueOccurrences([item], txs, [{ id: 'r:2026-12-10', recurringId: 'r', date: '2026-12-10' }], '2026-12-12')).toEqual([]);
  });
});

describe('income estimate', () => {
  it('labels an early estimate and divides by at least 7 days', () => {
    const data = emptyData();
    data.transactions = [tx({ type: 'income', amount: 70000, walletId: 'cash', date: '2026-12-10', categoryId: 'allowance' })];
    const e = estimateIncome(data.transactions, data.categories, '2026-12-11');
    expect(e.early).toBe(true);
    expect(e.avgDaily).toBe(10000);
  });
  it('weights the last 14 days twice and ignores refunds', () => {
    const data = emptyData();
    data.transactions = [
      tx({ type: 'income', amount: 140000, walletId: 'cash', date: '2026-11-20', categoryId: 'allowance' }),
      tx({ type: 'income', amount: 280000, walletId: 'cash', date: '2026-12-05', categoryId: 'allowance' }),
      tx({ type: 'income', amount: 999900, walletId: 'cash', date: '2026-12-06', categoryId: 'refund' })
    ];
    const e = estimateIncome(data.transactions, data.categories, '2026-12-17');
    expect(e.early).toBe(false);
    expect(e.avgDaily).toBe(Math.round((2 * 280000 + 140000) / 42));
  });
  it('counts days until the next allowance', () => {
    const inc = [tx({ type: 'income', amount: 1, walletId: 'cash', date: '2026-12-08' })];
    expect(daysUntilNextIncome(inc, 'weekly', '2026-12-10').days).toBe(5);
    expect(daysUntilNextIncome(inc, 'weekly', '2026-12-14').days).toBe(1);
    // Late: stretched over 3 days instead of freeing everything at once.
    expect(daysUntilNextIncome(inc, 'weekly', '2026-12-20').days).toBe(3);
    expect(daysUntilNextIncome([], 'monthly', '2026-12-20').days).toBe(7);
  });
});

describe('planner', () => {
  const ob = (amount: number, dueDate: string, overdue = false): Obligation => ({
    key: dueDate + amount,
    kind: 'loan',
    title: 'x',
    subtitle: '',
    dueDate,
    amount,
    overdue,
    ready: 0,
    refId: 'x'
  });
  it('finds the smallest daily amount that meets every due date', () => {
    const list = [ob(40000, '2026-12-12'), ob(60000, '2026-12-20')];
    expect(setAsidePerDay(list, 0, '2026-12-10').perDay).toBe(20000);
    expect(setAsidePerDay(list, 30000, '2026-12-10').perDay).toBe(7000);
    expect(setAsidePerDay(list, 100000, '2026-12-10').perDay).toBe(0);
  });
  it('treats overdue items as due in one day', () => {
    expect(setAsidePerDay([ob(5000, '2026-12-01', true)], 0, '2026-12-10').perDay).toBe(5000);
  });
  it('fills obligations from the pot earliest first', () => {
    const out = allocatePot([ob(40000, '2026-12-12'), ob(60000, '2026-12-20')], 50000);
    expect(out.map((o) => o.ready)).toEqual([40000, 10000]);
  });
});

describe('income estimate', () => {
  it('ignores friends paying back utang', () => {
    const txs = [
      tx({ type: 'income', amount: 50000, walletId: 'cash', date: '2026-12-08', categoryId: 'allowance' }),
      tx({ type: 'income', amount: 33333, walletId: 'cash', date: '2026-12-13', categoryId: 'other', utangId: 'u1' })
    ];
    const kept = countedIncome(txs, []);
    expect(kept).toHaveLength(1);
    expect(kept[0].amount).toBe(50000);
  });
});

describe('safe to spend', () => {
  it('does not count loan payments or bills pot spending against the budget', () => {
    const txs = [
      tx({ type: 'expense', amount: 7500, walletId: 'cash', date: '2026-12-10' }),
      tx({ type: 'expense', amount: 43666, walletId: 'pot', date: '2026-12-10', loanPaymentId: 'i1' }),
      tx({ type: 'transfer', amount: 50000, fee: 1500, walletId: 'cash', toWalletId: 'gcash', date: '2026-12-10' })
    ];
    expect(countedSpendingOn(txs, '2026-12-10', 'pot')).toBe(9000);
  });
  it('works it out end to end and keeps rollover automatic', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 210000;
    data.transactions = [
      tx({ type: 'income', amount: 150000, walletId: 'cash', date: '2026-12-08', categoryId: 'allowance' }),
      tx({ type: 'expense', amount: 9300, walletId: 'cash', date: '2026-12-10' })
    ];
    data.wallets[0].openingBalance = 60000;
    const d = derive(data, '2026-12-10');
    expect(d.safe.days).toBe(5);
    expect(d.safe.spentToday).toBe(9300);
    expect(d.safe.base).toBe(210000);
    expect(d.safe.safeToday).toBe(42000);
    expect(d.safe.remainingToday).toBe(42000 - 9300);
  });
  it('sets aside only what is due and reserves fare for each school day', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 293000;
    data.incomeProfile.usualInterval = 'weekly';
    const loanId = id();
    data.loans = [
      {
        id: loanId,
        provider: 'SPayLater',
        principal: 43666,
        interest: 0,
        lateFee: { kind: 'fixed', value: 0 },
        plan: 'full',
        installments: [{ id: 'i1', loanId, index: 1, dueDate: '2026-12-15', amount: 43666 }],
        purchaseDate: '2026-12-01',
        status: 'active'
      } as Loan
    ];
    const fare: Recurring = {
      id: 'fare',
      name: 'Fare',
      kind: 'transport',
      amount: 2600,
      walletId: 'cash',
      categoryId: 'transport',
      frequency: 'weekdays',
      startDate: '2026-12-01',
      autoLog: false,
      active: true
    } as Recurring;
    data.recurring = [fare];
    // Sunday 13 Dec 2026, no income yet: 7 days until the weekly allowance.
    const d = derive(data, '2026-12-13');
    expect(d.safe.days).toBe(7);
    expect(d.safe.setAsideTotal).toBe(43666);
    expect(d.safe.essentialsAhead).toBe(5 * 2600);
    expect(d.safe.safeToday).toBe(Math.floor((293000 - 43666 - 13000) / 7 / 100) * 100);
    // Logging Monday's fare does not lower Monday's amount.
    const mon = derive(data, '2026-12-14').safe.safeToday;
    data.transactions = [tx({ type: 'expense', amount: 2600, walletId: 'cash', date: '2026-12-14', recurringId: 'fare' })];
    expect(derive(data, '2026-12-14').safe.safeToday).toBe(mon);
  });
});

describe('streaks', () => {
  it('counts logging days back from today or yesterday', () => {
    const txs = ['2026-12-08', '2026-12-09'].map((date) => tx({ type: 'expense', amount: 1, walletId: 'cash', date }));
    expect(loggingStreak(txs, [{ date: '2026-12-10' }], '2026-12-10')).toBe(3);
    expect(loggingStreak(txs, [], '2026-12-10')).toBe(2);
    expect(loggingStreak(txs, [], '2026-12-12')).toBe(0);
  });
});

describe('utang and splits', () => {
  it('tracks partial payments and split remainders', () => {
    expect(utangRemaining({ id: 'u', direction: 'owes_me', person: 'Carla', amount: 20000, date: '2026-12-01', payments: [{ amount: 5000, date: '2026-12-05' }], status: 'open' })).toBe(15000);
    expect(equalShares(60000, 4)).toEqual([15000, 15000, 15000, 15000]);
    expect(equalShares(10000, 3)).toEqual([3333, 3333, 3334]);
    expect(splitRemainder(60000, [15000, 15000])).toBe(30000);
  });
});

describe('exports', () => {
  it('quotes CSV cells that need it', () => {
    expect(csvCell('milk tea, large')).toBe('"milk tea, large"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });
  it('writes an iCalendar file with two alerts per due date', () => {
    const ics = buildIcs([{ uid: 'a', title: 'SPayLater', date: '2026-12-12', amount: 43666 }], new Date('2026-12-10T00:00:00Z'));
    expect(ics).toContain('DTSTART;VALUE=DATE:20261212');
    expect(ics).toContain('DTEND;VALUE=DATE:20261213');
    expect(ics.match(/BEGIN:VALARM/g)?.length).toBe(2);
    expect(ics).toContain('SUMMARY:SPayLater due ₱436.66');
  });
  it('builds a Claude export with every transaction and no dash punctuation', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 100000;
    data.transactions = [
      tx({ type: 'income', amount: 150000, walletId: 'cash', date: '2026-12-08', categoryId: 'allowance', source: 'Mama' }),
      tx({ type: 'expense', amount: 7500, walletId: 'cash', date: '2026-12-10', categoryId: 'food', note: 'Tapsilog, extra rice' })
    ];
    const d = derive(data, '2026-12-10');
    const out = buildClaudeExport(
      { data, today: '2026-12-10', totals: d.totals, plan: d.plan, safe: d.safe, income: d.income, goalSaved: d.reserves.byGoal },
      { range: 'all', includeNotes: true, question: 'Can I afford new earphones?' }
    );
    expect(out.count).toBe(2);
    expect(out.text).toContain('date,type,amount_php,category,wallet');
    expect(out.text).toContain('2026-12-10,expense,75.00,Food,cash,,,,"Tapsilog, extra rice",');
    expect(out.text).toContain('My question: Can I afford new earphones?');
    expect(out.text).not.toMatch(/[—–→…·]/);
    const noNotes = transactionsCsv(data, data.transactions, false);
    expect(noNotes).not.toContain('Tapsilog');
  });
  it('builds tips from real numbers', () => {
    const data = emptyData();
    data.transactions = Array.from({ length: 6 }, (_, i) =>
      tx({ type: 'expense', amount: 4500, walletId: 'cash', date: addDays('2026-12-07', i % 4), note: 'Milk tea', categoryId: 'food' })
    );
    const d = derive(data, '2026-12-10');
    const tips = allTips(data, '2026-12-10', d.plan, d.income);
    expect(tips.find((t) => t.id === 'small_buys')?.text).toContain('6 buys under ₱60');
    expect(tips.find((t) => t.id === 'repeat')?.text).toContain('Milk tea, 6 times this week: ₱270');
  });
});
