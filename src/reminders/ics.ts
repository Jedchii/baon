import { addDays } from '../lib/dates';
import { formatMoney } from '../lib/money';
import type { Centavos, LocalDate } from '../domain/types';

export interface DueEvent {
  uid: string;
  title: string;
  date: LocalDate;
  amount: Centavos;
  description?: string;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const ymd = (d: LocalDate) => d.replace(/-/g, '');

function fold(line: string): string {
  if (line.length <= 74) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 74));
  rest = rest.slice(74);
  while (rest.length) {
    parts.push(' ' + rest.slice(0, 73));
    rest = rest.slice(73);
  }
  return parts.join('\r\n');
}

/**
 * An iCalendar file with all-day events. Each has two alerts:
 * 8:00 the day before, and 8:00 on the due date.
 */
export function buildIcs(events: DueEvent[], stamp = new Date()): string {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Baon//Due dates//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    const amount = formatMoney(e.amount);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@baon.app`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(addDays(e.date, 1))}`,
      `SUMMARY:${esc(`${e.title} due ${amount}`)}`,
      `DESCRIPTION:${esc(e.description ?? `Pay ${amount} for ${e.title}. From Baon.`)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`${e.title} is due tomorrow (${amount})`)}`,
      'TRIGGER:-PT16H',
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`${e.title} is due today (${amount})`)}`,
      'TRIGGER:PT8H',
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
