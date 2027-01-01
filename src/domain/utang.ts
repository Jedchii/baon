import { splitEvenly } from '../lib/money';
import type { Centavos, Utang } from './types';

export function utangPaid(u: Utang): Centavos {
  return u.payments.reduce((s, p) => s + p.amount, 0);
}

export function utangRemaining(u: Utang): Centavos {
  return Math.max(0, u.amount - utangPaid(u));
}

export function utangSummary(list: Utang[]): { owedToMe: Centavos; iOwe: Centavos } {
  let owedToMe = 0;
  let iOwe = 0;
  for (const u of list) {
    if (u.status !== 'open') continue;
    if (u.direction === 'owes_me') owedToMe += utangRemaining(u);
    else iOwe += utangRemaining(u);
  }
  return { owedToMe, iOwe };
}

/** Equal shares for a split; the centavo remainder goes on the last person. */
export function equalShares(total: Centavos, people: number): Centavos[] {
  return splitEvenly(total, people);
}

/** What is left to assign in a custom split (negative means over). */
export function splitRemainder(total: Centavos, shares: Centavos[]): Centavos {
  return total - shares.reduce((s, x) => s + x, 0);
}

/** Past names for autocomplete, most recent first. */
export function knownPeople(list: Utang[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const u of [...list].sort((a, b) => (a.date < b.date ? 1 : -1))) {
    const key = u.person.trim().toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(u.person.trim());
    }
  }
  return out;
}
