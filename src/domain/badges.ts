import type { AppData, Centavos } from './types';

export interface BadgeContext {
  data: AppData;
  underBudget: number;
  logging: number;
  onTime: number;
  goalSaved: Centavos;
}

export interface BadgeDef {
  id: string;
  name: string;
  hint: string;
  icon: string;
  check: (c: BadgeContext) => boolean;
}

export const BADGES: BadgeDef[] = [
  { id: 'first_entry', name: 'First entry', hint: 'Log anything', icon: 'pencil', check: (c) => c.data.transactions.length > 0 },
  { id: 'logger_7', name: '7-day logger', hint: 'Log 7 days in a row', icon: 'calendar-check', check: (c) => c.logging >= 7 },
  { id: 'under_5', name: '5 days under', hint: 'Stay under budget 5 days', icon: 'flame', check: (c) => c.underBudget >= 5 },
  { id: 'under_30', name: '30 days under', hint: 'Stay under budget 30 days', icon: 'trophy', check: (c) => c.underBudget >= 30 },
  {
    id: 'first_loan_paid',
    name: 'Loan cleared',
    hint: 'Pay off a whole loan',
    icon: 'receipt',
    check: (c) => c.data.loans.some((l) => l.status === 'paid')
  },
  { id: 'on_time_3', name: 'On time, 3 times', hint: 'Pay 3 installments on time', icon: 'clock', check: (c) => c.onTime >= 3 },
  {
    id: 'first_goal',
    name: 'Goal reached',
    hint: 'Finish a savings goal',
    icon: 'target',
    check: (c) => c.data.goals.some((g) => g.status === 'reached' || !!g.boughtOn)
  },
  { id: 'saved_1000', name: '₱1,000 saved', hint: 'Save ₱1,000 toward goals', icon: 'piggy-bank', check: (c) => c.goalSaved >= 100000 },
  {
    id: 'utang_free',
    name: 'Utang-free',
    hint: 'Settle everything you owe',
    icon: 'handshake',
    check: (c) => c.data.utang.some((u) => u.direction === 'i_owe') && !c.data.utang.some((u) => u.direction === 'i_owe' && u.status === 'open')
  },
  { id: 'no_spend', name: 'No-spend day', hint: 'Tap "No spending today"', icon: 'moon', check: (c) => c.data.noSpendDays.length > 0 }
];

/** Badges whose condition holds now but are not stored as earned yet. */
export function newlyEarned(c: BadgeContext): BadgeDef[] {
  const have = new Set(c.data.badges.map((b) => b.id));
  return BADGES.filter((b) => !have.has(b.id) && b.check(c));
}
