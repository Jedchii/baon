import type { Category, LocalDate, Wallet } from '../domain/types';
import { DEFAULT_INCOME_PROFILE, DEFAULT_SETTINGS } from '../domain/types';
import { todayLocal } from '../lib/dates';
import { newId } from '../lib/ids';
import { db, SCHEMA_VERSION } from './db';

export function defaultWallets(today: LocalDate): Wallet[] {
  const base = { openingBalance: 0, openingDate: today, archived: false };
  return [
    { ...base, id: newId(), name: 'Cash', kind: 'cash', color: 'mint', icon: 'banknote', sortOrder: 0 },
    { ...base, id: newId(), name: 'GCash', kind: 'emoney', color: 'blue', icon: 'smartphone', sortOrder: 1 },
    { ...base, id: newId(), name: 'Maya', kind: 'emoney', color: 'teal', icon: 'smartphone', sortOrder: 2 },
    { ...base, id: newId(), name: 'For bills', kind: 'bills_pot', color: 'slate', icon: 'lock', sortOrder: 99 }
  ];
}

const EXPENSE: Array<[string, string]> = [
  ['Food', 'utensils'],
  ['Transport', 'bus'],
  ['School', 'book-open'],
  ['Load & Data', 'smartphone'],
  ['Fun', 'ticket'],
  ['Shopping', 'shopping-bag'],
  ['Bills', 'receipt'],
  ['Health', 'heart-pulse'],
  ['Gifts', 'gift'],
  ['Other', 'circle-ellipsis']
];
const INCOME: Array<[string, string]> = [
  ['Allowance', 'wallet'],
  ['Gift', 'gift'],
  ['Side income', 'briefcase'],
  ['Sold something', 'tag'],
  ['Refund', 'rotate-ccw'],
  ['Other', 'circle-ellipsis']
];

export function defaultCategories(): Category[] {
  return [
    ...EXPENSE.map(([name, icon], i) => ({ id: newId(), name, icon, type: 'expense' as const, color: 'ink', isDefault: true, archived: false, sortOrder: i })),
    ...INCOME.map(([name, icon], i) => ({ id: newId(), name, icon, type: 'income' as const, color: 'mint', isDefault: true, archived: false, sortOrder: i }))
  ];
}

/** First run: default wallets, categories and settings. Safe to call every start. */
export async function ensureSeed(): Promise<void> {
  await db.transaction('rw', db.wallets, db.categories, db.kv, async () => {
    if ((await db.wallets.count()) === 0) await db.wallets.bulkAdd(defaultWallets(todayLocal()));
    if ((await db.categories.count()) === 0) await db.categories.bulkAdd(defaultCategories());
    if (!(await db.kv.get('settings'))) await db.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, schemaVersion: SCHEMA_VERSION } });
    if (!(await db.kv.get('incomeProfile'))) await db.kv.put({ key: 'incomeProfile', value: DEFAULT_INCOME_PROFILE });
  });
}
