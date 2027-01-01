import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { transactionsCsv } from '../domain/csv';
import { derive } from '../domain/derive';
import { biggestExpenses, spendingByCategory, totalsFor } from '../domain/stats';
import { allTips } from '../domain/tips';
import type { Split } from '../domain/types';
import { addDays, todayLocal } from '../lib/dates';
import { applyBackup, exportBackup, parseBackup } from './backup';
import { db, loadAll } from './db';
import { createSplit, deleteSplit, deleteUtang, payUtang, saveUtang } from './repos/plans';
import { saveWallet } from './repos/setup';
import { deleteTransaction, updateTransaction } from './repos/transactions';
import { ensureSeed } from './seed';

const today = todayLocal();
const all = { from: '2000-01-01', to: '2100-01-01' };
let cash = '';
let food = '';

/** A 900 peso dinner I paid for: 300 each for me, Ana and Ben. */
const dinner = (over: Partial<Split> = {}): Split => ({
  id: 's',
  title: 'Samgyup Friday',
  total: 90000,
  paidByMe: true,
  paidFromWalletId: cash,
  method: 'equal',
  date: today,
  people: [
    { name: 'Me', share: 30000, isMe: true },
    { name: 'Ana', share: 30000, isMe: false },
    { name: 'Ben', share: 30000, isMe: false }
  ],
  ...over
});
const state = async () => {
  const data = await loadAll();
  const t = totalsFor(data.transactions, all);
  const d = derive(data, today);
  return { balance: d.totals.balances.get(cash), income: t.income, spending: t.spending, owed: d.utang.owedToMe };
};
/** Every peso is somewhere: start + in - out - what friends still owe = what is left. */
const reconciles = async () => {
  const s = await state();
  expect(200000 + s.income - s.spending - s.owed).toBe(s.balance);
};
const friend = async (name: string) => (await db.utang.toArray()).find((u) => u.person === name)!;
const bill = async () => (await db.transactions.toArray()).find((t) => t.type === 'expense')!;

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeed();
  const data = await loadAll();
  const w = data.wallets.find((x) => x.name === 'Cash')!;
  cash = w.id;
  food = data.categories.find((x) => x.name === 'Food')!.id;
  await saveWallet({ ...w, openingBalance: 200000, openingDate: addDays(today, -30) });
});

describe('counting only my share of a split', () => {
  it('takes the full bill from the wallet but counts my share as spending', async () => {
    await createSplit(dinner(), '', food, true);
    expect(await state()).toEqual({ balance: 110000, income: 0, spending: 30000, owed: 60000 });
    await reconciles();
  });

  it('does not count a repayment as money in', async () => {
    await createSplit(dinner(), '', food, true);
    await payUtang((await friend('Ana')).id, 10000, today, cash);
    expect(await state()).toEqual({ balance: 120000, income: 0, spending: 30000, owed: 50000 });
    await payUtang((await friend('Ana')).id, 20000, today, cash);
    await payUtang((await friend('Ben')).id, 30000, today, cash);
    expect(await state()).toEqual({ balance: 170000, income: 0, spending: 30000, owed: 0 });
    await reconciles();
  });

  it('uses my share everywhere spending is added up', async () => {
    await createSplit(dinner(), '', food, true);
    const data = await loadAll();
    expect(spendingByCategory(data.transactions, all, data.categories)[0].amount).toBe(30000);
    expect(derive(data, today).safe.spentToday).toBe(30000);
    const tips = allTips(data, today, derive(data, today).plan, derive(data, today).income);
    expect(tips.map((t) => t.text).join()).not.toContain('900');
    expect(transactionsCsv(data, data.transactions)).toContain('my_share_php');
    expect(transactionsCsv(data, data.transactions)).toMatch(/expense,900\.00,.*,300\.00$/m);
  });

  it('ranks the biggest expenses by what they cost me', async () => {
    await createSplit(dinner(), '', food, true);
    const data = await loadAll();
    const shoes = { ...data.transactions[0], id: 'shoes', amount: 50000, notMine: undefined };
    expect(biggestExpenses([...data.transactions, shoes], all)[0].id).toBe('shoes');
  });

  it('keeps the old way when it is turned off', async () => {
    await createSplit(dinner(), '', food, false);
    await payUtang((await friend('Ana')).id, 30000, today, cash);
    expect(await state()).toEqual({ balance: 140000, income: 30000, spending: 90000, owed: 30000 });
  });

  it('handles treating friends with no share of my own', async () => {
    await createSplit(dinner({ people: [{ name: 'Me', share: 0, isMe: true }, { name: 'Ana', share: 90000, isMe: false }] }), '', food, true);
    expect(await state()).toEqual({ balance: 110000, income: 0, spending: 0, owed: 90000 });
    await reconciles();
  });
});

describe('editing a split later', () => {
  it('editing the bill keeps what friends owe and changes my part', async () => {
    await createSplit(dinner(), '', food, true);
    const t = await bill();
    const undo = await updateTransaction(t.id, { type: 'expense', amount: 100000, walletId: cash, categoryId: food, date: today });
    expect((await state()).spending).toBe(40000);
    await reconciles();
    await undo();
    expect((await state()).spending).toBe(30000);
  });

  it('editing a repayment still does not count it as money in', async () => {
    await createSplit(dinner(), '', food, true);
    await payUtang((await friend('Ana')).id, 30000, today, cash);
    const r = (await db.transactions.toArray()).find((t) => t.type === 'income')!;
    await updateTransaction(r.id, { type: 'income', amount: 20000, walletId: cash, date: today });
    expect(await state()).toMatchObject({ income: 0, owed: 40000 });
    await reconciles();
    // Ana rounds up: the extra is real money in.
    await updateTransaction(r.id, { type: 'income', amount: 35000, walletId: cash, date: today });
    expect(await state()).toMatchObject({ income: 5000, owed: 30000 });
    await reconciles();
  });

  it('letting a friend off makes the unpaid part my spending', async () => {
    await createSplit(dinner(), '', food, true);
    await payUtang((await friend('Ana')).id, 10000, today, cash);
    const undo = await deleteUtang((await friend('Ana')).id);
    expect(await state()).toMatchObject({ spending: 50000, owed: 30000 });
    await reconciles();
    await undo();
    expect(await state()).toMatchObject({ spending: 30000, owed: 50000 });
    await reconciles();
  });

  it('changing what a friend owes moves the difference to me', async () => {
    await createSplit(dinner(), '', food, true);
    const ana = await friend('Ana');
    const undo = await saveUtang({ ...ana, amount: 20000 });
    expect(await state()).toMatchObject({ spending: 40000, owed: 50000 });
    await reconciles();
    await undo();
    expect((await state()).spending).toBe(30000);
  });

  it('deleting the split or the bill leaves past repayments as money in, with undo', async () => {
    await createSplit(dinner(), '', food, true);
    await payUtang((await friend('Ana')).id, 30000, today, cash);
    const before = await state();
    const undoSplit = await deleteSplit('s');
    expect(await state()).toEqual({ balance: 230000, income: 30000, spending: 0, owed: 0 });
    await undoSplit();
    expect(await state()).toEqual(before);
    const undoBill = await deleteTransaction((await bill()).id);
    expect(await state()).toMatchObject({ balance: 230000, income: 30000, spending: 0 });
    await undoBill();
    expect(await state()).toEqual(before);
  });

  it('undoing the split or a repayment puts everything back', async () => {
    const undoSplit = await createSplit(dinner(), '', food, true);
    const undoPay = await payUtang((await friend('Ana')).id, 30000, today, cash);
    await undoPay();
    expect(await state()).toMatchObject({ balance: 110000, owed: 60000 });
    await undoSplit();
    expect(await state()).toEqual({ balance: 200000, income: 0, spending: 0, owed: 0 });
  });

  it('survives a backup and restore', async () => {
    await createSplit(dinner(), '', food, true);
    await payUtang((await friend('Ana')).id, 30000, today, cash);
    const before = await state();
    const parsed = parseBackup(await exportBackup());
    if (!parsed.ok) throw new Error(parsed.error);
    await applyBackup(parsed.preview.backup, 'replace');
    expect(await state()).toEqual(before);
  });
});
