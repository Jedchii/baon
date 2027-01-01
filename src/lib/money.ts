import type { Centavos } from '../domain/types';

const withCents = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const noCents = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

export interface FormatOptions {
  /** Drop ".00" when the centavos are zero. */
  hideZeroCents?: boolean;
  /** Always round to whole pesos (for compact labels). */
  whole?: boolean;
  /** Prefix "+" for positive values. */
  signed?: boolean;
}

/** The one place money is turned into text. Uses a real minus sign. */
export function formatMoney(centavos: Centavos, opts: FormatOptions = {}): string {
  const neg = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const whole = opts.whole || (opts.hideZeroCents && abs % 100 === 0);
  const body = (whole ? noCents.format(Math.round(abs / 100)) : withCents.format(abs / 100)).replace(/ /g, '');
  if (neg) return '−' + body;
  if (opts.signed && abs > 0) return '+' + body;
  return body;
}

/**
 * Parse what a person typed ("1,250.5", "₱75", "0.05") into centavos.
 * Returns null for anything that is not a valid non-negative amount.
 */
export function parseMoneyInput(input: string): Centavos | null {
  const s = input.replace(/[₱,\s]/g, '').replace(/^PHP/i, '');
  if (s === '' || s === '.') return null;
  if (!/^\d*(\.\d{0,2})?$/.test(s)) return null;
  const [pesos, cents = ''] = s.split('.');
  const p = pesos === '' ? 0 : parseInt(pesos, 10);
  const c = parseInt((cents + '00').slice(0, 2), 10);
  if (!Number.isFinite(p)) return null;
  return p * 100 + c;
}

/** Keypad-friendly string from centavos: 12550 -> "125.5", 12500 -> "125". */
export function centsToInput(centavos: Centavos): string {
  const p = Math.floor(centavos / 100);
  const c = centavos % 100;
  if (c === 0) return String(p);
  return p + '.' + String(c).padStart(2, '0').replace(/0$/, '');
}

/** Split an amount into n parts; any centavo remainder goes on the last part. */
export function splitEvenly(total: Centavos, n: number): Centavos[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const parts = Array.from({ length: n }, () => base);
  parts[n - 1] += total - base * n;
  return parts;
}

export function percentOf(total: Centavos, pct: number): Centavos {
  return Math.round((total * pct) / 100);
}
