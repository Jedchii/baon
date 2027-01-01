import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '../../app/data';
import { Amount } from '../../components/ui/Amount';
import { ArtReceipt } from '../../components/ui/Art';
import { Chip, EmptyState, Page, PageHeader } from '../../components/ui/ui';
import { spendingOf } from '../../domain/balances';
import type { TxType } from '../../domain/types';
import { fmtDate, relativeDay } from '../../lib/dates';
import { TxRow } from '../shared/TxRow';

const PAGE = 60;

export function History() {
  const { data, today, activeWallets, category } = useData();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const [type, setType] = useState<TxType | 'all'>('all');
  const [walletId, setWalletId] = useState<string>('all');
  const [catId, setCatId] = useState<string>(params.get('category') ?? 'all');
  const [from] = useState(params.get('from') ?? '');
  const [to] = useState(params.get('to') ?? '');
  const [limit, setLimit] = useState(PAGE);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.transactions
      .filter((t) => (type === 'all' ? true : t.type === type))
      .filter((t) => (walletId === 'all' ? true : t.walletId === walletId || t.toWalletId === walletId))
      .filter((t) => (catId === 'all' ? true : catId === 'fees' ? t.type === 'transfer' && !!t.fee : t.categoryId === catId))
      .filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
      .filter((t) => {
        if (!needle) return true;
        const hay = [t.note, t.source, category(t.categoryId)?.name, (t.amount / 100).toFixed(2)].join(' ').toLowerCase();
        return hay.includes(needle);
      })
      .sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1));
  }, [data.transactions, q, type, walletId, catId, from, to, category]);

  const groups = useMemo(() => {
    const out: Array<{ date: string; items: typeof list }> = [];
    for (const t of list.slice(0, limit)) {
      const last = out[out.length - 1];
      if (last && last.date === t.date) last.items.push(t);
      else out.push({ date: t.date, items: [t] });
    }
    return out;
  }, [list, limit]);

  const spent = list.reduce((s, t) => s + spendingOf(t), 0);
  const catName = catId === 'fees' ? 'Fees' : category(catId)?.name;

  return (
    <Page>
      <PageHeader title={catName && catId !== 'all' ? catName : 'All entries'} sub={from && to ? `${fmtDate(from, 'd MMM yyyy')} to ${fmtDate(to, 'd MMM yyyy')}` : undefined} />
      <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-4 focus-within:border-ink-2">
        <Search size={18} className="text-ink-3" aria-hidden="true" />
        <span className="sr-only">Search entries</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes, sources, amounts" className="w-full bg-transparent outline-none placeholder:text-ink-3" type="search" />
      </label>
      <div role="group" aria-label="Filter by type" className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {(['all', 'expense', 'income', 'transfer'] as const).map((t) => (
          <Chip key={t} selected={type === t} onClick={() => setType(t)}>
            {t === 'all' ? 'Everything' : t === 'expense' ? 'Spent' : t === 'income' ? 'Received' : 'Transfers'}
          </Chip>
        ))}
      </div>
      <div role="group" aria-label="Filter by wallet" className="no-scrollbar -mx-5 -mt-2 flex gap-2 overflow-x-auto px-5">
        <Chip selected={walletId === 'all'} onClick={() => setWalletId('all')}>
          All wallets
        </Chip>
        {activeWallets.map((w) => (
          <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
            {w.name}
          </Chip>
        ))}
      </div>
      {catId !== 'all' && (
        <div>
          <Chip selected onClick={() => setCatId('all')} label={`Remove ${catName} filter`}>
            {catName}
            <X size={16} aria-hidden="true" />
          </Chip>
        </div>
      )}
      <p className="px-1 text-[0.9375rem] text-ink-2">
        {list.length} {list.length === 1 ? 'entry' : 'entries'}
        {spent > 0 && (
          <>
            , <Amount value={spent} /> spent
          </>
        )}
      </p>
      {groups.length === 0 ? (
        <EmptyState art={<ArtReceipt />} title="No entries match" body="Try a different word or clear a filter." />
      ) : (
        groups.map((g) => (
          <section key={g.date} aria-label={fmtDate(g.date, 'EEEE d MMMM yyyy')}>
            <h2 className="mb-1.5 px-1 text-[0.8125rem] font-semibold text-ink-2">
              {relativeDay(g.date, today)}
              {g.date.slice(0, 4) !== today.slice(0, 4) ? `, ${g.date.slice(0, 4)}` : ''}
            </h2>
            <ul className="m-0 list-none overflow-hidden rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
              {g.items.map((t) => (
                <TxRow key={t.id} t={t} />
              ))}
            </ul>
          </section>
        ))
      )}
      {list.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE)} className="min-h-12 rounded-xl bg-surface font-semibold">
          Show more
        </button>
      )}
    </Page>
  );
}
