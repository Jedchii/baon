import { Copy, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useData } from '../../app/data';
import { useUI, withUndo } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { ArtHands } from '../../components/ui/Art';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, EmptyState, Field, MoneyField, Page, PageHeader, Segmented, Swatch, Toggle } from '../../components/ui/ui';
import { createSplit, deleteSplit, deleteUtang, payUtang, saveUtang } from '../../data/repos/plans';
import { updateSettings } from '../../data/repos/setup';
import { equalShares, knownPeople, splitRemainder, utangPaid, utangRemaining } from '../../domain/utang';
import type { Split, Utang as UtangT } from '../../domain/types';
import { daysBetween, fmtDate } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { centsToInput, formatMoney, parseMoneyInput } from '../../lib/money';
import { copyText } from '../../lib/share';

type Tab = 'owes_me' | 'i_owe' | 'splits';

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 font-display font-bold text-ink-2">
      {name.trim()[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

function WalletPicker({ value, onChange, allowNone, noneLabel }: { value: string | null; onChange: (v: string | null) => void; allowNone?: boolean; noneLabel?: string }) {
  const { activeWallets } = useData();
  return (
    <div role="group" aria-label="Wallet" className="flex flex-wrap gap-2">
      {activeWallets
        .filter((w) => w.kind !== 'bills_pot')
        .map((w) => (
          <Chip key={w.id} selected={value === w.id} onClick={() => onChange(w.id)}>
            <Swatch color={w.color} />
            {w.name}
          </Chip>
        ))}
      {allowNone && (
        <Chip selected={value === null} onClick={() => onChange(null)}>
          {noneLabel ?? "Don't log it"}
        </Chip>
      )}
    </div>
  );
}

function UtangForm({ direction, onClose, existing }: { direction: 'owes_me' | 'i_owe'; onClose: () => void; existing?: UtangT }) {
  const { data, today } = useData();
  const people = knownPeople(data.utang);
  const [dir, setDir] = useState(existing?.direction ?? direction);
  const [person, setPerson] = useState(existing?.person ?? '');
  const [amount, setAmount] = useState(existing ? centsToInput(existing.amount) : '');
  const [reason, setReason] = useState(existing?.reason ?? '');
  const [date, setDate] = useState(existing?.date ?? today);
  const [due, setDue] = useState(existing?.dueDate ?? '');
  const [err, setErr] = useState<Record<string, string>>({});
  const cents = parseMoneyInput(amount) ?? 0;
  const matches = person.trim() ? people.filter((p) => p.toLowerCase().startsWith(person.trim().toLowerCase()) && p !== person.trim()).slice(0, 4) : people.slice(0, 6);
  const save = async () => {
    const e: Record<string, string> = {};
    if (!person.trim()) e.person = 'Add a name';
    if (cents <= 0) e.amount = "Amount can't be zero";
    setErr(e);
    if (Object.keys(e).length) return;
    const u: UtangT = {
      id: existing?.id ?? newId(),
      direction: dir,
      person: person.trim(),
      amount: cents,
      reason: reason.trim() || undefined,
      date,
      dueDate: due || undefined,
      payments: existing?.payments ?? [],
      splitId: existing?.splitId,
      status: existing?.status ?? 'open'
    };
    onClose();
    await withUndo(existing ? 'Saved' : 'Utang added', () => saveUtang(u));
  };
  return (
    <Sheet open onClose={onClose} title={existing ? 'Edit utang' : 'Add utang'} footer={
        <div className="flex gap-2">
          {existing && (
            <Button
              variant="danger"
              aria-label="Delete utang"
              className="w-14 px-0"
              onClick={() => {
                onClose();
                void withUndo('Utang deleted', () => deleteUtang(existing.id));
              }}
            >
              <Trash2 size={20} aria-hidden="true" />
            </Button>
          )}
          <Button block onClick={save}>
            {existing ? 'Save' : 'Add'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented
          label="Who owes"
          value={dir}
          onChange={setDir}
          options={[
            { value: 'owes_me', label: 'They owe me' },
            { value: 'i_owe', label: 'I owe them' }
          ]}
        />
        <div>
          <Field label="Name" value={person} onChange={(e) => setPerson(e.target.value)} error={err.person} autoComplete="off" placeholder="Mika" />
          {matches.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {matches.map((p) => (
                <Chip key={p} onClick={() => setPerson(p)}>
                  {p}
                </Chip>
              ))}
            </div>
          )}
        </div>
        <MoneyField label="Amount" value={amount} onChange={setAmount} error={err.amount} />
        <Field label="What for? (optional)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pizza night" />
        <Field label="Date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <Field label="Pay back by (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} hint="With a date, it shows in the planner and calendar." />
      </div>
    </Sheet>
  );
}

function PaySheet({ u, onClose }: { u: UtangT; onClose: () => void }) {
  const { data, today, defaultWalletId } = useData();
  const rem = utangRemaining(u);
  const [amount, setAmount] = useState(centsToInput(rem));
  const [walletId, setWalletId] = useState<string | null>(defaultWalletId || null);
  const [date, setDate] = useState(today);
  const cents = parseMoneyInput(amount) ?? 0;
  const otherIn = data.categories.find((c) => c.type === 'income' && c.name === 'Other');
  const otherOut = data.categories.find((c) => c.type === 'expense' && c.name === 'Other');
  const pay = async () => {
    if (cents <= 0) return;
    onClose();
    await withUndo(cents >= rem ? `${u.person} is settled` : 'Payment saved', () => payUtang(u.id, Math.min(cents, rem), date, walletId, otherIn?.id, otherOut?.id));
  };
  const owesMe = u.direction === 'owes_me';
  // A split that counts only my share: this is my own money coming back, not money in.
  const billId = data.splits.find((s) => s.id === u.splitId)?.transactionId;
  const shared = owesMe && data.transactions.some((t) => t.id === billId && t.notMine !== undefined);
  return (
    <Sheet
      open
      onClose={onClose}
      title={owesMe ? `${u.person} paid you` : `You paid ${u.person}`}
      footer={
        <Button block onClick={pay} disabled={cents <= 0}>
          {cents >= rem ? 'Mark as paid' : 'Save partial payment'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-ink-2">
          <Amount value={rem} /> left{u.reason ? ` for ${u.reason}` : ''}.
        </p>
        <MoneyField label="How much" value={amount} onChange={setAmount} hint={cents < rem ? 'A partial payment keeps the rest open.' : undefined} />
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">{owesMe ? 'Where did the money go?' : 'Paid from'}</p>
          <WalletPicker value={walletId} onChange={setWalletId} allowNone />
          <p className="mt-2 px-1 text-[0.8125rem] text-ink-2">
            {!walletId
              ? 'Only marks it paid. Your balances stay the same.'
              : shared
                ? "Your balance goes up. It isn't counted as money in, since only your share was your spending."
                : owesMe
                  ? 'Logged as money in, so your balance goes up.'
                  : 'Logged as an expense.'}
          </p>
        </div>
        <Field label="Date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>
    </Sheet>
  );
}

function SplitForm({ onClose }: { onClose: () => void }) {
  const { data, today, defaultWalletId } = useData();
  const toast = useUI((s) => s.toast);
  const people = knownPeople(data.utang);
  const [title, setTitle] = useState('');
  const [total, setTotal] = useState('');
  const [paidByMe, setPaidByMe] = useState(true);
  const [payer, setPayer] = useState('');
  const [walletId, setWalletId] = useState<string | null>(defaultWalletId || null);
  const [names, setNames] = useState<string[]>(['']);
  const nameRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [method, setMethod] = useState<'equal' | 'custom'>('equal');
  const [custom, setCustom] = useState<Record<number, string>>({});
  const [myShare, setMyShare] = useState('');
  const [err, setErr] = useState('');
  const t = parseMoneyInput(total) ?? 0;
  const others = names.map((n) => n.trim()).filter(Boolean);
  const count = others.length + 1;
  const eq = equalShares(t, count);
  const shares = method === 'equal' ? eq : [parseMoneyInput(myShare) ?? 0, ...names.map((n, i) => (n.trim() ? parseMoneyInput(custom[i] ?? '') ?? 0 : null)).filter((x): x is number => x !== null)];
  const remainder = splitRemainder(t, shares);
  const food = data.categories.find((c) => c.type === 'expense' && c.name === 'Food');
  const mineOnly = data.settings.splitMyShareOnly;

  const save = async () => {
    if (!title.trim()) return setErr('Give it a name, like "Samgyup Friday"');
    if (t <= 0) return setErr("Total can't be zero");
    if (!others.length) return setErr('Add at least one other person');
    if (!paidByMe && !payer.trim()) return setErr('Who paid the bill?');
    if (paidByMe && !walletId) return setErr('Pick the wallet you paid from');
    if (remainder !== 0) return setErr(remainder > 0 ? `${formatMoney(remainder)} still needs a share` : `Shares are ${formatMoney(-remainder)} over the total`);
    const split: Split = {
      id: newId(),
      title: title.trim(),
      total: t,
      paidByMe,
      paidFromWalletId: paidByMe ? walletId ?? undefined : undefined,
      method,
      date: today,
      people: [{ name: 'Me', share: shares[0], isMe: true }, ...others.map((n, i) => ({ name: n, share: shares[i + 1], isMe: false }))]
    };
    onClose();
    const undo = await createSplit(split, payer.trim(), food?.id, mineOnly);
    toast(paidByMe ? `Split saved. ${others.length} ${others.length === 1 ? 'person owes' : 'people owe'} you.` : `Split saved. You owe ${payer.trim()}.`, async () => {
      await undo();
      toast('Undone');
    });
  };

  return (
    <Sheet open onClose={onClose} title="Split a bill" tall footer={<Button block onClick={save}>Save split</Button>}>
      <div className="flex flex-col gap-4">
        <Field label="What was it?" value={title} onChange={(e) => (setTitle(e.target.value), setErr(''))} placeholder="Samgyup Friday" />
        <MoneyField label="Total bill" value={total} onChange={(v) => (setTotal(v), setErr(''))} />
        <Segmented
          label="Who paid"
          value={paidByMe ? 'me' : 'them'}
          onChange={(v) => setPaidByMe(v === 'me')}
          options={[
            { value: 'me', label: 'I paid' },
            { value: 'them', label: 'Someone else paid' }
          ]}
        />
        {paidByMe ? (
          <div>
            <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Paid from</p>
            <WalletPicker value={walletId} onChange={setWalletId} />
            <ul className="m-0 mt-3 list-none rounded-[20px] bg-surface px-4">
              <Toggle
                label="Count only my share as spending"
                sub={mineOnly ? "Friends' shares are owed to you. Getting paid back isn't counted as money in." : 'The full bill is your spending. When friends pay you back, it counts as money in.'}
                checked={mineOnly}
                onChange={(v) => void updateSettings({ splitMyShareOnly: v })}
              />
            </ul>
          </div>
        ) : (
          <Field label="Who paid?" value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Paolo" autoComplete="off" />
        )}
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">People besides you</p>
          <div className="flex flex-col gap-2">
            {names.map((n, i) => (
              <div key={i} className="flex gap-2">
                <input
                  ref={(el) => {
                    nameRefs.current[i] = el;
                  }}
                  aria-label={`Person ${i + 1} name`}
                  value={n}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder="Name"
                  autoComplete="off"
                  list="people-list"
                  className="min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 outline-none placeholder:text-ink-3 focus:border-ink-2"
                />
                {method === 'custom' && (
                  <span className="flex min-h-12 w-28 items-center rounded-2xl border border-line bg-surface px-3">
                    <span className="num mr-0.5 text-ink-2" aria-hidden="true">
                      ₱
                    </span>
                    <input
                      aria-label={`${n || 'Person ' + (i + 1)} share`}
                      inputMode="decimal"
                      value={custom[i] ?? ''}
                      onChange={(e) => setCustom({ ...custom, [i]: e.target.value.replace(/[^\d.]/g, '') })}
                      className="num w-full min-w-0 bg-transparent outline-none"
                    />
                  </span>
                )}
                <button type="button" aria-label="Remove person" onClick={() => {
                    setNames(names.length > 1 ? names.filter((_, j) => j !== i) : ['']);
                    // Keep custom shares lined up with the names that remain.
                    const next: Record<number, string> = {};
                    names.forEach((_, j) => {
                      if (j < i && custom[j] !== undefined) next[j] = custom[j];
                      if (j > i && custom[j] !== undefined) next[j - 1] = custom[j];
                    });
                    setCustom(next);
                  }} className="grid size-12 shrink-0 place-items-center rounded-2xl text-ink-3">
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            ))}
            <datalist id="people-list">
              {people.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <Button
              variant="plain"
              onClick={() => {
                const at = names.length;
                setNames([...names, '']);
                requestAnimationFrame(() => nameRefs.current[at]?.focus());
              }}
            >
              <UserPlus size={18} aria-hidden="true" />
              Add person
            </Button>
          </div>
        </div>
        <Segmented
          label="How to split"
          value={method}
          onChange={setMethod}
          options={[
            { value: 'equal', label: 'Equally' },
            { value: 'custom', label: 'Custom amounts' }
          ]}
        />
        {method === 'custom' && <MoneyField label="Your share" value={myShare} onChange={setMyShare} />}
        <div className="rounded-2xl bg-surface p-4" aria-live="polite">
          {method === 'equal' ? (
            <p>
              {count} people, <Amount value={eq[0] ?? 0} /> each{eq.length > 1 && eq[eq.length - 1] !== eq[0] ? ' (the last share takes the extra centavos)' : ''}.
            </p>
          ) : (
            <p className={remainder === 0 ? 'text-income-text' : 'text-ink'}>
              {remainder === 0 ? (
                'Shares add up to the total.'
              ) : remainder > 0 ? (
                <>
                  <Amount value={remainder} /> left to assign
                </>
              ) : (
                <>
                  <Amount value={-remainder} /> over the total
                </>
              )}
            </p>
          )}
        </div>
        {err && (
          <p role="alert" className="px-1 font-semibold text-danger-text">
            {err}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function UtangRow({ u }: { u: UtangT }) {
  const { today } = useData();
  const toast = useUI((s) => s.toast);
  const [paying, setPaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const rem = utangRemaining(u);
  const age = daysBetween(u.date, today);
  const owesMe = u.direction === 'owes_me';
  const overdue = u.status === 'open' && u.dueDate && u.dueDate < today;
  const remind = async () => {
    const first = u.person.split(' ')[0];
    const text = `Hi ${first}! Just a reminder for the ${formatMoney(rem, { hideZeroCents: true })}${u.reason ? ` from ${u.reason}` : ''}. Thank you!`;
    const ok = await copyText(text);
    toast(ok ? 'Reminder copied. Paste it in your chat.' : "Couldn't copy. Try again.");
  };
  return (
    <li className="rounded-[20px] bg-surface p-4">
      <div className="flex items-center gap-3">
        <Avatar name={u.person} />
        <button type="button" onClick={() => setEditing(true)} className="min-w-0 flex-1 text-left">
          <span className="block truncate font-semibold">{u.person}</span>
          <span className="block truncate text-[0.8125rem] text-ink-2">
            {u.reason ? `${u.reason}, ` : ''}
            {u.status === 'settled' ? 'settled' : age === 0 ? 'today' : age === 1 ? '1 day ago' : `${age} days ago`}
            {overdue && <span className="font-semibold text-danger-text">, past due</span>}
          </span>
        </button>
        <span className="text-right">
          <span className={`num block text-[1.0625rem] ${owesMe && u.status === 'open' ? 'text-income-text' : ''}`}>
            <Amount value={u.status === 'open' ? rem : u.amount} />
          </span>
          {utangPaid(u) > 0 && u.status === 'open' && (
            <span className="block text-[0.75rem] text-ink-3">
              of <Amount value={u.amount} />
            </span>
          )}
        </span>
      </div>
      {u.status === 'open' && (
        <div className="mt-3 flex gap-2">
          {owesMe && (
            <Button variant="plain" onClick={remind} className="px-3" aria-label={`Copy a reminder for ${u.person}`}>
              <Copy size={17} aria-hidden="true" />
              Remind
            </Button>
          )}
          <Button block onClick={() => setPaying(true)}>
            {owesMe ? 'They paid' : 'I paid'}
          </Button>
        </div>
      )}
      {paying && <PaySheet u={u} onClose={() => setPaying(false)} />}
      {editing && <UtangForm direction={u.direction} existing={u} onClose={() => setEditing(false)} />}
    </li>
  );
}

export function Utang() {
  const { data, d } = useData();
  const [tab, setTab] = useState<Tab>('owes_me');
  const [adding, setAdding] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const list = useMemo(
    () =>
      data.utang
        .filter((u) => u.direction === tab && (showSettled || u.status === 'open'))
        .sort((a, b) => (a.status !== b.status ? (a.status === 'open' ? -1 : 1) : a.date < b.date ? 1 : -1)),
    [data.utang, tab, showSettled]
  );
  const splits = [...data.splits].sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <Page>
      <PageHeader
        title="Utang and splits"
        action={
          <button type="button" onClick={() => (tab === 'splits' ? setSplitting(true) : setAdding(true))} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
            <Plus size={18} aria-hidden="true" />
            {tab === 'splits' ? 'Split a bill' : 'Add'}
          </button>
        }
      />
      <section className="flex rounded-[20px] bg-surface px-4 py-3" aria-label="Totals">
        <span className="flex-1">
          <span className="block text-[0.8125rem] text-ink-2">Owed to you</span>
          <span className="num block text-[1.0625rem] text-income-text">
            <Amount value={d.utang.owedToMe} />
          </span>
        </span>
        <span className="mx-4 h-9 w-px bg-line" aria-hidden="true" />
        <span className="flex-1">
          <span className="block text-[0.8125rem] text-ink-2">You owe</span>
          <span className="num block text-[1.0625rem]">
            <Amount value={d.utang.iOwe} />
          </span>
        </span>
      </section>
      <Segmented
        label="Show"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'owes_me', label: 'Owes me' },
          { value: 'i_owe', label: 'I owe' },
          { value: 'splits', label: 'Splits' }
        ]}
      />
      {tab === 'splits' ? (
        splits.length ? (
          <ul className="flex list-none flex-col gap-2">
            {splits.map((s) => (
              <li key={s.id} className="rounded-[20px] bg-surface p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{s.title}</p>
                    <p className="text-[0.8125rem] text-ink-2">
                      {fmtDate(s.date, 'd MMM')}, {s.paidByMe ? 'you paid' : 'someone else paid'}, {s.people.length} people
                    </p>
                  </div>
                  <span className="num">
                    <Amount value={s.total} />
                  </span>
                </div>
                <div className="mt-2 flex items-end justify-between gap-3">
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem] text-ink-2">
                    {s.people.map((p, i) => (
                      <li key={i}>
                        {p.isMe ? 'You' : p.name} <Amount value={p.share} />
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    aria-label={`Delete split ${s.title}`}
                    onClick={() => {
                      const paidBack = data.utang.some((u) => u.splitId === s.id && u.payments.some((x) => x.transactionId));
                      void withUndo(paidBack ? 'Split deleted. Payments already logged stay in your history.' : 'Split deleted', () => deleteSplit(s.id));
                    }}
                    className="-mr-2 -mb-2 grid size-11 shrink-0 place-items-center rounded-xl text-ink-2"
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState art={<ArtHands />} title="No splits yet" body="Split a bill with friends and Baon keeps track of who owes what." action={<Button onClick={() => setSplitting(true)}>Split a bill</Button>} />
        )
      ) : list.length ? (
        <ul className="flex list-none flex-col gap-2">
          {list.map((u) => (
            <UtangRow key={u.id} u={u} />
          ))}
        </ul>
      ) : (
        <EmptyState
          art={<ArtHands />}
          title={tab === 'owes_me' ? 'Nobody owes you' : "You don't owe anyone"}
          body={tab === 'owes_me' ? 'When you lend money or pay for friends, add it here so you remember.' : 'Borrowed from a friend? Add it so it shows in your plan.'}
          action={<Button onClick={() => setAdding(true)}>Add utang</Button>}
        />
      )}
      {tab !== 'splits' && data.utang.some((u) => u.direction === tab && u.status === 'settled') && (
        <ul className="m-0 list-none rounded-[20px] bg-surface px-4">
          <Toggle label="Show settled" checked={showSettled} onChange={setShowSettled} />
        </ul>
      )}
      {adding && <UtangForm direction={tab === 'i_owe' ? 'i_owe' : 'owes_me'} onClose={() => setAdding(false)} />}
      {splitting && <SplitForm onClose={() => setSplitting(false)} />}
    </Page>
  );
}
