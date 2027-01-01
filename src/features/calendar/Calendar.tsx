import { AlertCircle, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { Sheet } from '../../components/ui/Sheet';
import { Button, DateTile, Group, Page, Row, Segmented } from '../../components/ui/ui';
import { updateSettings } from '../../data/repos/setup';
import { incomeOf, spendingOf } from '../../domain/balances';
import { amountDueNow, isOverdue } from '../../domain/loans';
import { occurrenceOf, occurrences } from '../../domain/recurring';
import { utangRemaining } from '../../domain/utang';
import { addDays, addMonths, endOfMonth, fmtDate, startOfMonth, startOfWeek } from '../../lib/dates';
import { TxRow } from '../shared/TxRow';

interface DueItem {
  key: string;
  title: string;
  amount: number;
  overdue: boolean;
  to: string;
  sub: string;
}

function useDueByDay(from: string, to: string) {
  const { data, today } = useData();
  return useMemo(() => {
    const m = new Map<string, DueItem[]>();
    const add = (date: string, item: DueItem) => m.set(date, [...(m.get(date) ?? []), item]);
    for (const l of data.loans) {
      if (l.status !== 'active') continue;
      for (const i of l.installments) {
        if (i.paidAt || i.dueDate < from || i.dueDate > to) continue;
        add(i.dueDate, {
          key: i.id,
          title: l.provider,
          amount: amountDueNow(l, i, today),
          overdue: isOverdue(i, today),
          to: `/loans/${l.id}`,
          sub: l.installments.length > 1 ? `Payment ${i.index} of ${l.installments.length}` : 'Pay in full'
        });
      }
    }
    for (const r of data.recurring) {
      if (!r.active || r.frequency === 'daily' || r.frequency === 'weekdays') continue;
      for (const dt of occurrences(r, from, to)) {
        const paid = data.transactions.some((t) => t.recurringId === r.id && occurrenceOf(t) === dt) || data.recurringSkips.some((s) => s.recurringId === r.id && s.date === dt);
        if (!paid && dt >= today) add(dt, { key: r.id + dt, title: r.name, amount: r.amount, overdue: false, to: '/recurring', sub: 'Recurring' });
      }
    }
    for (const u of data.utang) {
      if (u.status !== 'open' || u.direction !== 'i_owe' || !u.dueDate || u.dueDate < from || u.dueDate > to) continue;
      add(u.dueDate, { key: u.id, title: u.person, amount: utangRemaining(u), overdue: u.dueDate < today, to: '/utang', sub: 'You owe' });
    }
    return m;
  }, [data, from, to, today]);
}

export function Calendar() {
  const { data, today } = useData();
  const open = useUI((s) => s.openQuickLog);
  const [month, setMonth] = useState(startOfMonth(today));
  const [day, setDay] = useState<string | null>(null);
  const heat = !!data.settings.calendarHeatmap;
  const ws = data.settings.weekStartsOn;
  const touch = useRef<number | null>(null);

  const gridStart = startOfWeek(month, ws);
  const monthEnd = endOfMonth(month);
  const days: string[] = [];
  for (let d = gridStart; d <= monthEnd || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d);

  const byDay = useMemo(() => {
    const m = new Map<string, { out: number; in: number; n: number }>();
    for (const t of data.transactions) {
      if (t.date < gridStart || t.date > days[days.length - 1]) continue;
      const v = m.get(t.date) ?? { out: 0, in: 0, n: 0 };
      v.out += spendingOf(t);
      v.in += incomeOf(t);
      v.n += 1;
      m.set(t.date, v);
    }
    return m;
  }, [data.transactions, gridStart, days]);
  const due = useDueByDay(gridStart, days[days.length - 1]);
  const maxOut = Math.max(1, ...[...byDay.values()].map((v) => v.out));

  const weekdayNames = Array.from({ length: 7 }, (_, i) => fmtDate(addDays(gridStart, i), 'EEEEE'));
  const monthTotals = [...byDay.entries()].filter(([k]) => k >= month && k <= monthEnd).reduce((s, [, v]) => ({ out: s.out + v.out, in: s.in + v.in }), { out: 0, in: 0 });

  const dayTx = day ? data.transactions.filter((t) => t.date === day).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) : [];
  const dayDue = day ? due.get(day) ?? [] : [];
  const dayTot = day ? byDay.get(day) ?? { out: 0, in: 0, n: 0 } : { out: 0, in: 0, n: 0 };

  return (
    <Page>
      <header className="flex items-center justify-between pt-2">
        <h1 className="font-display text-[1.875rem] leading-tight font-extrabold tracking-[-0.02em]">{fmtDate(month, 'MMMM yyyy')}</h1>
        <div className="flex items-center gap-1">
          {month !== startOfMonth(today) && (
            <button type="button" onClick={() => setMonth(startOfMonth(today))} className="min-h-11 rounded-xl px-3 font-semibold text-primary-text">
              Today
            </button>
          )}
          <button type="button" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))} className="grid size-11 place-items-center rounded-full bg-surface">
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))} className="grid size-11 place-items-center rounded-full bg-surface">
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="flex gap-6 px-1">
        <div>
          <p className="text-[0.8125rem] text-ink-2">Spent</p>
          <p className="num text-[1.0625rem]">
            <Amount value={monthTotals.out} />
          </p>
        </div>
        <div>
          <p className="text-[0.8125rem] text-ink-2">Received</p>
          <p className="num text-[1.0625rem] text-income-text">
            <Amount value={monthTotals.in} />
          </p>
        </div>
      </div>

      <section
        aria-label={`Calendar for ${fmtDate(month, 'MMMM yyyy')}`}
        className="rounded-[20px] bg-surface p-3"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          if (Math.abs(dx) > 60) setMonth(addMonths(month, dx < 0 ? 1 : -1));
          touch.current = null;
        }}
      >
        <div className="mb-1 grid grid-cols-7 text-center text-[0.8125rem] font-semibold text-ink-3" aria-hidden="true">
          {weekdayNames.map((w, i) => (
            <span key={i} className="py-1">
              {w}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {days.map((d) => {
            const inMonth = d >= month && d <= monthEnd;
            const v = byDay.get(d);
            const dues = due.get(d) ?? [];
            const overdue = dues.some((x) => x.overdue);
            const isToday = d === today;
            const shade = heat && v?.out ? 0.12 + 0.6 * (v.out / maxOut) : 0;
            const parts = [
              fmtDate(d, 'EEEE d MMMM'),
              v?.out ? 'spending' : '',
              v?.in ? 'money in' : '',
              dues.length ? (overdue ? 'overdue payment' : 'payment due') : ''
            ].filter(Boolean);
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDay(d)}
                aria-label={parts.join(', ')}
                aria-current={isToday ? 'date' : undefined}
                className={`relative flex min-h-[52px] flex-col items-center justify-start gap-1 rounded-xl pt-1.5 ${inMonth ? '' : 'opacity-35'}`}
                style={shade ? { background: `color-mix(in srgb, var(--primary) ${Math.round(shade * 100)}%, transparent)` } : undefined}
              >
                <span
                  className={`grid size-7 place-items-center rounded-full text-[0.9375rem] font-semibold tabular-nums ${isToday ? 'bg-ink-fill text-on-ink-fill' : ''}`}
                >
                  {Number(d.slice(8))}
                </span>
                <span className="flex h-1.5 gap-[3px]" aria-hidden="true">
                  {!!v?.out && <span className="size-1.5 rounded-full bg-primary" />}
                  {!!v?.in && <span className="size-1.5 rounded-full bg-income" />}
                  {dues.length > 0 && <span className={`size-1.5 rounded-[2px] ${overdue ? 'bg-danger' : 'bg-bills'}`} />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[0.8125rem] text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
          Spent
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-income" aria-hidden="true" />
          Money in
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-bills" aria-hidden="true" />
          Due
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px] bg-danger" aria-hidden="true" />
          Overdue
        </span>
      </div>

      <Segmented
        label="Calendar view"
        value={heat ? 'heat' : 'dots'}
        options={[
          { value: 'dots', label: 'Dots' },
          { value: 'heat', label: 'Shade by spending' }
        ]}
        onChange={(v) => updateSettings({ calendarHeatmap: v === 'heat' })}
      />

      <Link to="/history" className="self-start px-1 py-2 font-semibold text-primary-text">
        Search all entries
      </Link>

      <Sheet open={!!day} onClose={() => setDay(null)} title={day ? fmtDate(day, 'EEEE, d MMMM') : ''}>
        {day && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-2 rounded-[20px] bg-surface p-4">
              <div>
                <p className="text-[0.8125rem] text-ink-2">In</p>
                <p className="num text-income-text">
                  <Amount value={dayTot.in} />
                </p>
              </div>
              <div>
                <p className="text-[0.8125rem] text-ink-2">Out</p>
                <p className="num">
                  <Amount value={dayTot.out} />
                </p>
              </div>
              <div>
                <p className="text-[0.8125rem] text-ink-2">Net</p>
                <p className="num">
                  <Amount value={dayTot.in - dayTot.out} signed />
                </p>
              </div>
            </div>
            {dayDue.length > 0 && (
              <Group label="Due this day">
                {dayDue.map((x) => (
                  <Row
                    key={x.key}
                    to={x.to}
                    leading={<DateTile weekday={fmtDate(day, 'EEE')} day={fmtDate(day, 'd')} tone={x.overdue ? 'danger' : 'coral'} />}
                    title={x.title}
                    sub={
                      x.overdue ? (
                        <span className="flex items-center gap-1 text-danger-text">
                          <AlertCircle size={13} aria-hidden="true" />
                          Overdue
                        </span>
                      ) : (
                        x.sub
                      )
                    }
                    trailing={
                      <span className="num">
                        <Amount value={x.amount} />
                      </span>
                    }
                    chevron
                  />
                ))}
              </Group>
            )}
            {dayTx.length > 0 ? (
              <ul className="m-0 list-none overflow-hidden rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
                {dayTx.map((t) => (
                  <TxRow key={t.id} t={t} />
                ))}
              </ul>
            ) : (
              <p className="px-1 text-ink-2">Nothing logged this day.</p>
            )}
            <Button
              block
              onClick={() => {
                const dd = day;
                setDay(null);
                open({ date: dd });
              }}
            >
              <Plus size={20} aria-hidden="true" />
              Add entry for this day
            </Button>
          </div>
        )}
      </Sheet>
    </Page>
  );
}
