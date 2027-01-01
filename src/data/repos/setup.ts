import type { Category, Centavos, ID, IncomeProfile, LocalDate, Settings, Wallet } from '../../domain/types';
import { nowIso } from '../../lib/dates';
import { db } from '../db';
import type { Undo } from './transactions';

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  const cur = ((await db.kv.get('settings'))?.value ?? {}) as Settings;
  const next = { ...cur, ...patch };
  await db.kv.put({ key: 'settings', value: next });
  if (patch.theme) {
    try {
      localStorage.setItem('baon-theme', patch.theme);
    } catch {
      /* private mode */
    }
  }
}

export async function updateIncomeProfile(patch: Partial<IncomeProfile>): Promise<void> {
  const cur = ((await db.kv.get('incomeProfile'))?.value ?? {}) as IncomeProfile;
  await db.kv.put({ key: 'incomeProfile', value: { ...cur, ...patch } });
}

export async function saveWallet(w: Wallet): Promise<Undo> {
  const prev = await db.wallets.get(w.id);
  await db.wallets.put(w);
  return async () => {
    if (prev) await db.wallets.put(prev);
    else await db.wallets.delete(w.id);
  };
}

/** A wallet with entries, goal money or recurring costs can only be archived; an unused one can be removed. */
export async function removeWallet(id: ID): Promise<{ archived: boolean; undo: Undo }> {
  const w = await db.wallets.get(id);
  if (!w) return { archived: false, undo: async () => {} };
  if (w.kind === 'bills_pot') throw new Error("For bills can't be removed");
  const used =
    (await db.transactions.where('walletId').equals(id).count()) +
    (await db.transactions.where('toWalletId').equals(id).count()) +
    (await db.goalMoves.where('walletId').equals(id).count()) +
    (await db.recurring.filter((r) => r.walletId === id).count());
  if (used > 0) {
    await db.wallets.put({ ...w, archived: true });
    return { archived: true, undo: async () => void (await db.wallets.put(w)) };
  }
  await db.wallets.delete(id);
  return { archived: false, undo: async () => void (await db.wallets.put(w)) };
}

export async function reorderWallets(ids: ID[]): Promise<void> {
  await db.transaction('rw', db.wallets, async () => {
    for (let i = 0; i < ids.length; i++) await db.wallets.update(ids[i], { sortOrder: i });
  });
}

export async function setOpeningBalances(values: Array<{ id: ID; openingBalance: Centavos; openingDate: LocalDate }>): Promise<void> {
  await db.transaction('rw', db.wallets, async () => {
    for (const v of values) await db.wallets.update(v.id, { openingBalance: v.openingBalance, openingDate: v.openingDate });
  });
}

export async function saveCategory(c: Category): Promise<Undo> {
  const prev = await db.categories.get(c.id);
  await db.categories.put(c);
  return async () => {
    if (prev) await db.categories.put(prev);
    else await db.categories.delete(c.id);
  };
}

export async function toggleNoSpend(date: LocalDate): Promise<boolean> {
  const has = await db.noSpendDays.get(date);
  if (has) {
    await db.noSpendDays.delete(date);
    return false;
  }
  await db.noSpendDays.put({ date });
  return true;
}

export async function recordBudgetDay(date: LocalDate, safe: Centavos): Promise<void> {
  const cur = await db.budgetDays.get(date);
  if (!cur || cur.safe !== safe) await db.budgetDays.put({ date, safe });
}

export async function earnBadges(ids: string[]): Promise<void> {
  const at = nowIso();
  await db.badges.bulkPut(ids.map((id) => ({ id, earnedAt: at })));
}

export async function dismissTip(id: string): Promise<Undo> {
  await db.dismissedTips.put({ id });
  return async () => {
    await db.dismissedTips.delete(id);
  };
}
