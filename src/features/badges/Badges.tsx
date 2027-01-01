import { Lock } from 'lucide-react';
import { useData } from '../../app/data';
import { Icon } from '../../components/ui/Icon';
import { Page, PageHeader } from '../../components/ui/ui';
import { BADGES } from '../../domain/badges';
import { fmtDate, toLocalDate } from '../../lib/dates';

export function Badges() {
  const { data, d } = useData();
  const earned = new Map(data.badges.map((b) => [b.id, b.earnedAt]));
  const streaks = [
    { label: 'Under budget', value: d.underBudget, unit: 'days' },
    { label: 'Logging', value: d.logging, unit: 'days' },
    { label: 'Paid on time', value: d.onTime, unit: 'in a row' }
  ];
  return (
    <Page>
      <PageHeader title="Badges" sub={`${earned.size} of ${BADGES.length} earned`} />
      <section aria-label="Streaks" className="grid grid-cols-3 gap-2">
        {streaks.map((s) => (
          <div key={s.label} className="rounded-[20px] bg-surface p-3">
            <p className="text-[0.8125rem] text-ink-2">{s.label}</p>
            <p className="font-display text-[1.75rem] leading-tight font-extrabold">{s.value}</p>
            <p className="text-[0.8125rem] text-ink-2">{s.value === 0 ? 'Starts today' : s.unit}</p>
          </div>
        ))}
      </section>
      <ul className="grid list-none grid-cols-2 gap-2">
        {BADGES.map((b) => {
          const at = earned.get(b.id);
          return (
            <li key={b.id} className={`flex flex-col items-center gap-2 rounded-[20px] p-4 text-center ${at ? 'bg-surface' : 'border border-dashed border-line'}`}>
              <span
                className={`grid size-14 place-items-center rounded-full ${at ? 'bg-primary-tint text-primary-text' : 'border-2 border-line text-ink-3'}`}
                aria-hidden="true"
              >
                {at ? <Icon name={b.icon} size={26} /> : <Lock size={22} />}
              </span>
              <span className="font-semibold">{b.name}</span>
              <span className="text-[0.8125rem] text-ink-2">{at ? `Earned ${fmtDate(toLocalDate(new Date(at)), 'd MMM yyyy')}` : b.hint}</span>
            </li>
          );
        })}
      </ul>
      <p className="px-1 text-center text-[0.875rem] text-ink-2">Missed a day? No problem. A new streak starts the next time.</p>
    </Page>
  );
}
