import { daysBetween, toLocalDate } from '../lib/dates';
import type { AppData, LocalDate } from './types';

const MIN_ENTRIES = 10;
const EVERY_DAYS = 14;

/** Whether to remind about a backup: enough entries to lose, and two weeks since the last copy. */
export function backupDue(data: AppData, today: LocalDate): { due: boolean; days: number; never: boolean } {
  const last = data.settings.lastBackupOn;
  const first = data.transactions.reduce<string | undefined>((m, t) => (!m || t.createdAt < m ? t.createdAt : m), undefined);
  const since = last ?? (first ? toLocalDate(new Date(first)) : today);
  const days = Math.max(0, daysBetween(since, today));
  const later = data.settings.backupLaterUntil;
  const due = data.transactions.length >= MIN_ENTRIES && days >= EVERY_DAYS && !(later && later > today);
  return { due, days, never: !last };
}
