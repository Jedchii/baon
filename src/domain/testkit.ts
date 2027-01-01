import { DEFAULT_INCOME_PROFILE, DEFAULT_SETTINGS } from './types';
import type { AppData, Transaction, Wallet } from './types';

let n = 0;
export const id = () => `id${++n}`;

export function wallet(p: Partial<Wallet> & Pick<Wallet, 'id' | 'kind'>): Wallet {
  return {
    name: p.id,
    color: 'mint',
    icon: 'wallet',
    openingBalance: 0,
    openingDate: '2026-01-01',
    archived: false,
    sortOrder: 0,
    ...p
  };
}

export function tx(p: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'walletId' | 'date'>): Transaction {
  return { id: id(), createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...p };
}

export function emptyData(over: Partial<AppData> = {}): AppData {
  return {
    wallets: [
      wallet({ id: 'cash', kind: 'cash' }),
      wallet({ id: 'gcash', kind: 'emoney', color: 'blue' }),
      wallet({ id: 'pot', kind: 'bills_pot', color: 'slate' })
    ],
    categories: [
      { id: 'food', name: 'Food', type: 'expense', icon: 'utensils', color: 'coral', isDefault: true, archived: false },
      { id: 'bills', name: 'Bills', type: 'expense', icon: 'receipt', color: 'slate', isDefault: true, archived: false },
      { id: 'allowance', name: 'Allowance', type: 'income', icon: 'wallet', color: 'mint', isDefault: true, archived: false },
      { id: 'refund', name: 'Refund', type: 'income', icon: 'rotate-ccw', color: 'mint', isDefault: true, archived: false }
    ],
    transactions: [],
    loans: [],
    recurring: [],
    recurringSkips: [],
    utang: [],
    splits: [],
    goals: [],
    goalMoves: [],
    badges: [],
    budgetDays: [],
    noSpendDays: [],
    dismissedTips: [],
    settings: { ...DEFAULT_SETTINGS, onboardingDone: true },
    incomeProfile: { ...DEFAULT_INCOME_PROFILE },
    ...over
  };
}
