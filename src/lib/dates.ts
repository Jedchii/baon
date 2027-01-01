import {
  addDays as fnsAddDays,
  addMonths as fnsAddMonths,
  differenceInCalendarDays,
  format,
  isValid,
  parse
} from 'date-fns';
import type { LocalDate } from '../domain/types';

/** Local calendar date for a Date, never via toISOString. */
export function toLocalDate(d: Date): LocalDate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayLocal(): LocalDate {
  return toLocalDate(new Date());
}

/** Parse 'YYYY-MM-DD' as local midnight. */
export function fromLocalDate(s: LocalDate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isLocalDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parse(s, 'yyyy-MM-dd', new Date());
  return isValid(d) && toLocalDate(d) === s;
}

export function addDays(s: LocalDate, n: number): LocalDate {
  return toLocalDate(fnsAddDays(fromLocalDate(s), n));
}

/** Adds months, clamping to the month end (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(s: LocalDate, n: number): LocalDate {
  return toLocalDate(fnsAddMonths(fromLocalDate(s), n));
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  return differenceInCalendarDays(fromLocalDate(b), fromLocalDate(a));
}

export function weekday(s: LocalDate): number {
  return fromLocalDate(s).getDay();
}

export function fmtDate(s: LocalDate, pattern = 'd MMM'): string {
  return format(fromLocalDate(s), pattern);
}

/** "Today", "Tomorrow", "Yesterday", or "Sat 12 Dec". */
export function relativeDay(s: LocalDate, today: LocalDate): string {
  const d = daysBetween(today, s);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return fmtDate(s, 'EEE d MMM');
}

/** "in 2 days", "today", "3 days late". */
export function dueIn(s: LocalDate, today: LocalDate): string {
  const d = daysBetween(today, s);
  if (d === 0) return 'due today';
  if (d === 1) return 'due tomorrow';
  if (d > 1) return `due in ${d} days`;
  if (d === -1) return '1 day late';
  return `${-d} days late`;
}

export function startOfWeek(s: LocalDate, weekStartsOn: 0 | 1): LocalDate {
  const wd = weekday(s);
  const back = (wd - weekStartsOn + 7) % 7;
  return addDays(s, -back);
}

export function startOfMonth(s: LocalDate): LocalDate {
  return s.slice(0, 8) + '01';
}

export function endOfMonth(s: LocalDate): LocalDate {
  return addDays(addMonths(startOfMonth(s), 1), -1);
}

export function daysInRange(from: LocalDate, to: LocalDate): LocalDate[] {
  const out: LocalDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function nowIso(): string {
  return new Date().toISOString();
}
