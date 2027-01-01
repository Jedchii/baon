import { daysBetween } from '../lib/dates';
import { computeTotals, goalReserves } from './balances';
import type { BadgeContext } from './badges';
import { backupDue } from './backupNudge';
import { estimateIncome } from './income';
import { onTimeStreak } from './loans';
import { plan as makePlan } from './planner';
import { dailyEssentialsOn, dueOccurrences, isDailyKind, logsItself } from './recurring';
import { safeToSpend } from './safeToSpend';
import { loggingStreak, underBudgetStreak } from './streaks';
import { allTips, tipsForWeek, weekKey } from './tips';
import type { AppData, LocalDate } from './types';
import { utangSummary } from './utang';

export type Derived = ReturnType<typeof derive>;

/** Everything the screens show, worked out from the stored data for one day. */
export function derive(data: AppData, today: LocalDate) {
  const totals = computeTotals(data.wallets, data.transactions, data.goals, data.goalMoves, today);
  const income = estimateIncome(data.transactions, data.categories, today);
  const plan = makePlan(data, today, totals.billsPot, totals.spendable, income.avgDaily);
  const safe = safeToSpend(data, today, totals.spendable, totals.billsPotId, plan);
  const reserves = goalReserves(data.goals, data.goalMoves);
  const goalSavedEver = data.goalMoves.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
  const underBudget = underBudgetStreak(data.budgetDays, data.transactions, totals.billsPotId, today, safe.safeToday);
  const logging = loggingStreak(data.transactions, data.noSpendDays, today);
  const onTime = onTimeStreak(data.loans);
  const utang = utangSummary(data.utang);
  const nonDaily = data.recurring.filter((r) => r.active && !isDailyKind(r));
  const pendingRecurring = dueOccurrences(nonDaily.filter((r) => !logsItself(r, data.wallets)), data.transactions, data.recurringSkips, today);
  const autoDue = dueOccurrences(nonDaily.filter((r) => logsItself(r, data.wallets)), data.transactions, data.recurringSkips, today);
  const dailyToday = data.recurring.filter(
    (r) => r.active && isDailyKind(r) && dailyEssentialsOn([r], today) > 0 && !data.transactions.some((t) => t.recurringId === r.id && t.date === today)
  );
  const lead = data.settings.reminderLeadDays;
  const alerts = plan.obligations.filter((o) => o.overdue || daysBetween(today, o.dueDate) <= lead);
  const key = weekKey(today, data.settings.weekStartsOn);
  const tips = tipsForWeek(allTips(data, today, plan, income), new Set(data.dismissedTips.map((d) => d.id)), key);
  const badgeCtx: BadgeContext = { data, underBudget, logging, onTime, goalSaved: goalSavedEver };
  return {
    today,
    totals,
    income,
    plan,
    safe,
    reserves,
    underBudget,
    logging,
    onTime,
    utang,
    pendingRecurring,
    autoDue,
    dailyToday,
    alerts,
    tips,
    tipWeek: key,
    backup: backupDue(data, today),
    badgeCtx
  };
}
