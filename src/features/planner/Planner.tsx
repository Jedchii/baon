import { AlertCircle, ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { ArtCalendar } from '../../components/ui/Art';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, DateTile, EmptyState, MoneyField, Page, PageHeader, Progress, Segmented, Swatch } from '../../components/ui/ui';
import { updateSettings } from '../../data/repos/setup';
import { addTransaction } from '../../data/repos/transactions';
import { daysBetween, fmtDate } from '../../lib/dates';
import { centsToInput, parseMoneyInput } from '../../lib/money';
import { obligationLink } from '../home/Home';

export function MoveToBillsSheet({ open, onClose, suggested }: { open: boolean; onClose: () => void; suggested: number }) {
  const { d, data, today, activeWallets } = useData();
  const toast = useUI((s) => s.toast);
  const potId = d.totals.billsPotId;
  const sources = activeWallets.filter((w) => w.kind !== 'bills_pot');
  const richest = [...sources].sort((a, b) => (d.totals.balances.get(b.id) ?? 0) - (d.totals.balances.get(a.id) ?? 0))[0];
  const [walletId, setWalletId] = useState(data.settings.lastUsedWalletId && sources.some((w) => w.id === data.settings.lastUsedWalletId) ? data.settings.lastUsedWalletId : richest?.id);
  const [amount, setAmount] = useState(suggested > 0 ? centsToInput(suggested) : '');
  const [err, setErr] = useState('');
  if (!open || !potId) return null;
  const cents = parseMoneyInput(amount) ?? 0;
  const bal = d.totals.balances.get(walletId ?? '') ?? 0;
  const move = async () => {
    if (cents <= 0) return setErr("Amount can't be zero");
    if (!walletId) return setErr('Pick a wallet');
    const { undo } = await addTransaction({ type: 'transfer', amount: cents, walletId, toWalletId: potId, date: today, note: 'Set aside for bills' });
    onClose();
    toast('Moved to For bills', async () => {
      await undo();
      toast('Undone');
    });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Move to For bills"
      footer={
        <Button block onClick={move}>
          <span>
            Move <Amount value={cents} />
          </span>
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-ink-2">Money in For bills is locked for loans and bills, so it doesn't count as spendable.</p>
        <MoneyField label="Amount" value={amount} onChange={(v) => (setAmount(v), setErr(''))} error={err} autoFocus />
        {suggested > 0 && (
          <div className="flex flex-wrap gap-2">
            <Chip selected={cents === suggested} onClick={() => setAmount(centsToInput(suggested))}>
              Suggested <Amount value={suggested} />
            </Chip>
            {d.plan.setAsidePerDay > 0 && d.plan.setAsidePerDay !== suggested && (
              <Chip selected={cents === d.plan.setAsidePerDay} onClick={() => setAmount(centsToInput(d.plan.setAsidePerDay))}>
                Today's share <Amount value={d.plan.setAsidePerDay} />
              </Chip>
            )}
          </div>
        )}
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">From</p>
          <div role="group" aria-label="From wallet" className="flex flex-wrap gap-2">
            {sources.map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name} <Amount value={d.totals.balances.get(w.id) ?? 0} whole className="font-normal opacity-70" />
              </Chip>
            ))}
          </div>
          {cents > bal && <p className="mt-2 px-1 text-[0.875rem] text-danger-text">That's more than this wallet has.</p>}
        </div>
      </div>
    </Sheet>
  );
}

export function Planner() {
  const { d, data, today } = useData();
  const [move, setMove] = useState(false);
  const p = d.plan;
  const inc = d.income;
  const t = d.totals;
  const suggested = p.canCoverNow ? p.unfunded : Math.min(p.unfunded, p.setAsidePerDay);
  const free = Math.max(0, t.spendable);
  const stack = [
    { label: 'Loans and bills', v: Math.max(0, t.billsPot), cls: 'bg-bills' },
    { label: 'Goals', v: t.goalReserve, cls: 'bg-goal' },
    { label: 'Free to spend', v: free, cls: 'bg-income' }
  ];
  const stackTotal = stack.reduce((s, x) => s + x.v, 0);

  return (
    <Page>
      <PageHeader title="Planner" sub="What to set aside so every payment is covered on time." />

      <section aria-label="Status" className="rounded-[20px] bg-surface p-4">
        {p.status === 'clear' ? (
          <>
            <p className="flex items-center gap-2 font-display text-[1.25rem] font-bold">
              <Check size={20} className="text-income-text" aria-hidden="true" />
              {p.obligations.length ? 'Everything is covered' : 'Nothing due soon'}
            </p>
            <p className="mt-1 text-ink-2">
              {p.obligations.length
                ? 'For bills already holds enough for what is due in the next ' + data.settings.planningHorizonDays + ' days.'
                : `No loans, bills or utang due in the next ${data.settings.planningHorizonDays} days.`}
            </p>
          </>
        ) : (
          <>
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[0.8125rem] font-semibold ${p.status === 'tight' ? 'bg-danger-tint text-danger-text' : 'bg-income-tint text-income-text'}`}
            >
              {p.status === 'tight' ? <AlertCircle size={13} aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
              {p.status === 'tight' ? 'Tight' : 'On track'}
            </span>
            <p className="mt-2 font-display text-[1.375rem] leading-snug font-bold">
              Set aside <Amount value={p.setAsidePerDay} whole /> a day{p.setAsideUntil ? ` until ${fmtDate(p.setAsideUntil, 'd MMM')}` : ''}
            </p>
            <p className="mt-1 text-ink-2">
              <Amount value={p.unfunded} /> more is needed in For bills.
              {p.status === 'tight' && inc.hasHistory && (
                <>
                  {' '}
                  That's about <Amount value={p.dailyShortfall} whole /> a day more than what usually comes in after daily costs.
                </>
              )}
            </p>
          </>
        )}
        {p.unfunded > 0 && (
          <Button block className="mt-4" onClick={() => setMove(true)}>
            {p.canCoverNow ? (
              <span>
                Move <Amount value={p.unfunded} /> to For bills now
              </span>
            ) : (
              'Move money to For bills'
            )}
          </Button>
        )}
        {p.status === 'tight' && (
          <ul className="mt-4 flex list-none flex-col gap-2 border-t border-line pt-3 text-[0.9375rem]">
            <li className="flex gap-2">
              <ArrowRight size={16} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />
              Spend a little less each day until the next due date.
            </li>
            {t.goalReserve > 0 && (
              <li className="flex gap-2">
                <ArrowRight size={16} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />
                <span>
                  Take some from a goal for now. <Link to="/goals" className="font-semibold text-primary-text">Open goals</Link>
                </span>
              </li>
            )}
            <li className="flex gap-2">
              <ArrowRight size={16} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />
              Pay early with what you have to avoid a late fee.
            </li>
            <li className="flex gap-2">
              <ArrowRight size={16} className="mt-1 shrink-0 text-ink-3" aria-hidden="true" />
              Ask the provider about moving the due date.
            </li>
          </ul>
        )}
      </section>

      <section aria-label="Income lately" className="rounded-[20px] bg-surface p-4">
        <p className="text-[0.8125rem] font-semibold text-ink-2">Money coming in lately</p>
        {inc.hasHistory ? (
          <>
            <p className="mt-1 font-display text-[1.25rem] font-bold">
              About <Amount value={inc.perWeek} whole /> a week
            </p>
            <div className="mt-3 flex h-14 items-end gap-2" role="img" aria-label={`Last four weeks: ${inc.weeks.map((w) => Math.round(w / 100)).join(', ')} pesos`}>
              {inc.weeks.map((w, i) => {
                const max = Math.max(1, ...inc.weeks);
                return (
                  <span key={i} className="flex flex-1 flex-col items-center gap-1">
                    <span className={`w-full rounded-[4px] ${i === 3 ? 'bg-income' : 'bg-surface-2'}`} style={{ height: Math.max(4, (w / max) * 40) }} />
                    <span className="text-[0.75rem] text-ink-3">{i === 3 ? 'This wk' : `${3 - i} wk ago`}</span>
                  </span>
                );
              })}
            </div>
            {inc.early && <p className="mt-2 text-[0.875rem] text-ink-2">Early estimate. It gets better as you log more.</p>}
            {inc.slowWeek && <p className="mt-2 text-[0.875rem] text-ink-2">Slow week so far. The plan already accounts for it.</p>}
          </>
        ) : (
          <p className="mt-1 text-ink-2">Log money you receive and Baon learns how much usually comes in.</p>
        )}
      </section>

      <section aria-labelledby="ob-h">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 id="ob-h" className="font-display text-[1.0625rem] font-bold">
            Due until {fmtDate(p.horizonEnd, 'd MMM')}
          </h2>
        </div>
        {p.obligations.length ? (
          <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
            {p.obligations.map((o) => {
              const n = daysBetween(today, o.dueDate);
              return (
                <li key={o.key}>
                  <Link to={obligationLink(o)} className="flex min-h-16 items-center gap-3 py-3">
                    <DateTile weekday={fmtDate(o.dueDate, 'EEE')} day={fmtDate(o.dueDate, 'd')} tone={o.overdue ? 'danger' : n <= 3 ? 'coral' : 'neutral'} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">{o.title}</span>
                        <span className="num">
                          <Amount value={o.amount} />
                        </span>
                      </span>
                      <span className="mt-1.5 block">
                        <Progress value={(o.ready / o.amount) * 100} tone={o.ready >= o.amount ? 'income' : 'bills'} label={`${o.title} funded`} />
                      </span>
                      <span className={`mt-1 flex items-center gap-1 text-[0.8125rem] ${o.overdue ? 'font-semibold text-danger-text' : 'text-ink-2'}`}>
                        {o.overdue && <AlertCircle size={13} aria-hidden="true" />}
                        {o.overdue ? 'Overdue. ' : ''}
                        {o.ready >= o.amount ? (
                          'Ready'
                        ) : (
                          <>
                            <Amount value={o.ready} /> of <Amount value={o.amount} /> ready
                          </>
                        )}
                        , {o.subtitle.toLowerCase()}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState art={<ArtCalendar />} title="Nothing due" body="Add a loan, a recurring bill or an utang with a due date, and it shows up here." />
        )}
      </section>

      <section aria-labelledby="stack-h" className="rounded-[20px] bg-surface p-4">
        <h2 id="stack-h" className="font-display text-[1.0625rem] font-bold">
          Where your money is going first
        </h2>
        <p className="mt-1 text-[0.875rem] text-ink-2">1. Overdue and loans, 2. Recurring bills, 3. Savings goals, 4. Free to spend.</p>
        {stackTotal > 0 && (
          <div className="mt-3 flex h-3 gap-[3px]" role="img" aria-label={stack.map((s) => `${s.label} ${Math.round((s.v / stackTotal) * 100)} percent`).join(', ')}>
            {stack
              .filter((s) => s.v > 0)
              .map((s) => (
                <span key={s.label} className={`rounded-[3px] ${s.cls}`} style={{ flex: `${s.v} 1 0` }} />
              ))}
          </div>
        )}
        <ul className="mt-3 flex list-none flex-col gap-2">
          {stack.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <span className={`size-3 rounded-[3px] ${s.cls}`} aria-hidden="true" />
              <span className="flex-1">{s.label}</span>
              <span className="num">
                <Amount value={s.v} />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Planning window">
        <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Plan ahead for</p>
        <Segmented
          label="Planning window"
          value={String(data.settings.planningHorizonDays) as '7' | '14' | '30'}
          onChange={(v) => updateSettings({ planningHorizonDays: Number(v) })}
          options={[
            { value: '7', label: '7 days' },
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' }
          ]}
        />
        <p className="mt-2 px-1 text-[0.8125rem] text-ink-2">It always reaches at least the next loan due date.</p>
      </section>

      <MoveToBillsSheet open={move} onClose={() => setMove(false)} suggested={suggested} />
    </Page>
  );
}
