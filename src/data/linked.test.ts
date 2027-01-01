import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeTotals } from '../domain/balances';
import { derive } from '../domain/derive';
import { buildSchedule, loanPaid } from '../domain/loans';
import type { Loan, Recurring } from '../domain/types';
import { addDays, todayLocal } from '../lib/dates';
import { newId } from '../lib/ids';
import { applyBackup, exportBackup, parseBackup } from './backup';
import { db, loadAll } from './db';
import { payInstallment, saveLoan } from './repos/loans';
import { createSplit, deleteSplit, logOccurrence, markGoalBought, moveGoalMoney, payUtang, runAutoLog, saveGoal, saveRecurring } from './repos/plans';
import { removeWallet, saveWallet } from './repos/setup';
import { addTransaction, deleteTransaction, updateTransaction } from './repos/transactions';
import { ensureSeed } from './seed';

const today = todayLocal();

async function fresh() {
  await db.delete();
  await db.open();
  await ensureSeed();
  const data = await loadAll();
  const w = (name: string) => data.wallets.find((x) => x.name === name)!.id;
  const c = (name: string) => data.categories.find((x) => x.name === name && x.type === 'expense')!.id;
  return { cash: w('Cash'), gcash: w('GCash'), pot: w('For bills'), food: c('Food'), bills: c('Bills') };
}

const item = (over: Partial<Recurring>): Recurring => ({
  id: 'spotify',
  name: 'Spotify',
  kind: 'subscription',
  amount: 8500,
  walletId: '',
  categoryId: '',
  frequency: 'monthly',
  startDate: addDays(today, -1),
  autoLog: true,
  active: true,
  createdOn: addDays(today, -30),
  ...over
});

/** What the app does on open: work out what is due, then log it. */
const autoLog = async () => runAutoLog(derive(await loadAll(), today).autoDue);
const count = async (id = 'spotify') => (await db.transactions.toArray()).filter((t) => t.recurringId === id).length;

describe('recurring entries', () => {
  beforeEach(async () => {
    await db.delete();
  });

  it('keeps an auto-logged entry deleted', async () => {
    const { gcash, bills } = await fresh();
    await db.recurring.add(item({ walletId: gcash, categoryId: bills }));
    await autoLog();
    expect(await count()).toBe(1);
    const undo = await deleteTransaction((await db.transactions.toArray())[0].id);
    await autoLog();
    expect(await count()).toBe(0);
    await undo();
    await autoLog();
    expect(await count()).toBe(1);
  });

  it('does not log it twice when the date is changed', async () => {
    const { gcash, bills } = await fresh();
    await db.recurring.add(item({ walletId: gcash, categoryId: bills }));
    await autoLog();
    const t = (await db.transactions.toArray())[0];
    await updateTransaction(t.id, { ...t, date: addDays(t.date, -2) });
    await updateTransaction(t.id, { ...t, date: addDays(t.date, -3) });
    await autoLog();
    expect(await count()).toBe(1);
  });

  it('does not backfill when resumed or moved to another day', async () => {
    const { gcash, bills } = await fresh();
    const paused = item({ walletId: gcash, categoryId: bills, active: false, frequency: 'weekly', startDate: addDays(today, -22) });
    await db.recurring.add(paused);
    await saveRecurring({ ...paused, active: true });
    await autoLog();
    expect(await count()).toBe(0);
    await saveRecurring({ ...paused, active: true, startDate: addDays(today, -23) });
    await autoLog();
    expect(await count()).toBe(0);
  });

  it('logs one occurrence once, even on a double tap', async () => {
    const { gcash, bills } = await fresh();
    const r = item({ walletId: gcash, categoryId: bills, autoLog: false });
    await db.recurring.add(r);
    await Promise.all([logOccurrence(r, addDays(today, -1)), logOccurrence(r, addDays(today, -1))]);
    expect(await count()).toBe(1);
  });

  it('asks instead of logging to an archived wallet, and uses a live one', async () => {
    const { cash, gcash, bills } = await fresh();
    const r = item({ walletId: gcash, categoryId: bills });
    await db.recurring.add(r);
    await db.wallets.update(gcash, { archived: true });
    const d = derive(await loadAll(), today);
    expect(d.autoDue).toHaveLength(0);
    expect(d.pendingRecurring).toHaveLength(1);
    await logOccurrence(r, d.pendingRecurring[0].date);
    expect((await db.transactions.toArray())[0].walletId).toBe(cash);
  });
});

describe('linked entries', () => {
  beforeEach(async () => {
    await db.delete();
  });

  const loanOf = (): Loan => {
    const id = newId();
    return {
      id,
      provider: 'SPayLater',
      principal: 100000,
      interest: 0,
      lateFee: { kind: 'fixed', value: 5000 },
      plan: 'installments',
      installments: buildSchedule(id, { total: 100000, count: 2, firstDue: '2026-12-12', frequency: 'monthly' }, newId),
      purchaseDate: '2026-11-12',
      status: 'active'
    };
  };

  it('never pays the same installment twice', async () => {
    const { cash } = await fresh();
    const loan = loanOf();
    await saveLoan(loan);
    const pay = () => payInstallment(loan.id, loan.installments[0].id, { walletId: cash, date: '2026-12-11', lateFee: 0 });
    const r = await Promise.allSettled([pay(), pay()]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await db.transactions.count()).toBe(1);
  });

  it('keeps the loan in step when a payment amount is edited, and undoes it exactly', async () => {
    const { cash } = await fresh();
    const loan = loanOf();
    await saveLoan(loan);
    await payInstallment(loan.id, loan.installments[0].id, { walletId: cash, date: '2026-12-11', lateFee: 0 });
    const paid = async () => loanPaid((await db.loans.get(loan.id))!);
    const before = (await db.loans.get(loan.id))!;
    const t = (await db.transactions.toArray())[0];
    await updateTransaction(t.id, { ...t, amount: 53000 });
    expect(await paid()).toBe(53000);
    const undo = await updateTransaction(t.id, { ...t, amount: 48000 });
    expect(await paid()).toBe(48000);
    await undo();
    expect(await paid()).toBe(53000);
    await deleteTransaction(t.id);
    const after = (await db.loans.get(loan.id))!;
    expect(after.installments[0].amount).toBe(before.installments[0].amount);
    expect(await paid()).toBe(0);
  });

  it('reopens a goal when its purchase entry is deleted', async () => {
    const { cash } = await fresh();
    await saveGoal({ id: 'g', name: 'Earphones', target: 50000, color: 'lavender', icon: 'headphones', status: 'active' });
    await moveGoalMoney('g', cash, 50000, '2026-12-10');
    await markGoalBought('g', cash, 50000, '2026-12-11');
    const undo = await deleteTransaction((await db.transactions.toArray())[0].id);
    expect((await db.goals.get('g'))?.status).toBe('reached');
    expect((await db.goals.get('g'))?.boughtOn).toBeUndefined();
    await undo();
    expect((await db.goals.get('g'))?.status).toBe('archived');
  });

  it('deletes a split with its expense and utang, but keeps money already paid back', async () => {
    const { cash, food } = await fresh();
    await createSplit(
      {
        id: 's',
        title: 'Samgyup',
        total: 90000,
        paidByMe: true,
        paidFromWalletId: cash,
        method: 'equal',
        date: '2026-12-11',
        people: [
          { name: 'Me', share: 30000, isMe: true },
          { name: 'Mika', share: 30000, isMe: false },
          { name: 'Jo', share: 30000, isMe: false }
        ]
      },
      'Me',
      food
    );
    const mika = (await db.utang.toArray()).find((u) => u.person === 'Mika')!;
    await payUtang(mika.id, 30000, '2026-12-12', cash);
    const undo = await deleteSplit('s');
    expect(await db.splits.count()).toBe(0);
    expect(await db.utang.count()).toBe(0);
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['income']);
    await undo();
    expect(await db.splits.count()).toBe(1);
    expect(await db.utang.count()).toBe(2);
    const data = await loadAll();
    expect(computeTotals(data.wallets, data.transactions, data.goals, data.goalMoves).balances.get(cash)).toBe(-60000);
  });

  it('archives a wallet that still holds goal money or a recurring cost', async () => {
    const { bills } = await fresh();
    await saveWallet({ id: 'shopee', name: 'ShopeePay', kind: 'emoney', color: 'pink', icon: 'smartphone', openingBalance: 0, openingDate: today, archived: false, sortOrder: 4 });
    await db.recurring.add(item({ walletId: 'shopee', categoryId: bills }));
    expect((await removeWallet('shopee')).archived).toBe(true);
  });
});

describe('merging a backup from another phone', () => {
  it('reuses categories with the same name', async () => {
    const a = await fresh();
    await addTransaction({ type: 'expense', amount: 7500, walletId: a.cash, categoryId: a.food, date: '2026-12-10' });
    await db.recurring.add(item({ walletId: a.cash, categoryId: a.bills }));
    const json = await exportBackup();
    const b = await fresh();
    const parsed = parseBackup(json);
    if (!parsed.ok) throw new Error(parsed.error);
    await applyBackup(parsed.preview.backup, 'merge');
    const data = await loadAll();
    expect(data.categories.filter((c) => c.name === 'Food')).toHaveLength(1);
    expect(data.transactions[0].categoryId).toBe(b.food);
    expect(data.recurring[0].categoryId).toBe(b.bills);
  });

  it('keeps every linked field through a backup', async () => {
    const { gcash, bills } = await fresh();
    await db.recurring.add(item({ walletId: gcash, categoryId: bills }));
    await autoLog();
    const t = (await db.transactions.toArray())[0];
    await updateTransaction(t.id, { ...t, date: addDays(t.date, -2) });
    const before = await loadAll();
    const parsed = parseBackup(await exportBackup());
    if (!parsed.ok) throw new Error(parsed.error);
    await applyBackup(parsed.preview.backup, 'replace');
    expect((await loadAll()).transactions).toEqual(before.transactions);
    await autoLog();
    expect(await count()).toBe(1);
  });
});
