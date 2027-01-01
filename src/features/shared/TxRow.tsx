import { ArrowLeftRight, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useData } from '../../app/data';
import { useUI, withUndo } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { Icon } from '../../components/ui/Icon';
import { Well } from '../../components/ui/ui';
import { deleteTransaction } from '../../data/repos/transactions';
import { spendingOf } from '../../domain/balances';
import type { Transaction } from '../../domain/types';

export function useTxText() {
  const { wallet, category } = useData();
  return (t: Transaction) => {
    const cat = category(t.categoryId);
    const w = wallet(t.walletId);
    if (t.type === 'transfer') {
      const to = wallet(t.toWalletId);
      return {
        title: t.note || `${w?.name ?? 'Wallet'} to ${to?.name ?? 'wallet'}`,
        sub: t.fee ? `Transfer, ${to?.name ? `into ${to.name}, ` : ''}with a fee` : `Transfer${to?.name ? ` into ${to.name}` : ''}`,
        icon: null as string | null
      };
    }
    if (t.type === 'income') {
      return {
        title:
          t.utangId && t.source?.startsWith('Utang paid: ')
            ? `${t.source.slice(12)} paid you back`
            : t.source
              ? `From ${t.source}`
              : t.note || cat?.name || 'Money in',
        sub: `${t.notMine ? 'Split bill' : cat?.name ?? 'Income'}, into ${w?.name ?? 'wallet'}`,
        icon: cat?.icon ?? 'wallet'
      };
    }
    return {
      title: t.note || cat?.name || 'Spent',
      sub: `${cat?.name ?? 'Spending'}, from ${w?.name ?? 'wallet'}`,
      icon: cat?.icon ?? 'circle-ellipsis'
    };
  };
}

/** An entry: tap to edit, swipe left to delete (with Undo). */
export function TxRow({ t, showDate }: { t: Transaction; showDate?: string }) {
  const open = useUI((s) => s.openQuickLog);
  const text = useTxText()(t);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const onDelete = () => withUndo('Entry deleted', () => deleteTransaction(t.id));

  return (
    <li className="relative overflow-hidden">
      <button
        type="button"
        tabIndex={dx < -40 ? 0 : -1}
        aria-hidden={dx > -40}
        onClick={onDelete}
        className="absolute inset-y-0 right-0 flex w-[88px] items-center justify-center gap-1 bg-danger-tint font-semibold text-danger-text"
      >
        <Trash2 size={18} aria-hidden="true" />
        Delete
      </button>
      <button
        type="button"
        onClick={() => {
          if (start.current?.moved) return;
          if (dx !== 0) return setDx(0);
          open({ editId: t.id });
        }}
        onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY, moved: false })}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s || e.pointerType === 'mouse') return;
          const mx = e.clientX - s.x;
          if (!s.moved && Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(e.clientY - s.y)) s.moved = true;
          if (s.moved) setDx(Math.max(-96, Math.min(0, mx + (dx < -40 ? -88 : 0))));
        }}
        onPointerUp={() => {
          if (start.current?.moved) setDx((v) => (v < -44 ? -88 : 0));
          setTimeout(() => (start.current = null), 0);
        }}
        onPointerCancel={() => {
          if (start.current?.moved) setDx((v) => (v < -44 ? -88 : 0));
          start.current = null;
        }}
        style={{ transform: `translateX(${dx}px)`, touchAction: 'pan-y' }}
        className="relative flex min-h-16 w-full items-center gap-3 bg-surface py-2 text-left transition-transform duration-150"
        aria-label={undefined}
      >
        {t.type === 'transfer' ? (
          <Well>
            <ArrowLeftRight size={20} aria-hidden="true" />
          </Well>
        ) : (
          <Well tone={t.type === 'income' ? 'income' : 'neutral'}>
            <Icon name={text.icon ?? undefined} />
          </Well>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{text.title}</span>
          <span className="block truncate text-[0.8125rem] text-ink-2">
            {showDate ? `${showDate}, ` : ''}
            {text.sub}
          </span>
        </span>
        <span className="text-right">
          <span className={`num block text-[1.0625rem] ${t.type === 'income' ? 'text-income-text' : ''}`}>
            {t.type === 'income' ? <Amount value={t.amount} signed /> : t.type === 'expense' ? <Amount value={t.amount} negative /> : <Amount value={t.amount} />}
          </span>
          {t.type === 'expense' && !!t.notMine && (
            <span className="block text-[0.8125rem] text-ink-2">
              your share <Amount value={spendingOf(t)} />
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
