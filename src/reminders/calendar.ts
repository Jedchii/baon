import type { Loan } from '../domain/types';
import { download, shareOrDownload } from '../lib/share';
import { buildIcs, type DueEvent } from './ics';

export function loanEvents(loans: Loan[]): DueEvent[] {
  const out: DueEvent[] = [];
  for (const l of loans) {
    if (l.status !== 'active') continue;
    for (const i of l.installments) {
      if (i.paidAt) continue;
      out.push({
        uid: i.id,
        title: l.provider,
        date: i.dueDate,
        amount: i.amount,
        description: `${l.provider}${l.label ? ` (${l.label})` : ''}, payment ${i.index} of ${l.installments.length}. From Baon.`
      });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Hand the .ics to the phone. On iPhone Safari a download asks to View or Download;
 * View shows the events with Add All. The share sheet is the fallback.
 */
export async function addToCalendar(events: DueEvent[], name: string, via: 'file' | 'share' = 'file') {
  const ics = buildIcs(events);
  const file = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  if (via === 'share') return shareOrDownload(ics, file, 'text/calendar');
  download(ics, file, 'text/calendar');
  return 'downloaded' as const;
}
