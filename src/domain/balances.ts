import type { Centavos, Goal, GoalMove, ID, LocalDate, Transaction, Wallet } from './types';

/** Effect of one transaction on each wallet it touches. */
export function txEffects(tx: Transaction): Array<[ID, Centavos]> {
  switch (tx.type) {
    case 'expense':
      return [[tx.walletId, -tx.amount]];
    case 'income':
      return [[tx.walletId, tx.amount]];
    case 'transfer': {
      const out: Array<[ID, Centavos]> = [[tx.walletId, -(tx.amount + (tx.fee ?? 0))]];
      if (tx.toWalletId) out.push([tx.toWalletId, tx.amount]);
      return out;
    }
  }
}

/** Balance of every wallet: opening balance plus every transaction that touches it. */
export function walletBalances(wallets: Wallet[], txs: Transaction[], upTo?: string): Map<ID, Centavos> {
  const m = new Map<ID, Centavos>();
  for (const w of wallets) m.set(w.id, w.openingBalance);
  for (const tx of txs) {
    if (upTo && tx.date > upTo) continue;
    for (const [wid, delta] of txEffects(tx)) {
      if (m.has(wid)) m.set(wid, (m.get(wid) ?? 0) + delta);
    }
  }
  return m;
}

/** How much spending a transaction counts for: expenses without friends' shares, plus transfer fees. */
export function spendingOf(tx: Transaction): Centavos {
  if (tx.type === 'expense') return tx.amount - (tx.notMine ?? 0);
  if (tx.type === 'transfer') return tx.fee ?? 0;
  return 0;
}

export function incomeOf(tx: Transaction): Centavos {
  return tx.type === 'income' ? tx.amount - (tx.notMine ?? 0) : 0;
}

/** Money set aside for each goal, and per wallet. Bought or archived goals reserve nothing. */
export function goalReserves(goals: Goal[], moves: GoalMove[]) {
  const live = new Set(goals.filter((g) => g.status !== 'archived').map((g) => g.id));
  const byGoal = new Map<ID, Centavos>();
  const byWallet = new Map<ID, Centavos>();
  for (const mv of moves) {
    byGoal.set(mv.goalId, (byGoal.get(mv.goalId) ?? 0) + mv.amount);
    if (live.has(mv.goalId)) byWallet.set(mv.walletId, (byWallet.get(mv.walletId) ?? 0) + mv.amount);
  }
  let total = 0;
  for (const id of live) total += Math.max(0, byGoal.get(id) ?? 0);
  return { byGoal, byWallet, total };
}

export interface Totals {
  balances: Map<ID, Centavos>;
  total: Centavos;
  cash: Centavos;
  emoney: Centavos;
  bank: Centavos;
  billsPot: Centavos;
  billsPotId?: ID;
  goalReserve: Centavos;
  spendable: Centavos;
}

/** Totals as of `upTo`. Entries dated later are left out until their day comes. */
export function computeTotals(wallets: Wallet[], txs: Transaction[], goals: Goal[], moves: GoalMove[], upTo?: LocalDate): Totals {
  const balances = walletBalances(wallets, txs, upTo);
  let total = 0;
  let cash = 0;
  let emoney = 0;
  let bank = 0;
  let billsPot = 0;
  let billsPotId: ID | undefined;
  for (const w of wallets) {
    if (w.archived) continue;
    const b = balances.get(w.id) ?? 0;
    total += b;
    if (w.kind === 'cash') cash += b;
    else if (w.kind === 'emoney') emoney += b;
    else if (w.kind === 'bank') bank += b;
    else if (w.kind === 'bills_pot') {
      billsPot += b;
      billsPotId = w.id;
    }
  }
  // Goal money in an archived wallet left the total with it, so it is not held back a second time.
  const inUse = new Set(wallets.filter((w) => !w.archived).map((w) => w.id));
  const goalReserve = goalReserves(goals, moves.filter((m) => inUse.has(m.walletId))).total;
  return {
    balances,
    total,
    cash,
    emoney,
    bank,
    billsPot,
    billsPotId,
    goalReserve,
    spendable: total - billsPot - goalReserve
  };
}
