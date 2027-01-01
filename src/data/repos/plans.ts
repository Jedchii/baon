import { occurrenceOf } from '../../domain/recurring';
import type { Centavos, Goal, ID, LocalDate, Recurring, Settings, Split, Transaction, Utang } from '../../domain/types';
import { utangRemaining } from '../../domain/utang';
import { nowIso, todayLocal } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { db } from '../db';
import { makeTx, releaseRepayments, settleState, sharedBill, type Undo } from './transactions';

/* ---------- Recurring ---------- */

export async function saveRecurring(r: Recurring): Promise<Undo> {
  const prev = await db.recurring.get(r.id);
  // A new schedule, a resume, or turning on auto-log counts from today. It never logs the past.
  const restarted =
    !!prev &&
    (prev.startDate !== r.startDate ||
      prev.frequency !== r.frequency ||
      (prev.interval ?? 1) !== (r.interval ?? 1) ||
      (!prev.active && r.active) ||
      (!prev.autoLog && r.autoLog));
  await db.recurring.put({ ...r, createdOn: restarted ? todayLocal() : r.createdOn ?? todayLocal() });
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

/** The item's wallet, or the last used one when that wallet was archived or removed. */
async function liveWallet(id: ID): Promise<ID> {
  const live = (await db.wallets.toArray()).filter((w) => !w.archived).sort((a, b) => a.sortOrder - b.sortOrder);
  if (live.some((w) => w.id === id)) return id;
  const last = ((await db.kv.get('settings'))?.value as Settings | undefined)?.lastUsedWalletId;
  const spend = live.filter((w) => w.kind !== 'bills_pot');
  return (spend.find((w) => w.id === last) ?? spend[0] ?? live[0])?.id ?? id;
}

const txFor = (r: Recurring, date: LocalDate, walletId: ID) =>
  makeTx({ type: 'expense', amount: r.amount, walletId, categoryId: r.categoryId, date, note: r.name, recurringId: r.id, recurringDate: date });

/** Log one due date. Doing it twice (a double tap) changes nothing. */
export async function logOccurrence(r: Recurring, date: LocalDate): Promise<Undo> {
  return db.transaction('rw', db.transactions, db.wallets, db.kv, async () => {
    const done = (await db.transactions.where('recurringId').equals(r.id).toArray()).some((t) => occurrenceOf(t) === date);
    if (done) return async () => {};
    const tx = txFor(r, date, await liveWallet(r.walletId));
    await db.transactions.add(tx);
    return async () => {
      await db.transactions.delete(tx.id);
    };
  });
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
    const existing = new Set((await db.transactions.where('recurringId').anyOf(items.map((i) => i.recurring.id)).toArray()).map((t) => `${t.recurringId}:${occurrenceOf(t)}`));
    for (const { recurring: r, date } of items) {
      if (existing.has(`${r.id}:${date}`)) continue;
      existing.add(`${r.id}:${date}`);
      await db.transactions.add(txFor(r, date, r.walletId));
      added.push(r);
    }
  });
  return added;
}

/* ---------- Utang ---------- */

/**
 * When a friend's part of a split changes, the difference becomes mine (or stops being mine).
 * Only for splits that count my share. Returns the bill as it was.
 */
async function shiftShare(splitId: ID | undefined, delta: Centavos): Promise<Transaction | undefined> {
  const bill = delta ? await sharedBill(splitId) : undefined;
  if (bill) await db.transactions.put({ ...bill, notMine: Math.min(bill.amount, Math.max(0, (bill.notMine ?? 0) + delta)) });
  return bill;
}

export async function saveUtang(u: Utang): Promise<Undo> {
  const owedToMe = (x?: Utang) => (x?.direction === 'owes_me' ? x.amount : 0);
  return db.transaction('rw', db.utang, db.splits, db.transactions, async () => {
    const prev = await db.utang.get(u.id);
    await db.utang.put(settleState(u));
    const bill = prev ? await shiftShare(u.splitId, owedToMe(u) - owedToMe(prev)) : undefined;
    return async () => {
      await db.transaction('rw', db.utang, db.transactions, async () => {
        if (prev) await db.utang.put(prev);
        else await db.utang.delete(u.id);
        if (bill) await db.transactions.put(bill);
      });
    };
  });
}

export async function deleteUtang(id: ID): Promise<Undo> {
  return db.transaction('rw', db.utang, db.splits, db.transactions, async () => {
    const prev = await db.utang.get(id);
    if (!prev) return async () => {};
    await db.utang.delete(id);
    // Not getting it back means I paid for it.
    const bill = prev.direction === 'owes_me' ? await shiftShare(prev.splitId, -utangRemaining(prev)) : undefined;
    return async () => {
      await db.transaction('rw', db.utang, db.transactions, async () => {
        await db.utang.put(prev);
        if (bill) await db.transactions.put(bill);
      });
    };
  });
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
  await db.transaction('rw', db.utang, db.transactions, db.splits, async () => {
    if (walletId) {
      const shared = u.direction === 'owes_me' && (await sharedBill(u.splitId));
      const tx =
        u.direction === 'owes_me'
          ? makeTx({ type: 'income', amount, walletId, date, categoryId: otherIncomeCat, source: `Utang paid: ${u.person}`, utangId: u.id, ...(shared ? { notMine: Math.min(amount, utangRemaining(u)) } : {}) })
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
/** With `myShareOnly`, a bill I paid counts only my share as spending. The wallet still pays all of it. */
export async function createSplit(split: Split, payerName: string, expenseCategoryId?: ID, myShareOnly = false): Promise<Undo> {
  const created: ID[] = [];
  let txId: ID | undefined;
  await db.transaction('rw', db.splits, db.utang, db.transactions, async () => {
    if (split.paidByMe && split.paidFromWalletId) {
      const friends = split.people.filter((x) => !x.isMe).reduce((s, x) => s + x.share, 0);
      const tx = makeTx({
        type: 'expense',
        amount: split.total,
        walletId: split.paidFromWalletId,
        categoryId: expenseCategoryId,
        date: split.date,
        note: split.title,
        ...(myShareOnly ? { notMine: friends } : {})
      });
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

/** Delete a split: its expense and what people owe for it go too. Money already paid back stays in history. */
export async function deleteSplit(id: ID): Promise<Undo> {
  const split = await db.splits.get(id);
  if (!split) return async () => {};
  const owed = await db.utang.where('splitId').equals(id).toArray();
  const tx = split.transactionId ? await db.transactions.get(split.transactionId) : undefined;
  let repaid: Transaction[] = [];
  await db.transaction('rw', db.splits, db.utang, db.transactions, async () => {
    repaid = await releaseRepayments(id);
    await db.splits.delete(id);
    await db.utang.bulkDelete(owed.map((u) => u.id));
    if (tx) await db.transactions.delete(tx.id);
  });
  return async () => {
    await db.transaction('rw', db.splits, db.utang, db.transactions, async () => {
      await db.splits.put(split);
      await db.utang.bulkPut(owed);
      await db.transactions.bulkPut(repaid);
      if (tx) await db.transactions.put(tx);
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
