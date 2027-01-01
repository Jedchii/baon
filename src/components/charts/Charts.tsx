import { useData } from '../../app/data';
import type { Bucket } from '../../domain/stats';
import { formatMoney } from '../../lib/money';

const peso = (c: number) => formatMoney(c, { whole: true });

/** Paired bars: money in (mint) and spending (ink), per bucket. */
export function InOutBars({ buckets }: { buckets: Bucket[] }) {
  const { data } = useData();
  const hidden = data.settings.hideBalances;
  const max = Math.max(1, ...buckets.flatMap((b) => [b.income, b.spending]));
  const H = 120;
  const summary = buckets.map((b) => `${b.label}: in ${peso(b.income)}, spent ${peso(b.spending)}`).join('; ');
  return (
    <figure className="m-0">
      <div role="img" aria-label={hidden ? 'Chart hidden' : `Money in and spending. ${summary}`} className={`flex items-end gap-1.5 ${hidden ? 'amount-hidden' : ''}`} style={{ height: H + 22 }}>
        {buckets.map((b, i) => (
          <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div className="flex w-full items-end justify-center gap-[2px]" style={{ height: H }}>
              <span className={`w-full max-w-3 rounded-t-[3px] ${b.future ? 'bg-surface-2' : 'bg-income'}`} style={{ height: b.income ? Math.max(2, (b.income / max) * H) : 0 }} />
              <span className={`w-full max-w-3 rounded-t-[3px] ${b.future ? 'bg-surface-2' : 'bg-ink-fill'}`} style={{ height: b.spending ? Math.max(2, (b.spending / max) * H) : 0 }} />
            </div>
            <span className="w-full truncate text-center text-[0.6875rem] text-ink-3" aria-hidden="true">
              {b.label}
            </span>
          </div>
        ))}
      </div>
      <figcaption className="mt-2 flex gap-4 text-[0.8125rem] text-ink-2">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] bg-income" aria-hidden="true" /> Money in
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] bg-ink-fill" aria-hidden="true" /> Spent
        </span>
      </figcaption>
    </figure>
  );
}

export const DONUT_COLORS = ['var(--primary)', 'var(--ramp-1)', 'var(--ramp-2)', 'var(--ramp-3)', 'var(--ramp-4)', 'var(--ramp-5)'];

export function Donut({ parts, size = 132, label }: { parts: Array<{ value: number; color: string }>; size?: number; label: string }) {
  const { data } = useData();
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = 40;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={label} className={`shrink-0 ${data.settings.hideBalances ? 'amount-hidden' : ''}`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="16" />
      {total > 0 &&
        parts.map((p, i) => {
          const len = (p.value / total) * c;
          const gap = parts.length > 1 ? Math.min(1.5, len / 3) : 0;
          const el = (
            <circle
              key={i}
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth="16"
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-acc}
              transform="rotate(-90 50 50)"
            />
          );
          acc += len;
          return el;
        })}
    </svg>
  );
}

export function LineChart({ points, label }: { points: Array<{ date: string; total: number }>; label: string }) {
  const { data } = useData();
  if (points.length < 2) return <p className="text-[0.875rem] text-ink-2">Not enough days yet to draw a line.</p>;
  const W = 320;
  const H = 110;
  const vals = points.map((p) => p.total);
  const min = Math.min(0, ...vals);
  const max = Math.max(1, ...vals);
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => H - 6 - ((v - min) / (max - min || 1)) * (H - 12);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={label} preserveAspectRatio="none" className={data.settings.hideBalances ? 'amount-hidden' : ''}>
      {min < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeDasharray="4 4" />}
      <path d={`${d} L${W},${H} L0,${H} Z`} fill="var(--surface-2)" />
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(points.length - 1)} cy={y(last.total)} r="3.5" fill="var(--primary)" />
    </svg>
  );
}
