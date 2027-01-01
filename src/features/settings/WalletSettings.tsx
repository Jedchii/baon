import { ArrowDown, ArrowUp, Lock, Plus } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../../app/data';
import { useUI, withUndo } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Field, MoneyField, Page, PageHeader, Segmented, Swatch, Toggle } from '../../components/ui/ui';
import { removeWallet, reorderWallets, saveWallet } from '../../data/repos/setup';
import type { Wallet, WalletColor, WalletKind } from '../../domain/types';
import { newId } from '../../lib/ids';
import { centsToInput, parseMoneyInput } from '../../lib/money';

const COLORS: WalletColor[] = ['mint', 'blue', 'teal', 'lavender', 'pink', 'sky', 'lime', 'coral', 'slate'];

function WalletForm({ existing, onClose }: { existing?: Wallet; onClose: () => void }) {
  const { data, today, d } = useData();
  const toast = useUI((s) => s.toast);
  const isPot = existing?.kind === 'bills_pot';
  const [name, setName] = useState(existing?.name ?? '');
  const [kind, setKind] = useState<Exclude<WalletKind, 'bills_pot'>>(existing && existing.kind !== 'bills_pot' ? existing.kind : 'emoney');
  const [color, setColor] = useState<WalletColor>(existing?.color ?? COLORS.find((c) => !data.wallets.some((w) => w.color === c)) ?? 'lavender');
  const [opening, setOpening] = useState(existing ? centsToInput(existing.openingBalance) : '');
  const [openingDate, setOpeningDate] = useState(existing?.openingDate ?? today);
  const [archived, setArchived] = useState(existing?.archived ?? false);
  const [err, setErr] = useState('');
  const balance = existing ? d.totals.balances.get(existing.id) ?? 0 : 0;
  const save = async () => {
    if (!name.trim()) return setErr('Give it a name');
    const ob = opening.trim() ? parseMoneyInput(opening.replace(/^-/, '')) : 0;
    if (ob === null) return setErr('Check the starting balance');
    const neg = opening.trim().startsWith('-') ? -1 : 1;
    const w: Wallet = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      kind: isPot ? 'bills_pot' : kind,
      color,
      icon: existing?.icon ?? (kind === 'cash' ? 'banknote' : kind === 'bank' ? 'landmark' : 'smartphone'),
      openingBalance: ob * neg,
      openingDate,
      archived: isPot ? false : archived,
      sortOrder: existing?.sortOrder ?? Math.max(0, ...data.wallets.filter((x) => x.kind !== 'bills_pot').map((x) => x.sortOrder)) + 1
    };
    onClose();
    await withUndo(existing ? 'Wallet saved' : `${w.name} added`, () => saveWallet(w));
  };
  const remove = async () => {
    if (!existing) return;
    onClose();
    try {
      const { archived: arch, undo } = await removeWallet(existing.id);
      toast(arch ? `${existing.name} archived, since it has history.${balance !== 0 ? ' Its balance no longer counts in your total.' : ''}` : `${existing.name} removed`, async () => {
        await undo();
        toast('Undone');
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not remove', undefined, 'warn');
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? `Edit ${existing.name}` : 'Add a wallet'}
      footer={
        <div className="flex gap-2">
          {existing && !isPot && (
            <Button variant="danger" onClick={remove}>
              Remove
            </Button>
          )}
          <Button block onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" value={name} onChange={(e) => (setName(e.target.value), setErr(''))} placeholder="ShopeePay, GoTyme, BPI" error={err} />
        {isPot ? (
          <p className="flex items-start gap-2 rounded-2xl bg-surface p-3 text-[0.9375rem] text-ink-2">
            <Lock size={16} className="mt-1 shrink-0" aria-hidden="true" />
            For bills holds money for loans and bills. It can be renamed but not removed.
          </p>
        ) : (
          <Segmented
            label="Kind"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'emoney', label: 'E-wallet' },
              { value: 'cash', label: 'Cash' },
              { value: 'bank', label: 'Bank' }
            ]}
          />
        )}
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Colour</p>
          <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                className={`grid size-11 place-items-center rounded-xl ${color === c ? 'bg-ink-fill' : 'bg-surface'}`}
              >
                <Swatch color={c} size={18} />
              </button>
            ))}
          </div>
        </div>
        <MoneyField label="Starting balance" value={opening} onChange={setOpening} hint="What was in it when you started using Baon. Balances are worked out from here." />
        <Field label="As of" type="date" value={openingDate} onChange={(e) => e.target.value && setOpeningDate(e.target.value)} />
        {existing && !isPot && (
          <ul className="m-0 list-none rounded-[20px] bg-surface px-4">
            <Toggle label="Archived" sub="Hidden from lists. Its entries stay in history." checked={archived} onChange={setArchived} />
          </ul>
        )}
        {archived && !existing?.archived && balance !== 0 && (
          <p role="status" className="rounded-2xl bg-surface-2 p-3 text-[0.9375rem]">
            {existing?.name} still has <Amount value={balance} />. Archiving takes that out of your total. If you still have the money, transfer it to another wallet first.
          </p>
        )}
      </div>
    </Sheet>
  );
}

export function WalletSettings() {
  const { data, d } = useData();
  const [editing, setEditing] = useState<Wallet | 'new' | null>(null);
  const list = [...data.wallets].sort((a, b) => Number(a.archived) - Number(b.archived) || a.sortOrder - b.sortOrder);
  const movable = list.filter((w) => !w.archived);
  const move = async (id: string, dir: -1 | 1) => {
    const ids = movable.map((w) => w.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await reorderWallets(ids);
  };
  return (
    <Page>
      <PageHeader
        title="Wallets"
        action={
          <button type="button" onClick={() => setEditing('new')} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
            <Plus size={18} aria-hidden="true" />
            Add
          </button>
        }
      />
      <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
        {list.map((w) => {
          const idx = movable.findIndex((x) => x.id === w.id);
          return (
            <li key={w.id} className={`flex min-h-16 items-center gap-2 ${w.archived ? 'opacity-50' : ''}`}>
              <button type="button" onClick={() => setEditing(w)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-left">
                <Swatch color={w.color} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{w.name}</span>
                  <span className="block text-[0.8125rem] text-ink-2">
                    {w.kind === 'bills_pot' ? 'For bills' : w.kind === 'emoney' ? 'E-wallet' : w.kind === 'bank' ? 'Bank' : 'Cash'}
                    {w.archived ? ', archived' : ''}
                  </span>
                </span>
                <span className="num">
                  <Amount value={d.totals.balances.get(w.id) ?? 0} />
                </span>
              </button>
              {!w.archived && (
                <span className="flex flex-col">
                  <button type="button" aria-label={`Move ${w.name} up`} disabled={idx <= 0} onClick={() => move(w.id, -1)} className="grid size-8 place-items-center text-ink-2 disabled:opacity-25">
                    <ArrowUp size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${w.name} down`}
                    disabled={idx >= movable.length - 1}
                    onClick={() => move(w.id, 1)}
                    className="grid size-8 place-items-center text-ink-2 disabled:opacity-25"
                  >
                    <ArrowDown size={16} aria-hidden="true" />
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="px-1 text-[0.875rem] text-ink-2">Tap a wallet to rename it, change its colour or fix its starting balance. Wallets with entries are archived instead of deleted.</p>
      {editing && <WalletForm existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
