import Dexie, { type Table } from 'dexie';
import type {
  AppData,
  Badge,
  BudgetDay,
  Category,
  DismissedTip,
  Goal,
  GoalMove,
  IncomeProfile,
  Loan,
  NoSpendDay,
  Recurring,
  RecurringSkip,
  Settings,
  Split,
  Transaction,
  Utang,
  Wallet
} from '../domain/types';
import { DEFAULT_INCOME_PROFILE, DEFAULT_SETTINGS } from '../domain/types';

export const SCHEMA_VERSION = 1;

interface KV {
  key: string;
  value: unknown;
}

export class BaonDB extends Dexie {
  wallets!: Table<Wallet, string>;
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  loans!: Table<Loan, string>;
  recurring!: Table<Recurring, string>;
  recurringSkips!: Table<RecurringSkip, string>;
  utang!: Table<Utang, string>;
  splits!: Table<Split, string>;
  goals!: Table<Goal, string>;
  goalMoves!: Table<GoalMove, string>;
  badges!: Table<Badge, string>;
  budgetDays!: Table<BudgetDay, string>;
  noSpendDays!: Table<NoSpendDay, string>;
  dismissedTips!: Table<DismissedTip, string>;
  kv!: Table<KV, string>;

  constructor(name = 'baon') {
    super(name);
    this.version(1).stores({
      wallets: 'id, kind, sortOrder',
      categories: 'id, type',
      transactions: 'id, date, type, walletId, toWalletId, categoryId, loanPaymentId, recurringId, utangId, goalId',
      loans: 'id, status',
      recurring: 'id',
      recurringSkips: 'id, recurringId',
      utang: 'id, direction, status, splitId',
      splits: 'id, date',
      goals: 'id, status',
      goalMoves: 'id, goalId, walletId',
      badges: 'id',
      budgetDays: 'date',
      noSpendDays: 'date',
      dismissedTips: 'id',
      kv: 'key'
    });
  }
}

export const db = new BaonDB();

export const DATA_TABLES = [
  'wallets',
  'categories',
  'transactions',
  'loans',
  'recurring',
  'recurringSkips',
  'utang',
  'splits',
  'goals',
  'goalMoves',
  'badges',
  'budgetDays',
  'noSpendDays',
  'dismissedTips'
] as const;

export type DataTable = (typeof DATA_TABLES)[number];

export async function loadAll(d: BaonDB = db): Promise<AppData> {
  const [wallets, categories, transactions, loans, recurring, recurringSkips, utang, splits, goals, goalMoves, badges, budgetDays, noSpendDays, dismissedTips, s, ip] =
    await Promise.all([
      d.wallets.toArray(),
      d.categories.toArray(),
      d.transactions.toArray(),
      d.loans.toArray(),
      d.recurring.toArray(),
      d.recurringSkips.toArray(),
      d.utang.toArray(),
      d.splits.toArray(),
      d.goals.toArray(),
      d.goalMoves.toArray(),
      d.badges.toArray(),
      d.budgetDays.toArray(),
      d.noSpendDays.toArray(),
      d.dismissedTips.toArray(),
      d.kv.get('settings'),
      d.kv.get('incomeProfile')
    ]);
  return {
    wallets,
    categories,
    transactions,
    loans,
    recurring,
    recurringSkips,
    utang,
    splits,
    goals,
    goalMoves,
    badges,
    budgetDays,
    noSpendDays,
    dismissedTips,
    settings: { ...DEFAULT_SETTINGS, ...((s?.value as Partial<Settings>) ?? {}) },
    incomeProfile: { ...DEFAULT_INCOME_PROFILE, ...((ip?.value as Partial<IncomeProfile>) ?? {}) }
  };
}
