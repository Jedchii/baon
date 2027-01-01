import { ArrowUpDown, CalendarDays, Link2, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useData } from '../../app/data';
import { useUI, type QuickLogPreset } from '../../app/store';
import { useMoney } from '../../components/ui/Amount';
import { Icon } from '../../components/ui/Icon';
import { Keypad, pressKey } from '../../components/ui/Keypad';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, Segmented, Swatch } from '../../components/ui/ui';
import { updateSettings } from '../../data/repos/setup';
import { addTransaction, deleteTransaction, updateTransaction, type TxInput } from '../../data/repos/transactions';
import type { TxType } from '../../domain/types';
import { addDays, fmtDate, relativeDay } from '../../lib/dates';
import { centsToInput, formatMoney, parseMoneyInput } from '../../lib/money';

const TYPES: Array<{ value: TxType; label: string }> = [
  { value: 'expense', label: 'Spent' },
  { value: 'income', label: 'Received' },
  { value: 'transfer', label: 'Transfer' }
];

function Label({ children }: { children: string }) {
  return <p className="mt-4 mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">{children}</p>;
}

function ChipRow({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
      {children}
    </div>
  );
}

export function QuickLog({ preset }: { preset: QuickLogPreset }) {
  const { data, today, activeWallets, defaultWalletId, wallet, d } = useData();
  const close = useUI((s) => s.closeQuickLog);
  const toast = useUI((s) => s.toast);
  const fmt = useMoney();
  const editing = preset.editId ? data.transactions.find((t) => t.id === preset.editId) : undefined;
  const split = editing && data.splits.find((s) => s.transactionId === editing.id);
  const linked = editing && (split || editing.loanPaymentId || editing.utangId || editing.recurringId || editing.goalId);

  const potId = d.totals.billsPotId;
  const spendWallets = activeWallets;
  const allowanceId = data.categories.find((c) => c.type === 'income' && !c.archived && /allowance/i.test(c.name))?.id;
  const hidden = data.settings.hideBalances;

  const [type, setType] = useState<TxType>(editing?.type ?? preset.type ?? data.settings.lastLogType ?? 'expense');
  const [amount, setAmount] = useState(editing ? centsToInput(editing.amount) : preset.amount ? centsToInput(preset.amount) : '');
  const [categoryId, setCategoryId] = useState<string | undefined>(editing ? editing.categoryId : preset.categoryId ?? (type === 'income' ? allowanceId : undefined));
  const [walletId, setWalletId] = useState<string>(editing?.walletId ?? preset.walletId ?? defaultWalletId);
  const [toWalletId, setToWalletId] = useState<string | undefined>(
    editing?.toWalletId ?? preset.toWalletId ?? activeWallets.find((w) => w.kind === 'emoney' && w.id !== (preset.walletId ?? defaultWalletId))?.id
  );
  const [fee, setFee] = useState(editing?.fee ? centsToInput(editing.fee) : '');
  const [source, setSource] = useState(editing?.source ?? '');
  const [note, setNote] = useState(editing?.note ?? preset.note ?? '');
  const [date, setDate] = useState(editing?.date ?? preset.date ?? today);
  const [confirmNeg, setConfirmNeg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const longPress = useRef<number | null>(null);
  const longFired = useRef(false);
  const dateRef = useRef<HTMLInputElement>(null);

  const cents = parseMoneyInput(amount) ?? 0;
  const feeCents = parseMoneyInput(fee) ?? 0;

  // Categories, most used in the last 90 days first.
  const cats = useMemo(() => {
    const kind = type === 'income' ? 'income' : 'expense';
    const since = addDays(today, -90);
    const uses = new Map<string, number>();
    for (const t of data.transactions) if (t.categoryId && t.date >= since) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
    return data.categories
      .filter((c) => c.type === kind && (!c.archived || c.id === categoryId))
      .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [data.categories, data.transactions, type, today, categoryId]);

  const sources = useMemo(() => {
    const recent = [...data.transactions]
      .filter((t) => t.type === 'income' && t.source)
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((t) => t.source as string);
    return [...new Set([...data.incomeProfile.typicalSources, ...recent])].slice(0, 10);
  }, [data.transactions, data.incomeProfile.typicalSources]);

  const changeType = (t: TxType) => {
    setType(t);
    setConfirmNeg(null);
    setError(null);
    const cur = data.categories.find((c) => c.id === categoryId);
    if (t !== 'transfer' && cur?.type !== t) setCategoryId(t === 'income' ? allowanceId : undefined);
  };

  const canSave =
    cents > 0 &&
    (type === 'expense' ? !!categoryId : type === 'income' ? true : !!toWalletId && toWalletId !== walletId) &&
    !saving;

  const input = (): TxInput => ({
    type,
    amount: cents,
    walletId,
    toWalletId: type === 'transfer' ? toWalletId : undefined,
    fee: type === 'transfer' && feeCents > 0 ? feeCents : undefined,
    categoryId: type === 'transfer' ? undefined : categoryId,
    source: type === 'income' ? source : undefined,
    note,
    date
  });

  const save = async (again = false) => {
    if (!canSave) {
      if (cents <= 0) setError("Amount can't be zero");
      else if (type === 'expense') setError('Pick a category');
      else if (type === 'transfer') setError('Pick two different wallets');
      return;
    }
    // Warn, never block, when this would take a wallet below zero.
    if (type !== 'income' && !confirmNeg) {
      const before = d.totals.balances.get(walletId) ?? 0;
      const back = editing && editing.walletId === walletId && editing.type !== 'income' ? editing.amount + (editing.fee ?? 0) : 0;
      const after = before + back - cents - (type === 'transfer' ? feeCents : 0);
      if (after < 0 && wallet(walletId)) {
        setConfirmNeg(hidden ? `This takes ${wallet(walletId)!.name} below zero. Save anyway?` : `This makes ${wallet(walletId)!.name} ${formatMoney(after)}. Save anyway?`);
        return;
      }
    }
    setSaving(true);
    try {
      const money = hidden ? '' : ` ${fmt(cents)}`;
      const forWhat = categoryId ? ` for ${data.categories.find((c) => c.id === categoryId)?.name}` : '';
      const label = type === 'expense' ? `Saved${money}${forWhat}` : type === 'income' ? `Added${money}` : `Moved${money}`;
      if (editing) {
        const undo = await updateTransaction(editing.id, input());
        toast('Changes saved', async () => {
          await undo();
          toast('Undone');
        });
      } else {
        const { undo } = await addTransaction(input());
        toast(label, async () => {
          await undo();
          toast('Undone');
        });
      }
      if (!editing) await updateSettings(walletId === potId ? { lastLogType: type } : { lastUsedWalletId: walletId, lastLogType: type });
      if (navigator.vibrate) navigator.vibrate(8);
      if (again) {
        setAmount('');
        setNote('');
        setSource('');
        setConfirmNeg(null);
        setSaving(false);
        return;
      }
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing) return;
    const undo = await deleteTransaction(editing.id);
    close();
    toast('Entry deleted', async () => {
      await undo();
      toast('Undone');
    });
  };

  const [whole, dec] = amount.split('.');
  const shown = (whole ? Number(whole).toLocaleString('en-PH') : '0') + (dec !== undefined ? '.' + dec : '');

  const linkText = split
    ? editing.notMine !== undefined
      ? 'This is a split bill. Only your share counts as spending, and changing the amount changes your share.'
      : "This is a split bill. Changing it doesn't change what friends owe you."
    : editing?.loanPaymentId
    ? 'This is a loan payment. Changing it also updates the loan.'
    : editing?.utangId
      ? 'This settles an utang. Changing it also updates the utang.'
      : editing?.recurringId
        ? 'This was logged from a recurring cost.'
        : editing?.goalId
          ? 'This was a goal purchase.'
          : '';

  return (
    <Sheet
      open
      onClose={close}
      title={editing ? 'Edit entry' : 'Log money'}
      hideTitle={!editing}
      tall
      footer={
        <div className="flex flex-col gap-3">
          <Keypad
            onKey={(k) => {
              setAmount((a) => pressKey(a, k));
              setError(null);
              setConfirmNeg(null);
            }}
          />
          {confirmNeg && (
            <p role="alert" className="rounded-xl bg-danger-tint px-3 py-2 text-[0.9375rem] font-semibold text-danger-text">
              {confirmNeg}
            </p>
          )}
          {error && (
            <p role="alert" className="px-1 text-[0.9375rem] font-semibold text-danger-text">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            {editing && (
              <Button variant="danger" onClick={remove} aria-label="Delete entry" className="w-14 px-0">
                <Trash2 size={20} aria-hidden="true" />
              </Button>
            )}
            <Button
              block
              disabled={saving}
              aria-disabled={!canSave}
              className={!canSave ? 'opacity-40' : ''}
              onPointerDown={() => {
                if (editing) return;
                longFired.current = false;
                longPress.current = window.setTimeout(() => {
                  longFired.current = true;
                  void save(true);
                }, 550);
              }}
              onPointerUp={() => longPress.current && clearTimeout(longPress.current)}
              onPointerLeave={() => longPress.current && clearTimeout(longPress.current)}
              onClick={() => {
                if (longFired.current) return;
                void save();
              }}
            >
              {confirmNeg ? 'Save anyway' : editing ? 'Save changes' : 'Save'}
            </Button>
          </div>
          {!editing && <p className="-mt-1 text-center text-[0.8125rem] text-ink-3 [@media(max-height:700px)]:hidden">Hold Save to save and add another</p>}
        </div>
      }
    >
      {linked && (
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-surface px-3 py-2 text-[0.875rem] text-ink-2">
          <Link2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {linkText}
        </p>
      )}
      {!(editing && linked) && <Segmented label="Entry type" value={type} options={TYPES} onChange={changeType} />}

      <p className="mt-4 text-center" aria-live="polite">
        <span className="sr-only">Amount: </span>
        <span className={`num text-[3rem] leading-none tracking-[-0.03em] ${amount ? 'text-ink' : 'text-ink-3'}`}>
          <span className="text-[2rem] text-ink-2">₱</span>
          {shown}
        </span>
      </p>

      {type === 'income' && (
        <>
          <label htmlFor="ql-source" className="mt-4 mb-2 block px-1 text-[0.8125rem] font-semibold text-ink-2">
            Where did it come from?
          </label>
          <input
            id="ql-source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Mama, Tita for my birthday, sold old books"
            autoComplete="off"
            className="mb-2 min-h-12 w-full rounded-2xl border border-line bg-surface px-4 outline-none placeholder:text-ink-3 focus:border-ink-2"
          />
          <ChipRow label="Common sources">
            {sources.map((s) => (
              <Chip key={s} selected={source === s} onClick={() => setSource(source === s ? '' : s)}>
                {s}
              </Chip>
            ))}
          </ChipRow>
        </>
      )}

      {type !== 'transfer' && (
        <>
          <Label>{type === 'income' ? 'Kind of money' : 'Category'}</Label>
          <ChipRow label="Category">
            {cats.map((c) => (
              <Chip
                key={c.id}
                selected={categoryId === c.id}
                onClick={() => {
                  setCategoryId(c.id);
                  setError(null);
                }}
              >
                <Icon name={c.icon} size={18} />
                {c.name}
              </Chip>
            ))}
          </ChipRow>
        </>
      )}

      {type === 'transfer' ? (
        <>
          <ChipRow label="Presets">
            {(() => {
              const cash = activeWallets.find((w) => w.kind === 'cash');
              const emoney = activeWallets.filter((w) => w.kind === 'emoney').slice(0, 2);
              const presets = [
                ...(cash ? emoney.map((e) => ({ label: `Cash in to ${e.name}`, from: cash.id, to: e.id })) : []),
                ...(potId ? [{ label: 'Set aside for bills', from: walletId === potId ? defaultWalletId : walletId, to: potId }] : [])
              ];
              return presets.map((p) => (
                <Chip
                  key={p.label}
                  className="mt-4"
                  selected={walletId === p.from && toWalletId === p.to}
                  onClick={() => {
                    setWalletId(p.from);
                    setToWalletId(p.to);
                  }}
                >
                  {p.label}
                </Chip>
              ));
            })()}
          </ChipRow>
          <Label>From</Label>
          <ChipRow label="From wallet">
            {spendWallets.map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name}
              </Chip>
            ))}
          </ChipRow>
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              onClick={() => {
                if (!toWalletId) return;
                setToWalletId(walletId);
                setWalletId(toWalletId);
              }}
              className="flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold text-primary-text"
            >
              <ArrowUpDown size={18} aria-hidden="true" />
              Swap
            </button>
          </div>
          <Label>To</Label>
          <ChipRow label="To wallet">
            {spendWallets
              .filter((w) => w.id !== walletId)
              .map((w) => (
                <Chip key={w.id} selected={toWalletId === w.id} onClick={() => setToWalletId(w.id)}>
                  <Swatch color={w.color} />
                  {w.name}
                </Chip>
              ))}
          </ChipRow>
          <label htmlFor="ql-fee" className="mt-4 mb-2 block px-1 text-[0.8125rem] font-semibold text-ink-2">
            Fee, if any (counts as spending)
          </label>
          <div className="flex min-h-12 items-center rounded-2xl border border-line bg-surface px-4 focus-within:border-ink-2">
            <span className="num mr-1 text-ink-2" aria-hidden="true">
              ₱
            </span>
            <input
              id="ql-fee"
              inputMode="decimal"
              value={fee}
              onChange={(e) => setFee(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder="0.00"
              className="num w-full bg-transparent outline-none placeholder:text-ink-3"
            />
          </div>
        </>
      ) : (
        <>
          <Label>{type === 'income' ? 'Into' : 'From'}</Label>
          <ChipRow label="Wallet">
            {spendWallets.map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name}
              </Chip>
            ))}
          </ChipRow>
        </>
      )}

      <div className="mt-4 flex gap-2">
        <input
          aria-label="Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={type === 'expense' ? 'Note, like Tapsilog' : 'Note'}
          className="min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 outline-none placeholder:text-ink-3 focus:border-ink-2"
        />
        <div className="relative">
          <span aria-hidden="true" className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 font-semibold">
            <CalendarDays size={18} aria-hidden="true" />
            {relativeDay(date, today)}
          </span>
          <input
            ref={dateRef}
            type="date"
            aria-label={`Date, ${relativeDay(date, today)}`}
            value={date}
            max={addDays(today, 366)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker();
              } catch {
                /* iOS opens its own picker */
              }
            }}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
      </div>
      {date !== today && (
        <p className="mt-2 px-1 text-[0.8125rem] text-ink-2">
          Logging for {fmtDate(date, 'EEEE, d MMMM yyyy')}.{date > today && ' Your balance changes on that day.'}
        </p>
      )}
    </Sheet>
  );
}
