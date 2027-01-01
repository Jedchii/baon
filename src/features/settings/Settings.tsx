import { X } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../../app/data';
import { Chip, Field, Group, Page, PageHeader, Row, Segmented, Toggle } from '../../components/ui/ui';
import { updateIncomeProfile, updateSettings } from '../../data/repos/setup';
import type { IncomeInterval } from '../../domain/types';

const INTERVALS: Array<{ value: IncomeInterval; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'irregular', label: 'No fixed time' }
];

function Heading({ children }: { children: string }) {
  return <h2 className="-mb-2 px-1 pt-2 text-[0.8125rem] font-semibold text-ink-2">{children}</h2>;
}

export function Settings() {
  const { data, d, today } = useData();
  const s = data.settings;
  const nextDate = d.safe.planned ? data.incomeProfile.nextDate : undefined;
  const [newSource, setNewSource] = useState('');
  const [name, setName] = useState(s.name ?? '');
  const sources = data.incomeProfile.typicalSources;
  return (
    <Page>
      <PageHeader title="Settings" />

      <Heading>Appearance</Heading>
      <Segmented
        label="Theme"
        value={s.theme}
        onChange={(v) => updateSettings({ theme: v })}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
          { value: 'system', label: 'Match phone' }
        ]}
      />
      <Group>
        <Toggle label="Hide centavos when they're .00" checked={s.hideCentavosWhenZero} onChange={(v) => updateSettings({ hideCentavosWhenZero: v })} />
        <Toggle label="Hide balances" sub="Blurs every amount. Press and hold one to peek." checked={s.hideBalances} onChange={(v) => updateSettings({ hideBalances: v })} />
      </Group>
      <Field
        label="Your first name (for the greeting)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== (s.name ?? '') && updateSettings({ name: name.trim() })}
        autoComplete="given-name"
      />

      <Heading>Money</Heading>
      <Group>
        <Row to="/settings/wallets" chevron title="Wallets" sub="Add, rename, reorder, starting balances" />
        <Row to="/settings/categories" chevron title="Categories" sub="Add, rename, change icons" />
      </Group>

      <Heading>Allowance</Heading>
      <div className="rounded-[20px] bg-surface p-4">
        <p className="mb-2 text-[0.8125rem] font-semibold text-ink-2">Money usually comes in</p>
        <div role="radiogroup" aria-label="Money usually comes in" className="flex flex-wrap gap-2">
          {INTERVALS.map((i) => (
            <Chip key={i.value} selected={data.incomeProfile.usualInterval === i.value} onClick={() => updateIncomeProfile({ usualInterval: i.value })}>
              {i.label}
            </Chip>
          ))}
        </div>
        <div className="mt-4 flex items-end gap-2">
          <Field
            className="min-w-0 flex-1 [&>input]:bg-bg [&>label]:px-0"
            label="Next allowance, if you know the date"
            type="date"
            min={today}
            value={nextDate ?? ''}
            onChange={(e) => updateIncomeProfile({ nextDate: e.target.value || undefined, nextDateSetAt: e.target.value ? new Date().toISOString() : undefined })}
          />
          {nextDate && (
            <button
              type="button"
              onClick={() => updateIncomeProfile({ nextDate: undefined, nextDateSetAt: undefined })}
              className="min-h-12 shrink-0 rounded-xl px-3 font-semibold text-primary-text"
            >
              Clear
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-ink-2">Safe to spend stretches your money until that day. It clears itself once you log the allowance.</p>
        <p className="mt-4 mb-2 text-[0.8125rem] font-semibold text-ink-2">Usual sources (quick picks when you log money in)</p>
        <div className="flex flex-wrap gap-2">
          {sources.map((src) => (
            <Chip key={src} label={`Remove ${src}`} onClick={() => updateIncomeProfile({ typicalSources: sources.filter((x) => x !== src) })}>
              {src}
              <X size={16} className="text-ink-3" aria-hidden="true" />
            </Chip>
          ))}
        </div>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = newSource.trim();
            if (v && !sources.includes(v)) updateIncomeProfile({ typicalSources: [...sources, v] });
            setNewSource('');
          }}
        >
          <input
            aria-label="New source"
            value={newSource}
            onChange={(e) => setNewSource(e.target.value)}
            placeholder="Add a source, like Lola"
            className="min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-bg px-4 outline-none placeholder:text-ink-3"
          />
          <button type="submit" className="min-h-12 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
            Add
          </button>
        </form>
      </div>

      <Heading>Planning and reminders</Heading>
      <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4">
        <div>
          <p className="mb-2 text-[0.8125rem] font-semibold text-ink-2">Week starts on</p>
          <Segmented
            label="Week starts on"
            value={String(s.weekStartsOn) as '0' | '1'}
            onChange={(v) => updateSettings({ weekStartsOn: Number(v) as 0 | 1 })}
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' }
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-[0.8125rem] font-semibold text-ink-2">Plan ahead for</p>
          <Segmented
            label="Planning window"
            value={String(s.planningHorizonDays) as '7' | '14' | '30'}
            onChange={(v) => updateSettings({ planningHorizonDays: Number(v) })}
            options={[
              { value: '7', label: '7 days' },
              { value: '14', label: '14 days' },
              { value: '30', label: '30 days' }
            ]}
          />
        </div>
        <div>
          <p className="mb-2 text-[0.8125rem] font-semibold text-ink-2">Warn me about due dates</p>
          <Segmented
            label="Warn me about due dates"
            value={String(s.reminderLeadDays) as '1' | '3' | '5' | '7'}
            onChange={(v) => updateSettings({ reminderLeadDays: Number(v) })}
            options={[
              { value: '1', label: '1 day' },
              { value: '3', label: '3 days' },
              { value: '5', label: '5 days' },
              { value: '7', label: '7 days' }
            ]}
          />
        </div>
      </div>

      <Heading>Your data</Heading>
      <Group>
        <Row to="/ask-claude" chevron title="Ask Claude about my money" sub="Copy everything into Claude for advice" />
        <Row to="/settings/data" chevron title="Backup and restore" sub="Export, import, CSV, delete all" />
      </Group>

      <p className="px-1 pt-2 text-center text-[0.8125rem] text-ink-3">
        Baon 1.1. Everything stays on this phone. Nothing is sent anywhere unless you share it.
      </p>
    </Page>
  );
}
