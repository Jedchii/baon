import { isDailyKind, occurrenceOf } from '../../domain/recurring';
import type { Centavos, Goal, ID, LocalDate, Loan, Transaction, TxType, Utang } from '../../domain/types';
import { nowIso } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { db } from '../db';

export type Undo = () => Promise<void>;

export interface TxInput {
  type: TxType;
  amount: Centavos;
  walletId: ID;
  toWalletId?: ID;
  fee?: Centavos;
  categoryId?: ID;
  source?: string;
  note?: string;
  date: LocalDate;
  loanPaymentId?: ID;
  recurringId?: ID;
  recurringDate?: LocalDate;
  utangId?: ID;
  goalId?: ID;
  notMine?: Centavos;
}

function clean(input: TxInput): TxInput {
  const out: TxInput = { ...input, note: input.note?.trim() || undefined, source: input.source?.trim() || undefined };
  if (out.type !== 'transfer') {
    delete out.toWalletId;
    delete out.fee;
  } else {
    delete out.categoryId;
    delete out.source;
    if (!out.fee) delete out.fee;
  }
  if (out.type !== 'income') delete out.source;
  if (!(out.amount > 0) || !Number.isInteger(out.amount)) throw new Error("Amount can't be zero");
  if (out.type === 'transfer' && (!out.toWalletId || out.toWalletId === out.walletId)) throw new Error('Pick two different wallets');
  return out;
}

export function makeTx(input: TxInput): Transaction {
  const now = nowIso();
  return { ...clean(input), id: newId(), createdAt: now, updatedAt: now };
}

export async function addTransaction(input: TxInput): Promise<{ tx: Transaction; undo: Undo }> {
  const tx = makeTx(input);
  await db.transactions.add(tx);
  return { tx, undo: () => deleteTransactionRaw(tx.id) };
}

/** The bill behind a split, when only my share of it counts as spending. */
export async function sharedBill(splitId?: ID): Promise<Transaction | undefined> {
  const split = splitId ? await db.splits.get(splitId) : undefined;
  const bill = split?.transactionId ? await db.transactions.get(split.transactionId) : undefined;
  return bill?.notMine !== undefined ? bill : undefined;
}

/** With the bill gone, what friends already paid back is plain money in. Returns the entries as they were. */
export async function releaseRepayments(splitId: ID): Promise<Transaction[]> {
  const owed = new Set((await db.utang.where('splitId').equals(splitId).toArray()).map((u) => u.id));
  const before = await db.transactions.filter((t) => t.type === 'income' && !!t.utangId && owed.has(t.utangId) && t.notMine !== undefined).toArray();
  await db.transactions.bulkPut(before.map((t) => ({ ...t, notMine: undefined })));
  return before;
}

async function deleteTransactionRaw(id: ID) {
  await db.transactions.delete(id);
}

export async function updateTransaction(id: ID, input: TxInput): Promise<Undo> {
  const prev = await db.transactions.get(id);
  if (!prev) throw new Error('That entry is gone');
  const next: Transaction = {
    ...clean({
      ...input,
      loanPaymentId: prev.loanPaymentId,
      recurringId: prev.recurringId,
      // Remember which due date this covers, so moving the entry never logs it twice.
      recurringDate: prev.recurringId ? occurrenceOf(prev) : undefined,
      utangId: prev.utangId,
      goalId: prev.goalId,
      // Friends still owe the same, so a changed bill changes my share.
      notMine: prev.notMine !== undefined && prev.type === input.type ? Math.min(prev.notMine, input.amount) : undefined
    }),
    id,
    createdAt: prev.createdAt,
    updatedAt: nowIso()
  };
  let prevLoan: Loan | undefined;
  let prevUtang: Utang | undefined;
  await db.transaction('rw', db.transactions, db.loans, db.utang, async () => {
    await db.transactions.put(next);
    // Keep linked records in step with the edit.
    if (prev.loanPaymentId) {
      const loan = await findLoanByInstallment(prev.loanPaymentId);
      if (loan) {
        prevLoan = structuredClone(loan);
        loan.installments = loan.installments.map((i) => {
          if (i.id !== prev.loanPaymentId) return i;
          if (next.amount === prev.amount) return { ...i, paidAt: next.date };
          const extra = next.amount - i.amount;
          return { ...i, paidAt: next.date, lateFeeApplied: extra > 0 ? extra : undefined, paidAmount: extra < 0 ? next.amount : undefined };
        });
        await db.loans.put(loan);
      }
    }
    if (prev.utangId) {
      const u = await db.utang.get(prev.utangId);
      if (u) {
        prevUtang = structuredClone(u);
        if (next.notMine !== undefined) {
          // Only what was owed is a repayment. Anything extra is money in.
          const others = u.payments.reduce((s, p) => (p.transactionId === id ? s : s + p.amount), 0);
          next.notMine = Math.min(next.amount, Math.max(0, u.amount - others));
          await db.transactions.put(next);
        }
        u.payments = u.payments.map((p) => (p.transactionId === id ? { ...p, amount: next.amount, date: next.date } : p));
        await db.utang.put(settleState(u));
      }
    }
  });
  return async () => {
    await db.transaction('rw', db.transactions, db.loans, db.utang, async () => {
      await db.transactions.put(prev);
      if (prevLoan) await db.loans.put(prevLoan);
      if (prevUtang) await db.utang.put(prevUtang);
    });
  };
}

export async function findLoanByInstallment(instId: ID): Promise<Loan | undefined> {
  const loans = await db.loans.toArray();
  return loans.find((l) => l.installments.some((i) => i.id === instId));
}

export function settleState(u: Utang): Utang {
  const paid = u.payments.reduce((s, p) => s + p.amount, 0);
  return { ...u, status: paid >= u.amount ? 'settled' : 'open' };
}

/** Delete an entry. Linked loan payments, utang payments and goal purchases are rolled back too. */
export async function deleteTransaction(id: ID): Promise<Undo> {
  const tx = await db.transactions.get(id);
  if (!tx) return async () => {};
  let prevLoan: Loan | undefined;
  let prevUtang: Utang | undefined;
  let prevGoal: Goal | undefined;
  let skipId: string | undefined;
  let repaid: Transaction[] = [];
  const tables = [db.transactions, db.loans, db.utang, db.splits, db.goals, db.goalMoves, db.recurring, db.recurringSkips];
  await db.transaction('rw', tables, async () => {
    await db.transactions.delete(id);
    if (tx.type === 'expense' && tx.notMine !== undefined) {
      const split = (await db.splits.toArray()).find((s) => s.transactionId === id);
      if (split) repaid = await releaseRepayments(split.id);
    }
    if (tx.recurringId) {
      // Without a skip, an item that logs itself would come straight back.
      const r = await db.recurring.get(tx.recurringId);
      const date = occurrenceOf(tx);
      const key = `${tx.recurringId}:${date}`;
      if (r?.autoLog && !isDailyKind(r) && !(await db.recurringSkips.get(key))) {
        skipId = key;
        await db.recurringSkips.put({ id: key, recurringId: r.id, date });
      }
    }
    if (tx.goalId) {
      const g = await db.goals.get(tx.goalId);
      if (g?.boughtOn) {
        prevGoal = g;
        const saved = (await db.goalMoves.where('goalId').equals(g.id).toArray()).reduce((s, m) => s + m.amount, 0);
        await db.goals.put({ ...g, status: saved >= g.target ? 'reached' : 'active', boughtOn: undefined });
      }
    }
    if (tx.loanPaymentId) {
      const loan = await findLoanByInstallment(tx.loanPaymentId);
      if (loan) {
        prevLoan = structuredClone(loan);
        loan.installments = loan.installments.map((i) =>
          i.id === tx.loanPaymentId ? { ...i, paidAt: undefined, paidTransactionId: undefined, lateFeeApplied: undefined, paidAmount: undefined } : i
        );
        if (loan.status === 'paid') loan.status = 'active';
        await db.loans.put(loan);
      }
    }
    if (tx.utangId) {
      const u = await db.utang.get(tx.utangId);
      if (u) {
        prevUtang = structuredClone(u);
        u.payments = u.payments.filter((p) => p.transactionId !== id);
        await db.utang.put(settleState(u));
      }
    }
  });
  return async () => {
    await db.transaction('rw', tables, async () => {
      await db.transactions.put(tx);
      await db.transactions.bulkPut(repaid);
      if (skipId) await db.recurringSkips.delete(skipId);
      if (prevGoal) await db.goals.put(prevGoal);
      if (prevLoan) await db.loans.put(prevLoan);
      if (prevUtang) await db.utang.put(prevUtang);
    });
  };
}
