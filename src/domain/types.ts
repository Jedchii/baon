export type ID = string;
export type Centavos = number;
export type LocalDate = string; // 'YYYY-MM-DD'

export type WalletColor = 'mint' | 'blue' | 'teal' | 'slate' | 'lavender' | 'pink' | 'sky' | 'lime' | 'coral';
export type WalletKind = 'cash' | 'emoney' | 'bank' | 'bills_pot';

export interface Wallet {
  id: ID;
  name: string;
  kind: WalletKind;
  color: WalletColor;
  icon: string;
  openingBalance: Centavos;
  openingDate: LocalDate;
  archived: boolean;
  sortOrder: number;
}

export interface Category {
  id: ID;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
  isDefault: boolean;
  archived: boolean;
  sortOrder?: number;
}

export type TxType = 'expense' | 'income' | 'transfer';

export interface Transaction {
  id: ID;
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
  createdAt: string;
  updatedAt: string;
}

export interface LoanInstallment {
  id: ID;
  loanId: ID;
  index: number;
  dueDate: LocalDate;
  amount: Centavos;
  paidAt?: LocalDate;
  paidTransactionId?: ID;
  lateFeeApplied?: Centavos;
}

export interface Loan {
  id: ID;
  provider: string;
  label?: string;
  principal: Centavos;
  interest: Centavos;
  lateFee: { kind: 'fixed' | 'percent'; value: number }; // fixed = centavos, percent = %
  plan: 'full' | 'installments';
  installments: LoanInstallment[];
  purchaseDate: LocalDate;
  status: 'active' | 'paid' | 'cancelled';
  note?: string;
  createdAt?: string;
}

export type RecurringKind = 'subscription' | 'load' | 'transport' | 'school' | 'other';
export type Frequency = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'custom_days';

export interface Recurring {
  id: ID;
  name: string;
  kind: RecurringKind;
  amount: Centavos;
  walletId: ID;
  categoryId: ID;
  frequency: Frequency;
  interval?: number;
  startDate: LocalDate;
  endDate?: LocalDate;
  autoLog: boolean;
  active: boolean;
  createdOn?: LocalDate;
}

/** An occurrence the person chose to skip ("Did you pay these?" then Skip). */
export interface RecurringSkip {
  id: ID; // `${recurringId}:${date}`
  recurringId: ID;
  date: LocalDate;
}

export interface UtangPayment {
  amount: Centavos;
  date: LocalDate;
  transactionId?: ID;
}

export interface Utang {
  id: ID;
  direction: 'owes_me' | 'i_owe';
  person: string;
  amount: Centavos;
  reason?: string;
  date: LocalDate;
  dueDate?: LocalDate;
  payments: UtangPayment[];
  splitId?: ID;
  status: 'open' | 'settled';
}

export interface SplitPerson {
  name: string;
  share: Centavos;
  isMe: boolean;
}

export interface Split {
  id: ID;
  title: string;
  total: Centavos;
  paidByMe: boolean;
  paidFromWalletId?: ID;
  method: 'equal' | 'custom';
  people: SplitPerson[];
  date: LocalDate;
  transactionId?: ID;
}

export interface Goal {
  id: ID;
  name: string;
  target: Centavos;
  targetDate?: LocalDate;
  color: WalletColor;
  icon: string;
  status: 'active' | 'reached' | 'archived';
  createdOn?: LocalDate;
  boughtOn?: LocalDate;
}

/**
 * Money put toward (positive) or taken back from (negative) a goal.
 * It stays in the wallet; it only becomes reserved.
 */
export interface GoalMove {
  id: ID;
  goalId: ID;
  walletId: ID;
  amount: Centavos;
  date: LocalDate;
  createdAt: string;
}

export type IncomeInterval = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'irregular';

export interface IncomeProfile {
  typicalSources: string[];
  usualInterval?: IncomeInterval;
}

export interface Badge {
  id: string;
  earnedAt: string;
}

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  hideBalances: boolean;
  hideCentavosWhenZero: boolean;
  weekStartsOn: 0 | 1;
  planningHorizonDays: number;
  reminderLeadDays: number;
  lastUsedWalletId?: ID;
  lastLogType?: TxType;
  onboardingDone: boolean;
  schemaVersion: number;
  installTipSeen?: boolean;
  calendarHeatmap?: boolean;
  name?: string;
}

/** Safe-to-spend as worked out on a day, kept so streaks can look back. */
export interface BudgetDay {
  date: LocalDate;
  safe: Centavos;
}

export interface NoSpendDay {
  date: LocalDate;
}

export interface DismissedTip {
  id: string; // `${tipId}:${weekKey}`
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  hideBalances: false,
  hideCentavosWhenZero: false,
  weekStartsOn: 1,
  planningHorizonDays: 14,
  reminderLeadDays: 3,
  onboardingDone: false,
  schemaVersion: 1
};

export const DEFAULT_INCOME_PROFILE: IncomeProfile = {
  typicalSources: ['Mama', 'Papa', 'Part-time', 'Sold something'],
  usualInterval: 'weekly'
};

/** Everything the app reads, in one object. */
export interface AppData {
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  loans: Loan[];
  recurring: Recurring[];
  recurringSkips: RecurringSkip[];
  utang: Utang[];
  splits: Split[];
  goals: Goal[];
  goalMoves: GoalMove[];
  badges: Badge[];
  budgetDays: BudgetDay[];
  noSpendDays: NoSpendDay[];
  dismissedTips: DismissedTip[];
  settings: Settings;
  incomeProfile: IncomeProfile;
}
