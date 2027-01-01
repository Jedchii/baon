import type { Centavos, ID, LocalDate, Loan, Transaction, TxType, Utang } from '../../domain/types';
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
  utangId?: ID;
  goalId?: ID;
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

async function deleteTransactionRaw(id: ID) {
  await db.transactions.delete(id);
}

export async function updateTransaction(id: ID, input: TxInput): Promise<Undo> {
  const prev = await db.transactions.get(id);
  if (!prev) throw new Error('That entry is gone');
  const next: Transaction = {
    ...clean({ ...input, loanPaymentId: prev.loanPaymentId, recurringId: prev.recurringId, utangId: prev.utangId, goalId: prev.goalId }),
    id,
    createdAt: prev.createdAt,
    updatedAt: nowIso()
  };
  await db.transaction('rw', db.transactions, db.loans, db.utang, async () => {
    await db.transactions.put(next);
    // Keep linked records in step with the edit.
    if (prev.loanPaymentId) {
      const loan = await findLoanByInstallment(prev.loanPaymentId);
      if (loan) {
        loan.installments = loan.installments.map((i) => (i.id === prev.loanPaymentId ? { ...i, paidAt: next.date } : i));
        await db.loans.put(loan);
      }
    }
    if (prev.utangId) {
      const u = await db.utang.get(prev.utangId);
      if (u) {
        u.payments = u.payments.map((p) => (p.transactionId === id ? { ...p, amount: next.amount, date: next.date } : p));
        await db.utang.put(settleState(u));
      }
    }
  });
  return async () => {
    await updateTransaction(id, prev);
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

/** Delete an entry. Linked loan payments and utang payments are rolled back too. */
export async function deleteTransaction(id: ID): Promise<Undo> {
  const tx = await db.transactions.get(id);
  if (!tx) return async () => {};
  let prevLoan: Loan | undefined;
  let prevUtang: Utang | undefined;
  await db.transaction('rw', db.transactions, db.loans, db.utang, async () => {
    await db.transactions.delete(id);
    if (tx.loanPaymentId) {
      const loan = await findLoanByInstallment(tx.loanPaymentId);
      if (loan) {
        prevLoan = structuredClone(loan);
        loan.installments = loan.installments.map((i) =>
          i.id === tx.loanPaymentId ? { ...i, paidAt: undefined, paidTransactionId: undefined, lateFeeApplied: undefined } : i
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
    await db.transaction('rw', db.transactions, db.loans, db.utang, async () => {
      await db.transactions.put(tx);
      if (prevLoan) await db.loans.put(prevLoan);
      if (prevUtang) await db.utang.put(prevUtang);
    });
  };
}
