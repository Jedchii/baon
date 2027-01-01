import { incomeOf, spendingOf } from './balances';
import type { AppData, Centavos, Transaction } from './types';

const dec = (c: Centavos) => (c / 100).toFixed(2);

export function csvCell(v: string | number | undefined): string {
  if (v === undefined || v === null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Transactions as CSV, oldest first. Amounts are plain pesos ("125.50"). */
export function transactionsCsv(data: AppData, txs: Transaction[], includeNotes = true): string {
  const wallet = new Map(data.wallets.map((w) => [w.id, w.name]));
  const cat = new Map(data.categories.map((c) => [c.id, c.name]));
  const loanBy = new Map<string, string>();
  for (const l of data.loans) for (const i of l.installments) loanBy.set(i.id, `${l.provider} payment ${i.index}`);
  const header = ['date', 'type', 'amount_php', 'category', 'wallet', 'to_wallet', 'fee_php', 'source', 'note', 'linked_to', 'my_share_php'];
  const rows = [...txs]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1))
    .map((t) => {
      const link = t.loanPaymentId
        ? loanBy.get(t.loanPaymentId) ?? 'loan payment'
        : t.utangId
          ? 'utang'
          : t.recurringId
            ? 'recurring'
            : t.goalId
              ? 'goal'
              : '';
      return [
        t.date,
        t.type,
        dec(t.amount),
        t.categoryId ? cat.get(t.categoryId) ?? '' : t.type === 'transfer' ? 'Transfer' : '',
        wallet.get(t.walletId) ?? '',
        t.toWalletId ? wallet.get(t.toWalletId) ?? '' : '',
        t.fee ? dec(t.fee) : '',
        t.source ?? '',
        includeNotes ? t.note ?? '' : '',
        link,
        // Only for split bills: the part that counts as my spending or money in.
        t.notMine ? dec(spendingOf(t) + incomeOf(t)) : ''
      ]
        .map(csvCell)
        .join(',');
    });
  return [header.join(','), ...rows].join('\n');
}
