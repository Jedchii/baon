import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { WalletColor } from '../../domain/types';

/* ---------- Buttons ---------- */

type Variant = 'ink' | 'plain' | 'quiet' | 'danger' | 'coral';

const VARIANT: Record<Variant, string> = {
  ink: 'bg-ink-fill text-on-ink-fill',
  plain: 'bg-surface text-ink border border-line',
  quiet: 'bg-transparent text-primary-text',
  danger: 'bg-danger-tint text-danger-text',
  coral: 'bg-primary text-on-primary'
};

export function Button({
  variant = 'ink',
  block,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; block?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition-opacity disabled:opacity-40 ${VARIANT[variant]} ${block ? 'w-full' : ''} ${className}`}
    >
      {children}
    </button>
  );
}

/* ---------- Layout ---------- */

export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto flex w-full max-w-[480px] flex-col gap-4 px-5 pt-safe pb-[calc(120px+env(safe-area-inset-bottom))] ${className}`}>{children}</main>;
}

export function PageHeader({ title, back = true, action, sub }: { title: string; back?: boolean | string; action?: ReactNode; sub?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className="flex flex-col gap-1 pt-2">
      <div className="flex min-h-11 items-center justify-between">
        {back ? (
          <button
            type="button"
            onClick={() => (typeof back === 'string' ? nav(back) : window.history.length > 1 ? nav(-1) : nav('/'))}
            className="-ml-2 flex min-h-11 items-center gap-0.5 rounded-xl pr-3 pl-1 font-semibold text-ink-2"
          >
            <ChevronLeft size={22} aria-hidden="true" />
            Back
          </button>
        ) : (
          <span />
        )}
        {action}
      </div>
      <h1 className="font-display text-[1.875rem] leading-tight font-extrabold tracking-[-0.02em]">{title}</h1>
      {sub && <p className="text-ink-2">{sub}</p>}
    </header>
  );
}

export function SectionHead({ id, title, action }: { id?: string; title: string; action?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between px-1">
      <h2 id={id} className="font-display text-[1.0625rem] font-bold">
        {title}
      </h2>
      {action}
    </div>
  );
}

export function TextLink({ to, children, onClick }: { to?: string; children: ReactNode; onClick?: () => void }) {
  const cls = 'py-2.5 font-semibold text-primary-text';
  if (to)
    return (
      <Link to={to} className={cls}>
        {children}
      </Link>
    );
  return (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

/** A white grouped list, like iOS settings but flatter. */
export function Group({ children, className = '', label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <ul aria-label={label} className={`m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line ${className}`}>
      {children}
    </ul>
  );
}

interface RowProps {
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  trailing?: ReactNode;
  to?: string;
  onClick?: () => void;
  chevron?: boolean;
  className?: string;
  label?: string;
}

/** One line in a Group. Becomes a link or button when it has somewhere to go. */
export function Row({ leading, title, sub, trailing, to, onClick, chevron, className = '', label }: RowProps) {
  const inner = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{title}</span>
        {sub && <span className="block text-[0.8125rem] text-ink-2">{sub}</span>}
      </span>
      {trailing}
      {chevron && <ChevronRight size={20} className="shrink-0 text-ink-3" aria-hidden="true" />}
    </>
  );
  const cls = `flex min-h-16 w-full items-center gap-3 py-2 text-left ${className}`;
  return (
    <li>
      {to ? (
        <Link to={to} className={cls} aria-label={label}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cls} aria-label={label}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}

export function Well({ children, tone = 'neutral', size = 40 }: { children: ReactNode; tone?: 'neutral' | 'income' | 'bills' | 'goal' | 'coral' | 'danger'; size?: number }) {
  const t = {
    neutral: 'bg-surface-2 text-ink-2',
    income: 'bg-income-tint text-income-text',
    bills: 'bg-bills-tint text-bills-text',
    goal: 'bg-goal-tint text-goal-text',
    coral: 'bg-primary-tint text-primary-text',
    danger: 'bg-danger-tint text-danger-text'
  }[tone];
  return (
    <span className={`grid shrink-0 place-items-center rounded-full ${t}`} style={{ width: size, height: size }} aria-hidden="true">
      {children}
    </span>
  );
}

/** A dated tile like "Sat 12" for things due on a day. */
export function DateTile({ weekday, day, tone = 'neutral' }: { weekday: string; day: string | number; tone?: 'neutral' | 'coral' | 'danger' }) {
  const color = tone === 'coral' ? 'text-primary-text' : tone === 'danger' ? 'text-danger-text' : '';
  return (
    <span className={`w-10 shrink-0 text-center leading-[1.15] ${color}`} aria-hidden="true">
      <span className={`block text-[0.8125rem] ${tone === 'neutral' ? 'text-ink-2' : ''}`}>{weekday}</span>
      <span className="block font-display text-[1.0625rem] font-bold">{day}</span>
    </span>
  );
}

export function Swatch({ color, size = 12 }: { color: WalletColor | string; size?: number }) {
  return <span aria-hidden="true" className="inline-block shrink-0 rounded-[3px]" style={{ width: size, height: size, background: `var(--w-${color})` }} />;
}

/* ---------- Choosers ---------- */

export function Chip({
  selected,
  children,
  onClick,
  className = '',
  label
}: {
  selected?: boolean;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 font-semibold whitespace-nowrap ${
        selected ? 'border-ink-fill bg-ink-fill text-on-ink-fill' : 'border-line bg-surface text-ink'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-[14px] bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-[10px] px-2 font-semibold ${value === o.value ? 'bg-surface text-ink shadow-[0_1px_0_var(--line)]' : 'text-ink-2'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  const id = useId();
  return (
    <li>
      <label htmlFor={id} className="flex min-h-16 cursor-pointer items-center gap-3 py-2">
        <span className="flex-1">
          <span className="block font-semibold">{label}</span>
          {sub && <span className="block text-[0.8125rem] text-ink-2">{sub}</span>}
        </span>
        <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span
          aria-hidden="true"
          className={`relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-text ${
            checked ? 'bg-income' : 'bg-line'
          }`}
        >
          <span className={`absolute top-[3px] size-6 rounded-full bg-white transition-transform ${checked ? 'translate-x-[23px]' : 'translate-x-[3px]'}`} />
        </span>
      </label>
    </li>
  );
}

/* ---------- Inputs ---------- */

export function Field({
  label,
  hint,
  error,
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="px-1 text-[0.8125rem] font-semibold text-ink-2">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error || hint ? id + '-h' : undefined}
        {...rest}
        className="min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-[1rem] outline-none placeholder:text-ink-3 focus:border-ink-2"
      />
      {(error || hint) && (
        <p id={id + '-h'} className={`px-1 text-[0.8125rem] ${error ? 'text-danger-text' : 'text-ink-2'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

/** A peso amount field with the phone's decimal keypad. */
export function MoneyField({
  label,
  value,
  onChange,
  hint,
  error,
  autoFocus
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  error?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="px-1 text-[0.8125rem] font-semibold text-ink-2">
        {label}
      </label>
      <div className="flex min-h-12 items-center rounded-2xl border border-line bg-surface px-4 focus-within:border-ink-2">
        <span className="num mr-1 text-ink-2" aria-hidden="true">
          ₱
        </span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          value={value}
          autoFocus={autoFocus}
          data-autofocus={autoFocus ? '' : undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
          placeholder="0.00"
          aria-invalid={!!error}
          className="num w-full bg-transparent text-[1.0625rem] outline-none placeholder:text-ink-3"
        />
      </div>
      {(error || hint) && <p className={`px-1 text-[0.8125rem] ${error ? 'text-danger-text' : 'text-ink-2'}`}>{error || hint}</p>}
    </div>
  );
}

export function Select<T extends string>({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="px-1 text-[0.8125rem] font-semibold text-ink-2">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="min-h-12 w-full appearance-none rounded-2xl border border-line bg-surface px-4 text-[1rem] outline-none focus:border-ink-2"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%238A8D9C' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'right 14px center'
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ---------- States ---------- */

export function EmptyState({ art, title, body, action }: { art?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[20px] bg-surface px-6 py-8 text-center">
      {art}
      <p className="font-display text-[1.0625rem] font-bold">{title}</p>
      {body && <p className="max-w-[32ch] text-ink-2">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Progress({ value, tone = 'ink', label }: { value: number; tone?: 'ink' | 'bills' | 'goal' | 'income' | 'danger' | 'coral'; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  const bg = { ink: 'bg-ink-fill', bills: 'bg-bills', goal: 'bg-goal', income: 'bg-income', danger: 'bg-danger', coral: 'bg-primary' }[tone];
  return (
    <span
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="block h-1.5 overflow-hidden rounded-[3px] bg-surface-2"
    >
      <span className={`block h-full rounded-[3px] ${bg}`} style={{ width: pct + '%' }} />
    </span>
  );
}

export function StatusTag({ tone, children, icon }: { tone: 'danger' | 'coral' | 'income' | 'neutral' | 'bills'; children: ReactNode; icon?: ReactNode }) {
  const t = {
    danger: 'bg-danger-tint text-danger-text',
    coral: 'bg-primary-tint text-primary-text',
    income: 'bg-income-tint text-income-text',
    neutral: 'bg-surface-2 text-ink-2',
    bills: 'bg-bills-tint text-bills-text'
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[0.8125rem] font-semibold whitespace-nowrap ${t}`}>{icon}{children}</span>;
}
