import { addDays, daysBetween } from '../lib/dates';
import { amountDueNow, isOverdue, nextUnpaid } from './loans';
import { dueOccurrences, isDailyKind, logsItself, monthlyCost, upcomingOccurrences } from './recurring';
import { utangRemaining } from './utang';
import type { AppData, Centavos, ID, LocalDate } from './types';

export interface Obligation {
  key: string;
  kind: 'loan' | 'recurring' | 'utang';
  title: string;
  subtitle: string;
  dueDate: LocalDate;
  amount: Centavos;
  overdue: boolean;
  ready: Centavos;
  refId: ID;
  installmentId?: ID;
}

export interface PlanResult {
  obligations: Obligation[];
  horizonEnd: LocalDate;
  totalNeeded: Centavos;
  potBalance: Centavos;
  unfunded: Centavos;
  setAsidePerDay: Centavos;
  setAsideUntil?: LocalDate;
  available: Centavos;
  dailyEssentialsAvg: Centavos;
  status: 'clear' | 'on_track' | 'tight';
  dailyShortfall: Centavos;
  canCoverNow: boolean;
}

/** Everything that has to be paid in the planning window, overdue first, then by date. */
export function buildObligations(data: AppData, today: LocalDate, horizonDays: number): { list: Obligation[]; horizonEnd: LocalDate } {
  let horizonEnd = addDays(today, horizonDays);
  const activeLoans = data.loans.filter((l) => l.status === 'active');
  for (const l of activeLoans) {
    const n = nextUnpaid(l);
    if (n && n.dueDate > horizonEnd) horizonEnd = n.dueDate;
  }
  const list: Obligation[] = [];
  for (const loan of activeLoans) {
    const count = loan.installments.length;
    for (const inst of loan.installments) {
      if (inst.paidAt || inst.dueDate > horizonEnd) continue;
      list.push({
        key: 'inst:' + inst.id,
        kind: 'loan',
        title: loan.provider,
        subtitle: count > 1 ? `Payment ${inst.index} of ${count}` : 'Pay in full',
        dueDate: inst.dueDate,
        amount: amountDueNow(loan, inst, today),
        overdue: isOverdue(inst, today),
        ready: 0,
        refId: loan.id,
        installmentId: inst.id
      });
    }
  }
  const recurring = data.recurring.filter((r) => r.active && !isDailyKind(r));
  const pending = [
    ...dueOccurrences(recurring.filter((r) => !logsItself(r, data.wallets)), data.transactions, data.recurringSkips, today),
    ...upcomingOccurrences(recurring, today, horizonEnd)
  ];
  for (const p of pending) {
    list.push({
      key: `rec:${p.recurring.id}:${p.date}`,
      kind: 'recurring',
      title: p.recurring.name,
      subtitle: p.recurring.autoLog ? 'Logs itself' : 'Recurring',
      dueDate: p.date,
      amount: p.recurring.amount,
      overdue: p.date < today,
      ready: 0,
      refId: p.recurring.id
    });
  }
  for (const u of data.utang) {
    if (u.direction !== 'i_owe' || u.status !== 'open' || !u.dueDate || u.dueDate > horizonEnd) continue;
    const rem = utangRemaining(u);
    if (rem <= 0) continue;
    list.push({
      key: 'utang:' + u.id,
      kind: 'utang',
      title: u.person,
      subtitle: u.reason ? `${u.reason}, you owe` : 'You owe',
      dueDate: u.dueDate,
      amount: rem,
      overdue: u.dueDate < today,
      ready: 0,
      refId: u.id
    });
  }
  list.sort((a, b) => (a.overdue !== b.overdue ? (a.overdue ? -1 : 1) : a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  return { list, horizonEnd };
}

/** Fill obligations from the For bills pot, earliest first. */
export function allocatePot(list: Obligation[], pot: Centavos): Obligation[] {
  let left = Math.max(0, pot);
  return list.map((o) => {
    const ready = Math.min(left, o.amount);
    left -= ready;
    return { ...o, ready };
  });
}

/**
 * The smallest steady daily amount that covers every due date in time:
 * max over k of (sum of the first k amounts minus the pot) / days left until k.
 */
export function setAsidePerDay(list: Obligation[], pot: Centavos, today: LocalDate): { perDay: Centavos; until?: LocalDate } {
  let cum = 0;
  let best = 0;
  let until: LocalDate | undefined;
  for (const o of list) {
    cum += o.amount;
    const need = cum - pot;
    if (need <= 0) continue;
    const days = Math.max(1, daysBetween(today, o.dueDate));
    const rate = need / days;
    if (rate >= best) {
      best = rate;
    }
    until = o.dueDate;
  }
  // Round up to whole pesos so following the plan never leaves you short.
  return { perDay: Math.max(0, Math.ceil(best / 100) * 100), until };
}

export function plan(
  data: AppData,
  today: LocalDate,
  pot: Centavos,
  spendable: Centavos,
  avgDailyIncome: Centavos
): PlanResult {
  const { list, horizonEnd } = buildObligations(data, today, data.settings.planningHorizonDays);
  const obligations = allocatePot(list, pot);
  const totalNeeded = obligations.reduce((s, o) => s + o.amount, 0);
  const unfunded = Math.max(0, totalNeeded - Math.max(0, pot));
  const { perDay, until } = setAsidePerDay(obligations, Math.max(0, pot), today);
  const dailyEssentialsAvg = Math.round(
    data.recurring.filter((r) => r.active && isDailyKind(r)).reduce((s, r) => s + monthlyCost(r), 0) / 30.44
  );
  const available = avgDailyIncome - dailyEssentialsAvg;
  const status: PlanResult['status'] = perDay === 0 ? 'clear' : perDay <= available ? 'on_track' : 'tight';
  return {
    obligations,
    horizonEnd,
    totalNeeded,
    potBalance: pot,
    unfunded,
    setAsidePerDay: perDay,
    setAsideUntil: until,
    available,
    dailyEssentialsAvg,
    status,
    dailyShortfall: Math.max(0, perDay - Math.max(0, available)),
    canCoverNow: unfunded > 0 && spendable >= unfunded
  };
}
