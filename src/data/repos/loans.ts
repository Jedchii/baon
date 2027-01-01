import type { Centavos, ID, LocalDate, Loan } from '../../domain/types';
import { nowIso } from '../../lib/dates';
import { db } from '../db';
import { makeTx, type Undo } from './transactions';

export async function saveLoan(loan: Loan): Promise<Undo> {
  const prev = await db.loans.get(loan.id);
  const allPaid = loan.installments.length > 0 && loan.installments.every((i) => i.paidAt);
  const next: Loan = { ...loan, status: loan.status === 'cancelled' ? 'cancelled' : allPaid ? 'paid' : 'active', createdAt: loan.createdAt ?? nowIso() };
  await db.loans.put(next);
  return async () => {
    if (prev) await db.loans.put(prev);
    else await db.loans.delete(loan.id);
  };
}

/** Delete a loan. Payments already logged stay in history, unlinked. */
export async function deleteLoan(id: ID): Promise<Undo> {
  const loan = await db.loans.get(id);
  if (!loan) return async () => {};
  const instIds = new Set(loan.installments.map((i) => i.id));
  const linked = (await db.transactions.toArray()).filter((t) => t.loanPaymentId && instIds.has(t.loanPaymentId));
  await db.transaction('rw', db.loans, db.transactions, async () => {
    await db.loans.delete(id);
    for (const t of linked) await db.transactions.put({ ...t, loanPaymentId: undefined, note: t.note ?? `${loan.provider} payment` });
  });
  return async () => {
    await db.transaction('rw', db.loans, db.transactions, async () => {
      await db.loans.put(loan);
      for (const t of linked) await db.transactions.put(t);
    });
  };
}

export interface PayInput {
  walletId: ID;
  date: LocalDate;
  lateFee: Centavos;
  categoryId?: ID;
}

/** Mark an installment paid: logs the expense and links both ways. */
export async function payInstallment(loanId: ID, instId: ID, input: PayInput): Promise<{ undo: Undo; loanDone: boolean }> {
  // Read and write in one step, so a double tap can't pay the same installment twice.
  return db.transaction('rw', db.loans, db.transactions, async () => {
    const loan = await db.loans.get(loanId);
    if (!loan) throw new Error('That loan is gone');
    const inst = loan.installments.find((i) => i.id === instId);
    if (!inst) throw new Error('That payment is gone');
    if (inst.paidAt) throw new Error('That payment is already marked paid');
    const prev = structuredClone(loan);
    const tx = makeTx({
      type: 'expense',
      amount: inst.amount + Math.max(0, input.lateFee),
      walletId: input.walletId,
      categoryId: input.categoryId,
      date: input.date,
      note: `${loan.provider}${loan.label ? `, ${loan.label}` : ''} payment ${inst.index} of ${loan.installments.length}`,
      loanPaymentId: inst.id
    });
    loan.installments = loan.installments.map((i) =>
      i.id === instId ? { ...i, paidAt: input.date, paidTransactionId: tx.id, lateFeeApplied: input.lateFee > 0 ? input.lateFee : undefined } : i
    );
    const loanDone = loan.installments.every((i) => i.paidAt);
    if (loanDone) loan.status = 'paid';
    await db.transactions.add(tx);
    await db.loans.put(loan);
    return {
      loanDone,
      undo: async () => {
        await db.transaction('rw', db.loans, db.transactions, async () => {
          await db.transactions.delete(tx.id);
          await db.loans.put(prev);
        });
      }
    };
  });
}
