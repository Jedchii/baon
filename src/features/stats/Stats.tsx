import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useData } from '../../app/data';
import { withUndo } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { DONUT_COLORS, Donut, InOutBars, LineChart } from '../../components/charts/Charts';
import { Icon } from '../../components/ui/Icon';
import { Page, Segmented } from '../../components/ui/ui';
import { dismissTip } from '../../data/repos/setup';
import { balanceSeries, biggestExpenses, buckets, comparisonRange, pctChange, periodRange, rangeLabel, shiftAnchor, spendingByCategory, totalsFor, type Period } from '../../domain/stats';
import { fmtDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { TxRow } from '../shared/TxRow';

function Change({ now, before, goodWhenUp }: { now: number; before: number; goodWhenUp: boolean }) {
  const pct = pctChange(now, before);
  if (pct === null || pct === 0) return <span className="text-[0.8125rem] text-ink-3">{pct === 0 ? 'Same as before' : 'Nothing to compare'}</span>;
  const up = pct > 0;
  const good = up === goodWhenUp;
  return (
    <span className={`flex items-center gap-0.5 text-[0.8125rem] font-semibold ${good ? 'text-income-text' : 'text-ink-2'}`}>
      {up ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />}
      {Math.abs(pct)}%<span className="sr-only">{up ? ' more' : ' less'} than the period before</span>
    </span>
  );
}

function NetChange({ now, before }: { now: { net: number }; before: { net: number; income: number; spending: number } }) {
  if (before.income === 0 && before.spending === 0) return <span className="text-[0.8125rem] text-ink-3">Nothing to compare</span>;
  const diff = now.net - before.net;
  if (diff === 0) return <span className="text-[0.8125rem] text-ink-3">Same as before</span>;
  const up = diff > 0;
  return (
    <span className={`flex items-center gap-0.5 text-[0.8125rem] font-semibold ${up ? 'text-income-text' : 'text-ink-2'}`}>
      {up ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />}
      <Amount value={Math.abs(diff)} whole />
      <span className="sr-only">{up ? ' more' : ' less'} than the period before</span>
    </span>
  );
}

export function Stats() {
  const { data, today, d, activeWallets } = useData();
  const nav = useNavigate();
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState(today);
  const ws = data.settings.weekStartsOn;
  const hidden = data.settings.hideBalances;
  const r = periodRange(period, anchor, ws);
  const prev = comparisonRange(period, r, today, ws);
  // Entries dated ahead count once their day comes.
  const txs = useMemo(() => data.transactions.filter((t) => t.date <= today), [data.transactions, today]);
  const now = totalsFor(txs, r);
  const before = totalsFor(txs, prev);
  const bars = useMemo(() => buckets(period, r, txs, today), [period, r.from, r.to, txs, today]);
  const cats = spendingByCategory(txs, r, data.categories);
  const catTotal = cats.reduce((s, c) => s + c.amount, 0);
  const top = cats.slice(0, 5);
  const rest = cats.slice(5).reduce((s, c) => s + c.amount, 0);
  const slices = [...top.map((c, i) => ({ value: c.amount, color: DONUT_COLORS[i] })), ...(rest ? [{ value: rest, color: DONUT_COLORS[5] }] : [])];
  const series = useMemo(() => balanceSeries(activeWallets, txs, r, today), [activeWallets, txs, r.from, r.to, today]);
  const big = biggestExpenses(txs, r, 5);
  const isCurrent = today >= r.from && today <= r.to;

  return (
    <Page>
      <header className="pt-2">
        <h1 className="font-display text-[1.875rem] leading-tight font-extrabold tracking-[-0.02em]">Stats</h1>
      </header>
      <Segmented
        label="Period"
        value={period}
        onChange={(p) => {
          setPeriod(p);
          setAnchor(today);
        }}
        options={[
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
          { value: 'year', label: 'Year' }
        ]}
      />
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous period" onClick={() => setAnchor(shiftAnchor(period, anchor, -1))} className="grid size-11 place-items-center rounded-full bg-surface">
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <p className="font-semibold" aria-live="polite">
          {rangeLabel(period, r, today)}
        </p>
        <button
          type="button"
          aria-label="Next period"
          disabled={isCurrent}
          onClick={() => setAnchor(shiftAnchor(period, anchor, 1))}
          className="grid size-11 place-items-center rounded-full bg-surface disabled:opacity-30"
        >
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      </div>

      <section aria-label="Summary" className="grid grid-cols-3 gap-2 rounded-[20px] bg-surface p-4">
        <div>
          <p className="text-[0.8125rem] text-ink-2">Money in</p>
          <p className="num text-[1.0625rem] text-income-text">
            <Amount value={now.income} whole />
          </p>
          <Change now={now.income} before={before.income} goodWhenUp />
        </div>
        <div>
          <p className="text-[0.8125rem] text-ink-2">Spent</p>
          <p className="num text-[1.0625rem]">
            <Amount value={now.spending} whole />
          </p>
          <Change now={now.spending} before={before.spending} goodWhenUp={false} />
        </div>
        <div>
          <p className="text-[0.8125rem] text-ink-2">Kept</p>
          <p className="num text-[1.0625rem]">
            <Amount value={now.net} whole signed />
          </p>
          <NetChange now={now} before={before} />
        </div>
      </section>

      <section aria-labelledby="io-h" className="rounded-[20px] bg-surface p-4">
        <h2 id="io-h" className="mb-3 font-display text-[1.0625rem] font-bold">
          In and out
        </h2>
        <InOutBars buckets={bars} />
      </section>

      <section aria-labelledby="cat-h" className="rounded-[20px] bg-surface p-4">
        <h2 id="cat-h" className="mb-3 font-display text-[1.0625rem] font-bold">
          Spending by category
        </h2>
        {cats.length ? (
          <>
            <div className="flex items-center gap-4">
              <Donut parts={slices} label={cats.map((c) => (hidden ? c.name : `${c.name} ${formatMoney(c.amount, { whole: true })}`)).join(', ')} />
              <div className="min-w-0">
                <p className="text-[0.8125rem] text-ink-2">Most went to</p>
                <p className="font-display text-[1.25rem] font-bold">{cats[0].name}</p>
                <p className="text-ink-2">
                  <Amount value={cats[0].amount} whole />, {Math.round((cats[0].amount / catTotal) * 100)}% of spending
                </p>
              </div>
            </div>
            <ul className="mt-3 list-none [&>li+li]:border-t [&>li+li]:border-line">
              {cats.map((c, i) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => nav(`/history?category=${c.id}&from=${r.from}&to=${r.to}`)}
                    className="flex min-h-12 w-full items-center gap-3 text-left"
                  >
                    <span className="size-3 shrink-0 rounded-[3px]" style={{ background: DONUT_COLORS[Math.min(i, 5)] }} aria-hidden="true" />
                    <span className="flex-1 font-semibold">{c.name}</span>
                    <span className="text-[0.8125rem] text-ink-3">{Math.round((c.amount / catTotal) * 100)}%</span>
                    <span className="num w-24 text-right">
                      <Amount value={c.amount} />
                    </span>
                    <ChevronRight size={18} className="text-ink-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-ink-2">No spending in this period.</p>
        )}
      </section>

      <section aria-labelledby="bal-h" className="rounded-[20px] bg-surface p-4">
        <h2 id="bal-h" className="font-display text-[1.0625rem] font-bold">
          Total balance over time
        </h2>
        {series.length > 0 && (
          <p className="mb-2 text-[0.875rem] text-ink-2">
            <Amount value={series[0].total} whole /> on {fmtDate(series[0].date)}, <Amount value={series[series.length - 1].total} whole /> on {fmtDate(series[series.length - 1].date)}
          </p>
        )}
        <LineChart
          points={series}
          label={hidden ? 'Balance over time, amounts hidden' : series.length ? `Balance went from ${formatMoney(series[0].total, { whole: true })} to ${formatMoney(series[series.length - 1].total, { whole: true })}` : 'No data'}
        />
      </section>

      {big.length > 0 && (
        <section aria-labelledby="big-h">
          <h2 id="big-h" className="mb-2 px-1 font-display text-[1.0625rem] font-bold">
            Biggest expenses
          </h2>
          <ul className="m-0 list-none overflow-hidden rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
            {big.map((t) => (
              <TxRow key={t.id} t={t} showDate={fmtDate(t.date)} />
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="tips-h">
        <h2 id="tips-h" className="mb-2 px-1 font-display text-[1.0625rem] font-bold">
          Tips for you
        </h2>
        {d.tips.length ? (
          <ul className="flex list-none flex-col gap-2">
            {d.tips.map((t) => (
              <li key={t.id} className="flex gap-3 rounded-[20px] bg-surface p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-tint text-primary-text" aria-hidden="true">
                  <Icon name={t.icon} size={18} />
                </span>
                <div className="flex-1">
                  <p className="text-[0.9375rem]">{data.settings.hideBalances ? t.text.replace(/₱[\d,.]+/g, '₱•••') : t.text}</p>
                  {t.action && (
                    <Link to={t.action.to} className="mt-1 inline-block py-1.5 font-semibold text-primary-text">
                      {t.action.label}
                    </Link>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Hide this tip for this week"
                  onClick={() => withUndo('Tip hidden for this week', () => dismissTip(`${t.id}:${d.tipWeek}`))}
                  className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center text-ink-3"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-[20px] bg-surface p-4 text-ink-2">Tips show up once you've logged a week or two. They're based on your own spending.</p>
        )}
      </section>
    </Page>
  );
}
