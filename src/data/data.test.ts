import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeTotals } from '../domain/balances';
import { buildSchedule } from '../domain/loans';
import type { Loan } from '../domain/types';
import { newId } from '../lib/ids';
import { applyBackup, exportBackup, parseBackup } from './backup';
import { db, loadAll } from './db';
import { payInstallment, saveLoan } from './repos/loans';
import { createSplit, moveGoalMoney, payUtang, saveGoal } from './repos/plans';
import { addTransaction, deleteTransaction, updateTransaction } from './repos/transactions';
import { ensureSeed } from './seed';

async function fresh() {
  await db.delete();
  await db.open();
  await ensureSeed();
  const data = await loadAll();
  const w = (name: string) => data.wallets.find((x) => x.name === name)!.id;
  const c = (name: string) => data.categories.find((x) => x.name === name && x.type === 'expense')!.id;
  return { data, cash: w('Cash'), gcash: w('GCash'), pot: w('For bills'), food: c('Food'), bills: c('Bills') };
}

describe('data layer', () => {
  beforeEach(async () => {
    await db.delete();
  });

  it('seeds once with the four default wallets', async () => {
    const { data } = await fresh();
    await ensureSeed();
    expect((await loadAll()).wallets.length).toBe(4);
    expect(data.wallets.filter((w) => w.kind === 'bills_pot').length).toBe(1);
    expect(data.categories.filter((c) => c.type === 'expense').length).toBe(10);
  });

  it('adds, edits and undoes entries', async () => {
    const { cash, food } = await fresh();
    const { tx, undo } = await addTransaction({ type: 'expense', amount: 7500, walletId: cash, categoryId: food, date: '2026-12-10', note: ' Tapsilog ' });
    expect((await db.transactions.get(tx.id))?.note).toBe('Tapsilog');
    const undoEdit = await updateTransaction(tx.id, { type: 'expense', amount: 8000, walletId: cash, categoryId: food, date: '2026-12-10' });
    expect((await db.transactions.get(tx.id))?.amount).toBe(8000);
    await undoEdit();
    expect((await db.transactions.get(tx.id))?.amount).toBe(7500);
    await undo();
    expect(await db.transactions.count()).toBe(0);
  });

  it('rejects zero amounts and same-wallet transfers', async () => {
    const { cash } = await fresh();
    await expect(addTransaction({ type: 'expense', amount: 0, walletId: cash, date: '2026-12-10' })).rejects.toThrow();
    await expect(addTransaction({ type: 'transfer', amount: 100, walletId: cash, toWalletId: cash, date: '2026-12-10' })).rejects.toThrow();
  });

  it('pays a loan installment, and deleting the payment unmarks it', async () => {
    const { pot, bills } = await fresh();
    const loanId = newId();
    const loan: Loan = {
      id: loanId,
      provider: 'SPayLater',
      principal: 100000,
      interest: 0,
      lateFee: { kind: 'fixed', value: 5000 },
      plan: 'installments',
      installments: buildSchedule(loanId, { total: 100000, count: 2, firstDue: '2026-12-12', frequency: 'monthly' }, newId),
      purchaseDate: '2026-11-12',
      status: 'active'
    };
    await saveLoan(loan);
    const inst = loan.installments[0];
    const { undo } = await payInstallment(loanId, inst.id, { walletId: pot, date: '2026-12-11', lateFee: 0, categoryId: bills });
    let saved = (await db.loans.get(loanId))!;
    expect(saved.installments[0].paidAt).toBe('2026-12-11');
    const txId = saved.installments[0].paidTransactionId!;
    expect((await db.transactions.get(txId))?.loanPaymentId).toBe(inst.id);
    await deleteTransaction(txId);
    saved = (await db.loans.get(loanId))!;
    expect(saved.installments[0].paidAt).toBeUndefined();
    await undo();
    const r2 = await payInstallment(loanId, inst.id, { walletId: pot, date: '2026-12-11', lateFee: 0 });
    const r3 = await payInstallment(loanId, loan.installments[1].id, { walletId: pot, date: '2027-01-10', lateFee: 0 });
    expect(r2.loanDone).toBe(false);
    expect(r3.loanDone).toBe(true);
    expect((await db.loans.get(loanId))?.status).toBe('paid');
  });

  it('splits a bill I paid and settles a share', async () => {
    const { cash, food } = await fresh();
    const splitId = newId();
    await createSplit(
      {
        id: splitId,
        title: 'Samgyup Friday',
        total: 120000,
        paidByMe: true,
        paidFromWalletId: cash,
        method: 'equal',
        date: '2026-12-11',
        people: [
          { name: 'Me', share: 30000, isMe: true },
          { name: 'Mika', share: 30000, isMe: false },
          { name: 'Carla', share: 30000, isMe: false },
          { name: 'Jo', share: 30000, isMe: false }
        ]
      },
      'Me',
      food
    );
    const owed = await db.utang.toArray();
    expect(owed.length).toBe(3);
    expect(owed.every((u) => u.direction === 'owes_me')).toBe(true);
    const mika = owed.find((u) => u.person === 'Mika')!;
    await payUtang(mika.id, 30000, '2026-12-12', cash);
    expect((await db.utang.get(mika.id))?.status).toBe('settled');
    const data = await loadAll();
    const t = computeTotals(data.wallets, data.transactions, data.goals, data.goalMoves);
    expect(t.balances.get(cash)).toBe(-120000 + 30000);
  });

  it('reserves goal money and marks it reached', async () => {
    const { cash } = await fresh();
    const gid = newId();
    await saveGoal({ id: gid, name: 'Earphones', target: 50000, color: 'lavender', icon: 'headphones', status: 'active' });
    const a = await moveGoalMoney(gid, cash, 30000, '2026-12-10');
    expect(a.reached).toBe(false);
    const b = await moveGoalMoney(gid, cash, 20000, '2026-12-11');
    expect(b.reached).toBe(true);
    expect((await db.goals.get(gid))?.status).toBe('reached');
    await b.undo();
    expect((await db.goals.get(gid))?.status).toBe('active');
  });

  it('round-trips a backup with no data loss', async () => {
    const { cash, gcash, food } = await fresh();
    await addTransaction({ type: 'expense', amount: 7500, walletId: cash, categoryId: food, date: '2026-12-10', note: 'milk tea, "large"' });
    await addTransaction({ type: 'transfer', amount: 50000, fee: 1500, walletId: cash, toWalletId: gcash, date: '2026-12-10' });
    const before = await loadAll();
    const json = await exportBackup();
    await db.delete();
    await db.open();
    await ensureSeed();
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.preview.counts.transactions).toBe(2);
    await applyBackup(parsed.preview.backup, 'replace');
    const after = await loadAll();
    const sort = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));
    expect(sort(after.transactions)).toEqual(sort(before.transactions));
    expect(sort(after.wallets)).toEqual(sort(before.wallets));
    expect(sort(after.categories)).toEqual(sort(before.categories));
    // Merging the same backup again adds nothing.
    await applyBackup(parsed.preview.backup, 'merge');
    expect((await loadAll()).transactions.length).toBe(2);
    expect((await loadAll()).wallets.filter((w) => w.kind === 'bills_pot').length).toBe(1);
  });

  it('refuses files that are not backups', () => {
    expect(parseBackup('hello').ok).toBe(false);
    expect(parseBackup('{"app":"other"}').ok).toBe(false);
  });
});
