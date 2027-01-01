import { Link } from 'react-router-dom';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { Sheet } from '../../components/ui/Sheet';
import { fmtDate } from '../../lib/dates';

const INTERVAL_WORD: Record<string, string> = {
  daily: 'daily',
  weekly: 'weekly',
  biweekly: 'every-two-weeks',
  monthly: 'monthly',
  irregular: 'usual'
};

function Step({ n, children, amount, sign }: { n: number; children: React.ReactNode; amount?: number; sign?: '+' | '−' | '=' }) {
  return (
    <li className="flex items-start gap-3 py-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[0.8125rem] font-bold text-ink-2" aria-hidden="true">
        {n}
      </span>
      <span className="flex-1 text-[0.9375rem]">{children}</span>
      {amount !== undefined && (
        <span className="num shrink-0 text-[1.0625rem]">
          {sign && sign !== '=' && <span aria-hidden="true">{sign}</span>}
          <Amount value={Math.abs(amount)} whole />
        </span>
      )}
    </li>
  );
}

export function SafeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { d, data } = useData();
  const close = useUI((s) => s.setSafeSheet);
  if (!open) return null;
  const s = d.safe;
  const interval = data.incomeProfile.usualInterval ?? 'weekly';
  let n = 0;
  return (
    <Sheet open={open} onClose={onClose} title="How safe to spend is worked out">
      <p className="text-ink-2">Baon starts with the money you can actually use, sets aside what's coming, then spreads the rest over the days until your next allowance.</p>
      <ol className="mt-2 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
        <Step n={++n} amount={s.base}>
          You have <Amount value={s.spendable} whole /> spendable now
          {s.spentToday > 0 && (
            <>
              , plus the <Amount value={s.spentToday} whole /> you already spent today
            </>
          )}
          . Money in For bills and goals isn't counted.
        </Step>
        {s.setAsideTotal > 0 && (
          <Step n={++n} amount={s.setAsideTotal} sign="−">
            {s.setAsideAll ? (
              <>Set aside for payments coming up that aren't in For bills yet.</>
            ) : (
              <>
                Set aside for bills: <Amount value={s.setAsidePerDay} whole /> a day for {s.days} {s.days === 1 ? 'day' : 'days'}, so payments are covered on time.
              </>
            )}
          </Step>
        )}
        {s.upcomingRecurring > 0 && (
          <Step n={++n} amount={s.upcomingRecurring} sign="−">
            Recurring costs due before your next allowance.
          </Step>
        )}
        {s.essentialsAhead > 0 && (
          <Step n={++n} amount={s.essentialsAhead} sign="−">
            Fare and other daily costs until your next allowance, kept apart.
          </Step>
        )}
        <Step n={++n}>
          {s.late ? (
            <>
              Your allowance looks late
              {s.planned && data.incomeProfile.nextDate ? `, you expected it ${fmtDate(data.incomeProfile.nextDate, 'EEE d MMM')}` : s.lastIncome ? `, last received ${fmtDate(s.lastIncome, 'EEE d MMM')}` : ''}. Until you log it, your money is spread over {s.days} {s.days === 1 ? 'day' : 'days'} so it lasts.
            </>
          ) : s.planned && data.incomeProfile.nextDate ? (
            <>
              {s.days} {s.days === 1 ? 'day' : 'days'} until {fmtDate(data.incomeProfile.nextDate, 'EEE d MMM')}, the date you set for your next allowance.
            </>
          ) : (
            <>
              {s.days} {s.days === 1 ? 'day' : 'days'} until your {INTERVAL_WORD[interval]} allowance
              {s.lastIncome ? `, last received ${fmtDate(s.lastIncome, 'EEE d MMM')}` : ''}.
              {interval === 'irregular' && ' Based on how often money has come in lately.'}
            </>
          )}
        </Step>
        <Step n={++n} amount={s.safeToday} sign="=">
          <span className="font-semibold">Safe to spend today.</span> What's left, spread over {s.days} {s.days === 1 ? 'day' : 'days'} and rounded down.
          {s.spentToday > 0 && (
            <>
              {' '}
              You've spent <Amount value={s.spentToday} whole />, so <Amount value={Math.max(0, s.remainingToday)} whole /> is left.
            </>
          )}
        </Step>
      </ol>
      {s.warning && (
        <p className="mt-3 rounded-2xl bg-surface-2 p-4 text-[0.9375rem]">
          Your spendable money doesn't cover what's coming before your next allowance. Look at the planner for ways to make it work, like paying one bill early or moving money from a goal.
        </p>
      )}
      <p className="mt-3 px-1 text-[0.9375rem] text-ink-2">Spend less today and tomorrow's amount grows. Loan payments and spending from For bills don't count against it.</p>
      <div className="mt-2 flex gap-4 px-1">
        <Link to="/planner" onClick={() => close(false)} className="py-3 font-semibold text-primary-text">
          Open planner
        </Link>
        <Link to="/settings" onClick={() => close(false)} className="py-3 font-semibold text-primary-text">
          Change allowance timing
        </Link>
      </div>
    </Sheet>
  );
}
