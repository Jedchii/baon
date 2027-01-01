import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import type { Centavos } from '../../domain/types';
import { formatMoney } from '../../lib/money';

export function useHidden() {
  const { data } = useData();
  const peek = useUI((s) => s.peek);
  return data.settings.hideBalances && !peek;
}

function peekHandlers(hidden: boolean) {
  if (!hidden) return {};
  const set = useUI.getState().setPeek;
  return {
    onPointerDown: () => set(true),
    onPointerUp: () => set(false),
    onPointerCancel: () => set(false),
    onPointerLeave: () => set(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault()
  };
}

export function useMoney() {
  const { data } = useData();
  const hideZero = data.settings.hideCentavosWhenZero;
  return (c: Centavos, opts: { signed?: boolean; whole?: boolean } = {}) => formatMoney(c, { hideZeroCents: hideZero, ...opts });
}

interface Props {
  value: Centavos;
  signed?: boolean;
  whole?: boolean;
  className?: string;
  /** Show the value as a negative expense (−₱75.00). */
  negative?: boolean;
}

/** Every amount on screen goes through here so Hide balances blurs it. */
export function Amount({ value, signed, whole, className = '', negative }: Props) {
  const hidden = useHidden();
  const fmt = useMoney();
  const text = fmt(negative ? -Math.abs(value) : value, { signed, whole });
  return (
    <span
      className={`tabular-nums ${hidden ? 'amount-hidden select-none' : ''} ${className}`}
      aria-label={hidden ? 'hidden amount' : undefined}
      {...peekHandlers(hidden)}
    >
      {text}
    </span>
  );
}

/** The large balance: pesos big, centavos smaller. */
export function BigAmount({ value, className = '', size = 50 }: { value: Centavos; className?: string; size?: number }) {
  const hidden = useHidden();
  const fmt = useMoney();
  const text = fmt(value);
  const m = text.match(/^(.*?)(\.\d\d)?$/);
  const main = m?.[1] ?? text;
  const cents = m?.[2];
  return (
    <span
      className={`num inline-flex items-baseline tracking-[-0.03em] ${hidden ? 'amount-hidden select-none' : ''} ${className}`}
      aria-label={hidden ? 'hidden amount' : text}
      {...peekHandlers(hidden)}
    >
      <span aria-hidden="true" style={{ fontSize: size / 16 + 'rem', lineHeight: 1.08, fontWeight: 800 }}>
        {main}
      </span>
      {cents && (
        <span aria-hidden="true" className="text-ink-2" style={{ fontSize: (size * 0.6) / 16 + 'rem', fontWeight: 800 }}>
          {cents}
        </span>
      )}
    </span>
  );
}
