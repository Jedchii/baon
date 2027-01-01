import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../../app/data';
import { withUndo } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { ArtCalendar } from '../../components/ui/Art';
import { Icon } from '../../components/ui/Icon';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, EmptyState, Field, MoneyField, Page, PageHeader, Select, Swatch, Toggle, Well } from '../../components/ui/ui';
import { deleteRecurring, logOccurrence, saveRecurring, skipOccurrence } from '../../data/repos/plans';
import { isDailyKind, logsItself, monthlyCost } from '../../domain/recurring';
import type { Frequency, Recurring as RecurringT, RecurringKind } from '../../domain/types';
import { fmtDate } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { centsToInput, parseMoneyInput } from '../../lib/money';

const KINDS: Array<{ value: RecurringKind; label: string; icon: string }> = [
  { value: 'subscription', label: 'Subscriptions', icon: 'tv' },
  { value: 'load', label: 'Load and data', icon: 'smartphone' },
  { value: 'transport', label: 'Transport', icon: 'bus' },
  { value: 'school', label: 'School', icon: 'book-open' },
  { value: 'other', label: 'Other', icon: 'repeat' }
];

const FREQ: Array<{ value: Frequency; label: string }> = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Every school day (Mon to Fri)' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'custom_days', label: 'Every few days' }
];

export function freqLabel(r: RecurringT) {
  if (r.frequency === 'custom_days') return `Every ${r.interval ?? 1} days`;
  return FREQ.find((f) => f.value === r.frequency)?.label ?? '';
}

function RecurringForm({ existing, onClose }: { existing?: RecurringT; onClose: () => void }) {
  const { data, today, activeWallets, defaultWalletId } = useData();
  const expenseCats = data.categories.filter((c) => c.type === 'expense' && !c.archived);
  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState<RecurringKind>(existing?.kind ?? 'subscription');
  const [amount, setAmount] = useState(existing ? centsToInput(existing.amount) : '');
  const [walletId, setWalletId] = useState(activeWallets.some((w) => w.id === existing?.walletId) ? existing!.walletId : defaultWalletId);
  const guessCat = (k: RecurringKind) =>
    expenseCats.find((c) => (k === 'transport' ? /transport/i : k === 'load' ? /load/i : k === 'school' ? /school/i : /bill/i).test(c.name))?.id ?? expenseCats[0]?.id;
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? guessCat('subscription'));
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'monthly');
  const [interval, setInterval] = useState(String(existing?.interval ?? 3));
  const [startDate, setStartDate] = useState(existing?.startDate ?? today);
  const [autoLog, setAutoLog] = useState(existing?.autoLog ?? false);
  const [active, setActive] = useState(existing?.active ?? true);
  const [err, setErr] = useState<Record<string, string>>({});
  const save = async () => {
    const cents = parseMoneyInput(amount) ?? 0;
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'Give it a name';
    if (cents <= 0) e.amount = "Amount can't be zero";
    setErr(e);
    if (Object.keys(e).length || !walletId || !categoryId) return;
    const r: RecurringT = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      kind,
      amount: cents,
      walletId,
      categoryId,
      frequency,
      interval: frequency === 'custom_days' ? Math.max(1, parseInt(interval, 10) || 1) : undefined,
      startDate,
      autoLog,
      active,
      createdOn: existing?.createdOn ?? today
    };
    onClose();
    await withUndo(existing ? 'Saved' : `${r.name} added`, () => saveRecurring(r));
  };
  const daily = frequency === 'daily' || frequency === 'weekdays';
  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'Add a regular cost'}
      tall
      footer={
        <div className="flex gap-2">
          {existing && (
            <Button
              variant="danger"
              className="w-14 px-0"
              aria-label="Delete"
              onClick={() => {
                onClose();
                void withUndo(`${existing.name} deleted`, () => deleteRecurring(existing.id));
              }}
            >
              <Trash2 size={20} aria-hidden="true" />
            </Button>
          )}
          <Button block onClick={save}>
            {existing ? 'Save' : 'Add'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spotify, GoSURF, jeep fare" error={err.name} />
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Kind</p>
          <div role="group" aria-label="Kind" className="flex flex-wrap gap-2">
            {KINDS.map((k) => (
              <Chip
                key={k.value}
                selected={kind === k.value}
                onClick={() => {
                  setKind(k.value);
                  if (!existing) setCategoryId(guessCat(k.value));
                  if (!existing && k.value === 'transport') setFrequency('weekdays');
                }}
              >
                <Icon name={k.icon} size={18} />
                {k.label}
              </Chip>
            ))}
          </div>
        </div>
        <MoneyField label="Amount each time" value={amount} onChange={setAmount} error={err.amount} />
        <Select label="How often" value={frequency} onChange={setFrequency} options={FREQ} />
        {frequency === 'custom_days' && <Field label="Every how many days?" inputMode="numeric" value={interval} onChange={(e) => setInterval(e.target.value.replace(/\D/g, ''))} />}
        <Field label="Starting" type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Paid from</p>
          <div role="group" aria-label="Paid from" className="flex flex-wrap gap-2">
            {activeWallets.map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name}
              </Chip>
            ))}
          </div>
        </div>
        <Select label="Category" value={categoryId ?? ''} onChange={setCategoryId} options={expenseCats.map((c) => ({ value: c.id, label: c.name }))} />
        <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
          {!daily && <Toggle label="Log it for me" sub="Logs itself on the due date. Off means Baon asks if you paid." checked={autoLog} onChange={setAutoLog} />}
          {daily && (
            <li className="py-3 text-[0.875rem] text-ink-2">Daily costs are kept apart from your safe-to-spend amount. You get a one-tap chip on Home to log them.</li>
          )}
          {existing && <Toggle label="Active" checked={active} onChange={setActive} />}
        </ul>
      </div>
    </Sheet>
  );
}

export function Recurring() {
  const { data, d, today, activeWallets } = useData();
  const [editing, setEditing] = useState<RecurringT | 'new' | null>(null);
  const items = data.recurring;
  const total = items.filter((r) => r.active).reduce((s, r) => s + monthlyCost(r), 0);
  return (
    <Page>
      <PageHeader
        title="Recurring"
        action={
          <button type="button" onClick={() => setEditing('new')} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
            <Plus size={18} aria-hidden="true" />
            Add
          </button>
        }
      />
      {items.length > 0 && (
        <section className="rounded-[20px] bg-surface p-4" aria-label="Monthly total">
          <p className="text-[0.8125rem] text-ink-2">About this much a month</p>
          <p className="num text-[1.75rem]">
            <Amount value={total} />
          </p>
        </section>
      )}
      {d.pendingRecurring.length > 0 && (
        <section aria-labelledby="pend-h">
          <h2 id="pend-h" className="mb-2 px-1 font-display text-[1.0625rem] font-bold">
            Did you pay these?
          </h2>
          <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
            {d.pendingRecurring.map(({ recurring: r, date }) => (
              <li key={r.id + date} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{r.name}</span>
                  <span className="block text-[0.8125rem] text-ink-2">
                    <Amount value={r.amount} />, due {date === today ? 'today' : fmtDate(date)}
                  </span>
                </span>
                <span className="flex gap-2">
                  <Button variant="plain" className="min-h-11 px-3" onClick={() => withUndo(`Skipped ${r.name}`, () => skipOccurrence(r, date))}>
                    Skip
                  </Button>
                  <Button className="min-h-11 px-3" onClick={() => withUndo(`Logged ${r.name}`, () => logOccurrence(r, date))}>
                    Paid
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length === 0 ? (
        <EmptyState
          art={<ArtCalendar />}
          title="No regular costs yet"
          body="Add things you pay again and again, like Spotify, load or fare. Baon plans for them and reminds you."
          action={<Button onClick={() => setEditing('new')}>Add a regular cost</Button>}
        />
      ) : (
        KINDS.map((k) => {
          const group = items.filter((r) => r.kind === k.value);
          if (!group.length) return null;
          return (
            <section key={k.value} aria-labelledby={`k-${k.value}`}>
              <h2 id={`k-${k.value}`} className="mb-2 px-1 font-display text-[1.0625rem] font-bold">
                {k.label}
              </h2>
              <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
                {group.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setEditing(r)} className={`flex min-h-16 w-full items-center gap-3 py-2 text-left ${r.active ? '' : 'opacity-50'}`}>
                      <Well>
                        <Icon name={k.icon} />
                      </Well>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{r.name}</span>
                        <span className="block truncate text-[0.8125rem] text-ink-2">
                          {freqLabel(r)}
                          {!r.active
                            ? ', paused'
                            : !activeWallets.some((w) => w.id === r.walletId)
                              ? ', needs a new wallet'
                              : isDailyKind(r)
                                ? ', daily essential'
                                : logsItself(r, data.wallets)
                                  ? ', logs itself'
                                  : ', asks first'}
                        </span>
                      </span>
                      <span className="num">
                        <Amount value={r.amount} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      {editing && <RecurringForm existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
