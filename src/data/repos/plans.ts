import type { Centavos, Goal, ID, LocalDate, Recurring, Split, Utang } from '../../domain/types';
import { nowIso, todayLocal } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { db } from '../db';
import { makeTx, settleState, type Undo } from './transactions';

/* ---------- Recurring ---------- */

export async function saveRecurring(r: Recurring): Promise<Undo> {
  const prev = await db.recurring.get(r.id);
  await db.recurring.put({ ...r, createdOn: r.createdOn ?? todayLocal() });
  return async () => {
    if (prev) await db.recurring.put(prev);
    else await db.recurring.delete(r.id);
  };
}

export async function deleteRecurring(id: ID): Promise<Undo> {
  const prev = await db.recurring.get(id);
  await db.recurring.delete(id);
  return async () => {
    if (prev) await db.recurring.put(prev);
  };
}

export async function logOccurrence(r: Recurring, date: LocalDate, walletId?: ID): Promise<Undo> {
  const tx = makeTx({ type: 'expense', amount: r.amount, walletId: walletId ?? r.walletId, categoryId: r.categoryId, date, note: r.name, recurringId: r.id });
  await db.transactions.add(tx);
  return async () => {
    await db.transactions.delete(tx.id);
  };
}

export async function skipOccurrence(r: Recurring, date: LocalDate): Promise<Undo> {
  const id = `${r.id}:${date}`;
  await db.recurringSkips.put({ id, recurringId: r.id, date });
  return async () => {
    await db.recurringSkips.delete(id);
  };
}

/** Log every auto-log item that came due. Returns what was logged, for the toast. */
export async function runAutoLog(items: Array<{ recurring: Recurring; date: LocalDate }>): Promise<Recurring[]> {
  if (!items.length) return [];
  const added: Recurring[] = [];
  await db.transaction('rw', db.transactions, async () => {
    const existing = new Set((await db.transactions.where('recurringId').anyOf(items.map((i) => i.recurring.id)).toArray()).map((t) => `${t.recurringId}:${t.date}`));
    for (const { recurring: r, date } of items) {
      if (existing.has(`${r.id}:${date}`)) continue;
      existing.add(`${r.id}:${date}`);
      await db.transactions.add(makeTx({ type: 'expense', amount: r.amount, walletId: r.walletId, categoryId: r.categoryId, date, note: r.name, recurringId: r.id }));
      added.push(r);
    }
  });
  return added;
}

/* ---------- Utang ---------- */

export async function saveUtang(u: Utang): Promise<Undo> {
  const prev = await db.utang.get(u.id);
  await db.utang.put(settleState(u));
  return async () => {
    if (prev) await db.utang.put(prev);
    else await db.utang.delete(u.id);
  };
}

export async function deleteUtang(id: ID): Promise<Undo> {
  const prev = await db.utang.get(id);
  await db.utang.delete(id);
  return async () => {
    if (prev) await db.utang.put(prev);
  };
}

/**
 * Record money coming back (owes_me) or going out (i_owe).
 * With a wallet, it is also logged as income or an expense so balances stay right.
 */
export async function payUtang(
  id: ID,
  amount: Centavos,
  date: LocalDate,
  walletId: ID | null,
  otherIncomeCat?: ID,
  otherExpenseCat?: ID
): Promise<Undo> {
  const u = await db.utang.get(id);
  if (!u) throw new Error('That utang is gone');
  const prev = structuredClone(u);
  let txId: ID | undefined;
  await db.transaction('rw', db.utang, db.transactions, async () => {
    if (walletId) {
      const tx =
        u.direction === 'owes_me'
          ? makeTx({ type: 'income', amount, walletId, date, categoryId: otherIncomeCat, source: `Utang paid: ${u.person}`, utangId: u.id })
          : makeTx({ type: 'expense', amount, walletId, date, categoryId: otherExpenseCat, note: `Paid back ${u.person}`, utangId: u.id });
      txId = tx.id;
      await db.transactions.add(tx);
    }
    u.payments = [...u.payments, { amount, date, transactionId: txId }];
    await db.utang.put(settleState(u));
  });
  return async () => {
    await db.transaction('rw', db.utang, db.transactions, async () => {
      if (txId) await db.transactions.delete(txId);
      await db.utang.put(prev);
    });
  };
}

/**
 * Save a bill split. If I paid, the full total is my expense and everyone else owes me their share.
 * If someone else paid, I owe them my share.
 */
export async function createSplit(split: Split, payerName: string, expenseCategoryId?: ID): Promise<Undo> {
  const created: ID[] = [];
  let txId: ID | undefined;
  await db.transaction('rw', db.splits, db.utang, db.transactions, async () => {
    if (split.paidByMe && split.paidFromWalletId) {
      const tx = makeTx({ type: 'expense', amount: split.total, walletId: split.paidFromWalletId, categoryId: expenseCategoryId, date: split.date, note: split.title });
      txId = tx.id;
      await db.transactions.add(tx);
      for (const p of split.people.filter((x) => !x.isMe && x.share > 0)) {
        const u: Utang = { id: newId(), direction: 'owes_me', person: p.name, amount: p.share, reason: split.title, date: split.date, payments: [], splitId: split.id, status: 'open' };
        created.push(u.id);
        await db.utang.add(u);
      }
    } else {
      const me = split.people.find((p) => p.isMe);
      if (me && me.share > 0) {
        const u: Utang = { id: newId(), direction: 'i_owe', person: payerName, amount: me.share, reason: split.title, date: split.date, payments: [], splitId: split.id, status: 'open' };
        created.push(u.id);
        await db.utang.add(u);
      }
    }
    await db.splits.add({ ...split, transactionId: txId });
  });
  return async () => {
    await db.transaction('rw', db.splits, db.utang, db.transactions, async () => {
      await db.splits.delete(split.id);
      await db.utang.bulkDelete(created);
      if (txId) await db.transactions.delete(txId);
    });
  };
}

/* ---------- Goals ---------- */

export async function saveGoal(g: Goal): Promise<Undo> {
  const prev = await db.goals.get(g.id);
  await db.goals.put({ ...g, createdOn: g.createdOn ?? todayLocal() });
  return async () => {
    if (prev) await db.goals.put(prev);
    else await db.goals.delete(g.id);
  };
}

export async function deleteGoal(id: ID): Promise<Undo> {
  const g = await db.goals.get(id);
  const moves = await db.goalMoves.where('goalId').equals(id).toArray();
  await db.transaction('rw', db.goals, db.goalMoves, async () => {
    await db.goals.delete(id);
    await db.goalMoves.bulkDelete(moves.map((m) => m.id));
  });
  return async () => {
    await db.transaction('rw', db.goals, db.goalMoves, async () => {
      if (g) await db.goals.put(g);
      await db.goalMoves.bulkPut(moves);
    });
  };
}

/** Put money toward a goal (positive) or take some back (negative). Returns whether it just got reached. */
export async function moveGoalMoney(goalId: ID, walletId: ID, amount: Centavos, date: LocalDate): Promise<{ undo: Undo; reached: boolean }> {
  const g = await db.goals.get(goalId);
  if (!g) throw new Error('That goal is gone');
  const prevGoal = structuredClone(g);
  const move = { id: newId(), goalId, walletId, amount, date, createdAt: nowIso() };
  let reached = false;
  await db.transaction('rw', db.goals, db.goalMoves, async () => {
    await db.goalMoves.add(move);
    const saved = (await db.goalMoves.where('goalId').equals(goalId).toArray()).reduce((s, m) => s + m.amount, 0);
    if (g.status === 'active' && saved >= g.target) {
      reached = true;
      await db.goals.put({ ...g, status: 'reached' });
    } else if (g.status === 'reached' && saved < g.target) {
      await db.goals.put({ ...g, status: 'active' });
    }
  });
  return {
    reached,
    undo: async () => {
      await db.transaction('rw', db.goals, db.goalMoves, async () => {
        await db.goalMoves.delete(move.id);
        await db.goals.put(prevGoal);
      });
    }
  };
}

/** Bought it: log the purchase and release the reserve. */
export async function markGoalBought(goalId: ID, walletId: ID, amount: Centavos, date: LocalDate, categoryId?: ID): Promise<Undo> {
  const g = await db.goals.get(goalId);
  if (!g) throw new Error('That goal is gone');
  const tx = makeTx({ type: 'expense', amount, walletId, categoryId, date, note: g.name, goalId });
  await db.transaction('rw', db.goals, db.transactions, async () => {
    await db.transactions.add(tx);
    await db.goals.put({ ...g, status: 'archived', boughtOn: date });
  });
  return async () => {
    await db.transaction('rw', db.goals, db.transactions, async () => {
      await db.transactions.delete(tx.id);
      await db.goals.put(g);
    });
  };
}
