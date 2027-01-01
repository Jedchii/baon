import { AlertCircle, Check, ChevronDown, ChevronRight, Clock, Eye, EyeOff, Flame, Lock, Menu, Share, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../app/data';
import { useUI, withUndo } from '../../app/store';
import { Amount, BigAmount } from '../../components/ui/Amount';
import { ArtNotebook } from '../../components/ui/Art';
import { Ring } from '../../components/ui/Feedback';
import { Icon } from '../../components/ui/Icon';
import { Button, DateTile, Group, Page, Row, SectionHead, Swatch, TextLink } from '../../components/ui/ui';
import { logOccurrence, skipOccurrence } from '../../data/repos/plans';
import { toggleNoSpend, updateSettings } from '../../data/repos/setup';
import type { Obligation } from '../../domain/planner';
import { addDays, daysBetween, fmtDate, relativeDay } from '../../lib/dates';
import { isIosSafari, isStandalone } from '../../lib/share';
import { useOnce } from '../../lib/useOnce';
import { saveBackup } from '../settings/saveBackup';
import { TxRow } from '../shared/TxRow';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
}

export function obligationLink(o: Obligation) {
  return o.kind === 'loan' ? `/loans/${o.refId}` : o.kind === 'utang' ? '/utang' : '/recurring';
}

function dueWords(o: Obligation, today: string) {
  const n = daysBetween(today, o.dueDate);
  if (o.overdue) return n === -1 ? 'is 1 day late' : `is ${-n} days late`;
  if (n === 0) return 'is due today';
  if (n === 1) return 'is due tomorrow';
  return `is due in ${n} days`;
}

function InstallTip() {
  const { data } = useData();
  if (data.settings.installTipSeen || isStandalone() || !isIosSafari()) return null;
  return (
    <section aria-label="Add to Home Screen" className="flex items-start gap-3 rounded-[20px] bg-surface p-4">
      <Share size={20} className="mt-0.5 shrink-0 text-info-text" aria-hidden="true" />
      <p className="flex-1 text-[0.9375rem]">
        <span className="font-semibold">Put Baon on your Home Screen.</span> Tap Share in Safari, then Add to Home Screen. It opens full screen and works offline.
      </p>
      <button type="button" aria-label="Dismiss tip" onClick={() => updateSettings({ installTipSeen: true })} className="-mt-2 -mr-2 grid size-11 place-items-center text-ink-2">
        <X size={18} aria-hidden="true" />
      </button>
    </section>
  );
}

function Alert({ o, more }: { o: Obligation; more: number }) {
  const { today } = useData();
  return (
    <div className="flex flex-col gap-1">
      <Link to={obligationLink(o)} className="flex items-center gap-3 rounded-[20px] bg-surface px-4 py-3">
        <span
          aria-hidden="true"
          className={`flex size-12 shrink-0 flex-col items-center justify-center rounded-xl leading-[1.1] ${o.overdue ? 'bg-danger-tint text-danger-text' : 'bg-primary-tint text-primary-text'}`}
        >
          {o.overdue ? (
            <AlertCircle size={22} />
          ) : (
            <>
              <span className="text-[0.8125rem] font-semibold">{fmtDate(o.dueDate, 'EEE')}</span>
              <span className="font-display text-[1.0625rem] font-bold">{fmtDate(o.dueDate, 'd')}</span>
            </>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {o.overdue && <span className="text-danger-text">Overdue: </span>}
            {o.title} {dueWords(o, today)}
          </span>
          <span className="flex items-center gap-1 text-[0.8125rem] text-ink-2">
            {o.ready >= o.amount ? (
              <>
                <Check size={14} strokeWidth={2.6} className="text-income-text" aria-hidden="true" />
                <Amount value={o.amount} /> is ready in For bills
              </>
            ) : o.ready > 0 ? (
              <>
                <Amount value={o.ready} /> of <Amount value={o.amount} /> ready
              </>
            ) : (
              <>
                <Amount value={o.amount} /> to pay, nothing set aside yet
              </>
            )}
          </span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-ink-3" aria-hidden="true" />
      </Link>
      {more > 0 && (
        <Link to="/planner" className="self-start px-1 py-2 text-[0.9375rem] font-semibold text-primary-text">
          {more === 1 ? '1 more due soon' : `${more} more due soon`}
        </Link>
      )}
    </div>
  );
}

function SafeBlock() {
  const { d, data } = useData();
  const setSafe = useUI((s) => s.setSafeSheet);
  const s = d.safe;
  const left = s.remainingToday;
  const ratio = s.safeToday > 0 ? Math.max(0, left) / s.safeToday : 0;
  const hidden = data.settings.hideBalances;
  return (
    <section aria-label="Safe to spend today" className="rounded-[20px] bg-primary p-5 text-[#1F2233]">
      <button type="button" onClick={() => setSafe(true)} className="flex w-full items-center gap-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Safe to spend today</span>
          {s.safeToday === 0 ? (
            <>
              <span className="mt-0.5 block font-display text-[2.125rem] leading-[1.1] font-extrabold tracking-[-0.02em]">
                <Amount value={0} whole />
              </span>
              <span className="block text-[0.8125rem]">{s.late ? 'Your allowance looks late. Only essentials until it comes.' : 'Money is tight until your next allowance. Only essentials today.'}</span>
            </>
          ) : left >= 0 ? (
            <>
              <span className="mt-0.5 flex items-baseline gap-1.5">
                <span className="font-display text-[2.125rem] leading-[1.1] font-extrabold tracking-[-0.02em]">
                  <Amount value={left} whole />
                </span>
                <span className="font-semibold">left</span>
              </span>
              <span className="block text-[0.8125rem]">
                <Amount value={s.spentToday} whole /> spent of <Amount value={s.safeToday} whole />
              </span>
            </>
          ) : (
            <>
              <span className="mt-0.5 flex items-baseline gap-1.5">
                <span className="font-display text-[2.125rem] leading-[1.1] font-extrabold tracking-[-0.02em]">
                  <Amount value={-left} whole />
                </span>
                <span className="font-semibold">over</span>
              </span>
              <span className="block text-[0.8125rem]">That's okay. Tomorrow's amount adjusts on its own.</span>
            </>
          )}
        </span>
        <Ring value={hidden ? 0 : ratio} />
      </button>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(31,34,51,0.16)] pt-4">
        <FareChips />
        <button type="button" onClick={() => setSafe(true)} className="py-3 font-semibold text-[#1F2233] underline underline-offset-[3px]">
          How it's worked out
        </button>
      </div>
    </section>
  );
}

function FareChips() {
  const { d, today } = useData();
  if (!d.dailyToday.length) return <span />;
  return (
    <div className="flex flex-wrap gap-2">
      {d.dailyToday.slice(0, 2).map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => withUndo(`Logged ${r.name}`, () => logOccurrence(r, today))}
          className="flex min-h-11 items-center gap-2 rounded-xl bg-[#1F2233] px-4 font-semibold text-white"
        >
          <Icon name={r.kind === 'transport' ? 'bus' : 'repeat'} size={18} />
          Log {r.name.toLowerCase()} <Amount value={r.amount} whole />
        </button>
      ))}
    </div>
  );
}

function MoneyCard() {
  const { d, activeWallets, today } = useData();
  const [open, setOpen] = useState(true);
  const t = d.totals;
  const bal = (id: string) => t.balances.get(id) ?? 0;
  const emoney = activeWallets.filter((w) => w.kind === 'emoney');
  const others = activeWallets.filter((w) => w.kind === 'cash' || w.kind === 'bank');
  const pot = activeWallets.find((w) => w.kind === 'bills_pot');
  const bar = activeWallets.map((w) => ({ w, v: Math.max(0, bal(w.id)) })).filter((x) => x.v > 0);
  const barTotal = bar.reduce((s, x) => s + x.v, 0);
  const needed = d.plan.totalNeeded;
  const nextDue = d.plan.obligations.find((o) => o.ready < o.amount);

  return (
    <section aria-labelledby="money-h">
      <SectionHead id="money-h" title="Your money" action={<TextLink to="/settings/wallets">Manage</TextLink>} />
      <div className="rounded-[20px] bg-surface px-4 pt-4">
        {barTotal > 0 && (
          <div
            role="img"
            aria-label={bar.map((x) => `${x.w.name} ${Math.round((x.v / barTotal) * 100)} percent`).join(', ')}
            className="mb-2 flex h-2 gap-[3px]"
          >
            {bar.map((x) => (
              <span key={x.w.id} className="rounded-[3px]" style={{ flex: `${x.v} 1 0`, background: `var(--w-${x.w.color})` }} />
            ))}
          </div>
        )}
        {others.map((w, i) => (
          <div key={w.id} className={`flex min-h-14 items-center gap-3 ${i > 0 ? 'border-t border-line' : ''}`}>
            <Swatch color={w.color} />
            <span className="flex-1 font-semibold">{w.name}</span>
            <span className="num text-[1.0625rem]">
              <Amount value={bal(w.id)} />
            </span>
          </div>
        ))}
        {emoney.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className={`flex min-h-14 w-full items-center gap-3 text-left ${others.length ? 'border-t border-line' : ''}`}
            >
              <span aria-hidden="true" className="flex size-3 shrink-0 gap-[2px]">
                {emoney.slice(0, 2).map((w) => (
                  <span key={w.id} className="flex-1 rounded-[2px]" style={{ background: `var(--w-${w.color})` }} />
                ))}
              </span>
              <span className="flex-1 font-semibold">E-money</span>
              <span className="num text-[1.0625rem]">
                <Amount value={t.emoney} />
              </span>
              <ChevronDown size={18} className={`text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {open && (
              <div className="ml-6">
                {emoney.map((w) => (
                  <div key={w.id} className="flex min-h-11 items-center gap-2.5 border-t border-line pr-[30px]">
                    <Swatch color={w.color} size={8} />
                    <span className="flex-1 text-ink-2">{w.name}</span>
                    <span className="font-semibold">
                      <Amount value={bal(w.id)} />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {pot && (
          <Link to="/planner" className="block border-t border-line py-4">
            <span className="flex items-center gap-3">
              <Swatch color={pot.color} />
              <span className="font-semibold">{pot.name}</span>
              <Lock size={15} className="text-ink-2" aria-label="Locked for bills" role="img" />
              <span className="flex-1" />
              <span className="num text-[1.0625rem]">
                <Amount value={bal(pot.id)} />
              </span>
            </span>
            {needed > 0 && (
              <>
                <span className="mt-2.5 mb-2 ml-6 block h-1.5 overflow-hidden rounded-[3px] bg-surface-2">
                  <span className="block h-full rounded-[3px] bg-bills" style={{ width: `${Math.min(100, (Math.max(0, t.billsPot) / needed) * 100)}%` }} />
                </span>
                <span className="ml-6 block text-[0.8125rem] text-ink-2">
                  {d.plan.unfunded > 0 ? (
                    <>
                      <Amount value={d.plan.unfunded} /> more needed{nextDue ? (nextDue.overdue ? ', one is overdue' : ` by ${nextDue.dueDate === today ? 'today' : fmtDate(nextDue.dueDate)}`) : ''}
                    </>
                  ) : (
                    'Everything due soon is covered'
                  )}
                </span>
              </>
            )}
          </Link>
        )}
      </div>
    </section>
  );
}

function ComingUp() {
  const { d, today } = useData();
  const list = d.plan.obligations.slice(0, 3);
  if (!list.length) return null;
  return (
    <section aria-labelledby="up-h">
      <SectionHead id="up-h" title="Coming up" action={<TextLink to="/planner">Planner</TextLink>} />
      <Group>
        {list.map((o) => {
          const n = daysBetween(today, o.dueDate);
          const tone = o.overdue ? 'danger' : n <= 3 ? 'coral' : 'neutral';
          return (
            <Row
              key={o.key}
              to={obligationLink(o)}
              leading={<DateTile weekday={fmtDate(o.dueDate, 'EEE')} day={fmtDate(o.dueDate, 'd')} tone={tone} />}
              title={o.title}
              sub={
                <span className="flex items-center gap-1">
                  {o.overdue ? (
                    <>
                      <AlertCircle size={13} className="text-danger-text" aria-hidden="true" />
                      <span className="text-danger-text">Overdue</span>, {o.subtitle.toLowerCase()}
                    </>
                  ) : n <= 3 ? (
                    <>
                      <Clock size={13} className="text-primary-text" aria-hidden="true" />
                      {o.subtitle}
                      {o.ready >= o.amount ? ', ready' : ''}
                    </>
                  ) : (
                    <>
                      {o.subtitle}
                      {o.ready >= o.amount ? ', ready' : ''}
                    </>
                  )}
                </span>
              }
              trailing={
                <span className="num text-[1.0625rem]">
                  <Amount value={o.amount} />
                </span>
              }
            />
          );
        })}
      </Group>
    </section>
  );
}

function DidYouPay() {
  const { d, today } = useData();
  const items = d.pendingRecurring.slice(0, 3);
  if (!items.length) return null;
  return (
    <>
      {items.map(({ recurring: r, date }) => (
        <section key={r.id + date} aria-label={`Did you pay ${r.name}?`} className="rounded-[20px] border border-line bg-surface-2 p-4">
          <div className="flex items-start gap-3">
            <Icon name={r.kind === 'subscription' ? 'tv' : r.kind === 'load' ? 'smartphone' : r.kind === 'school' ? 'book-open' : 'repeat'} className="mt-0.5 shrink-0" />
            <div>
              <h2 className="text-[0.9375rem] font-semibold">Did you pay {r.name}?</h2>
              <p className="text-[0.8125rem] text-ink-2">
                <Amount value={r.amount} /> was due {relativeDay(date, today).toLowerCase() === 'today' ? 'today' : relativeDay(date, today).toLowerCase() === 'yesterday' ? 'yesterday' : `on ${fmtDate(date)}`}
              </p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button variant="plain" block onClick={() => withUndo(`Skipped ${r.name}`, () => skipOccurrence(r, date))}>
              Skip this time
            </Button>
            <Button block onClick={() => withUndo(`Logged ${r.name}`, () => logOccurrence(r, date))}>
              I paid it
            </Button>
          </div>
        </section>
      ))}
      {d.pendingRecurring.length > 3 && (
        <Link to="/recurring" className="self-start px-1 font-semibold text-primary-text">
          {d.pendingRecurring.length - 3} more to check
        </Link>
      )}
    </>
  );
}

function BackupReminder() {
  const { d, today } = useData();
  const once = useOnce();
  if (!d.backup.due) return null;
  return (
    <section aria-labelledby="bk-h" className="rounded-[20px] border border-line bg-surface-2 p-4">
      <h2 id="bk-h" className="text-[0.9375rem] font-semibold">
        Save a backup
      </h2>
      <p className="mt-0.5 text-[0.875rem] text-ink-2">
        {d.backup.never ? 'Your entries are only on this phone, with no copy yet.' : `Your last backup was ${d.backup.days} days ago.`} A copy in Files or a chat with yourself keeps them safe.
      </p>
      <div className="mt-3 flex gap-2">
        <Button variant="plain" block onClick={() => updateSettings({ backupLaterUntil: addDays(today, 7) })}>
          Later
        </Button>
        <Button block onClick={() => once(() => saveBackup('share', today))}>
          Save a copy
        </Button>
      </div>
    </section>
  );
}

function UtangSummary() {
  const { d } = useData();
  if (!d.utang.owedToMe && !d.utang.iOwe) return null;
  return (
    <Link to="/utang" className="flex items-center rounded-[20px] bg-surface px-4 py-3">
      <span className="flex-1">
        <span className="block text-[0.8125rem] text-ink-2">Owed to you</span>
        <span className="num block text-[1.0625rem] text-income-text">
          <Amount value={d.utang.owedToMe} />
        </span>
      </span>
      <span className="mx-4 h-9 w-px bg-line" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[0.8125rem] text-ink-2">You owe</span>
        <span className="num block text-[1.0625rem]">
          <Amount value={d.utang.iOwe} />
        </span>
      </span>
      <ChevronRight size={20} className="text-ink-3" aria-hidden="true" />
    </Link>
  );
}

function TodayList() {
  const { data, today, d } = useData();
  const open = useUI((s) => s.openQuickLog);
  const list = data.transactions.filter((t) => t.date === today).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const noSpend = data.noSpendDays.some((n) => n.date === today);
  return (
    <section aria-labelledby="today-h">
      <SectionHead
        id="today-h"
        title="Today"
        action={
          list.length ? (
            <span className="text-ink-2">
              <Amount value={d.safe.spentToday} /> spent
            </span>
          ) : (
            <TextLink to="/history">History</TextLink>
          )
        }
      />
      {list.length ? (
        <>
          <ul className="m-0 list-none overflow-hidden rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
            {list.map((t) => (
              <TxRow key={t.id} t={t} />
            ))}
          </ul>
          <div className="mt-1 flex justify-between px-1 text-[0.8125rem] text-ink-3">
            <span>Swipe left to delete, tap to edit</span>
            <Link to="/history" className="py-2 font-semibold text-primary-text">
              All entries
            </Link>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-surface px-6 py-7 text-center">
          <ArtNotebook />
          <p className="max-w-[30ch] text-ink-2">Nothing logged yet today. Tap + to add your first.</p>
          <div className="mt-1 flex gap-2">
            <Button variant="plain" onClick={() => toggleNoSpend(today)} aria-pressed={noSpend}>
              {noSpend ? (
                <>
                  <Check size={18} aria-hidden="true" /> No spending today
                </>
              ) : (
                'I spent nothing today'
              )}
            </Button>
            <Button onClick={() => open()}>Log money</Button>
          </div>
        </div>
      )}
    </section>
  );
}

export function Home() {
  const { data, d, today } = useData();
  const hidden = data.settings.hideBalances;
  const t = d.totals;
  const name = data.settings.name?.trim();
  const alerts = d.alerts;
  return (
    <Page>
      <header className="flex items-center justify-between gap-3 pt-2">
        <div>
          <p className="text-[0.8125rem] text-ink-2">{fmtDate(today, 'EEEE, d MMMM')}</p>
          <h1 className="font-display text-[1.875rem] leading-tight font-extrabold tracking-[-0.02em]">
            {greeting()}
            {name ? `, ${name}` : ''}
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => updateSettings({ hideBalances: !hidden })}
            aria-pressed={hidden}
            aria-label={hidden ? 'Show balances' : 'Hide balances'}
            className="grid size-11 place-items-center rounded-full border border-line bg-surface"
          >
            {hidden ? <EyeOff size={22} aria-hidden="true" /> : <Eye size={22} aria-hidden="true" />}
          </button>
          <Link
            to="/more"
            aria-label="More: planner, goals, utang, settings"
            className="grid size-11 place-items-center rounded-full bg-ink-fill font-display text-[1.0625rem] font-bold text-on-ink-fill"
          >
            {name ? name[0].toUpperCase() : <Menu size={20} aria-hidden="true" />}
          </Link>
        </div>
      </header>

      <InstallTip />

      <section aria-label="Total balance" className="pt-2">
        <p className="text-[0.8125rem] font-semibold text-ink-2">Total balance</p>
        <p className="mt-0.5">
          <BigAmount value={t.total} />
        </p>
        <div className="mt-3 flex gap-7 border-t border-line pt-3">
          <div>
            <p className="text-[0.8125rem] text-ink-2">Spendable</p>
            <p className="num text-[1.0625rem]">
              <Amount value={t.spendable} />
            </p>
          </div>
          <div>
            <p className="text-[0.8125rem] text-ink-2">Set aside for bills and goals</p>
            <p className="num text-[1.0625rem]">
              <Amount value={t.billsPot + t.goalReserve} />
            </p>
          </div>
        </div>
      </section>

      {alerts.length > 0 && <Alert o={alerts[0]} more={alerts.length - 1} />}
      <SafeBlock />
      <MoneyCard />
      <ComingUp />
      <DidYouPay />
      <UtangSummary />
      <TodayList />
      <BackupReminder />

      <p className="flex flex-wrap items-center justify-center gap-x-2 text-ink-2">
        <Flame size={18} className="text-primary-text" aria-hidden="true" />
        {d.underBudget > 1 ? `${d.underBudget} days under budget` : d.logging > 1 ? `${d.logging} days of logging in a row` : 'A new streak starts today'}
        <Link to="/badges" className="py-3 font-semibold text-primary-text">
          See badges
        </Link>
      </p>
    </Page>
  );
}
