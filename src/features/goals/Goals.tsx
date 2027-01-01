import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../../app/data';
import { useUI, withUndo } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { ArtJar } from '../../components/ui/Art';
import { Icon, PICKABLE_ICONS } from '../../components/ui/Icon';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, EmptyState, Field, MoneyField, Page, PageHeader, Progress, Segmented, Swatch } from '../../components/ui/ui';
import { deleteGoal, markGoalBought, moveGoalMoney, saveGoal } from '../../data/repos/plans';
import type { Goal } from '../../domain/types';
import { daysBetween, fmtDate } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { useOnce } from '../../lib/useOnce';
import { centsToInput, parseMoneyInput } from '../../lib/money';

function GoalForm({ existing, onClose }: { existing?: Goal; onClose: () => void }) {
  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState(existing ? centsToInput(existing.target) : '');
  const [date, setDate] = useState(existing?.targetDate ?? '');
  const [icon, setIcon] = useState(existing?.icon ?? 'target');
  const [err, setErr] = useState<Record<string, string>>({});
  const save = async () => {
    const t = parseMoneyInput(target) ?? 0;
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'Name your goal';
    if (t <= 0) e.target = "Target can't be zero";
    setErr(e);
    if (Object.keys(e).length) return;
    onClose();
    await withUndo(existing ? 'Goal saved' : 'Goal added', () =>
      saveGoal({ id: existing?.id ?? newId(), name: name.trim(), target: t, targetDate: date || undefined, color: 'lavender', icon, status: existing?.status ?? 'active', createdOn: existing?.createdOn, boughtOn: existing?.boughtOn })
    );
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Edit goal' : 'New goal'}
      footer={
        <div className="flex gap-2">
          {existing && (
            <Button
              variant="danger"
              className="w-14 px-0"
              aria-label="Delete goal"
              onClick={() => {
                onClose();
                void withUndo('Goal deleted', () => deleteGoal(existing.id));
              }}
            >
              <Trash2 size={20} aria-hidden="true" />
            </Button>
          )}
          <Button block onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="What are you saving for?" value={name} onChange={(e) => setName(e.target.value)} placeholder="New earphones" error={err.name} />
        <MoneyField label="Target" value={target} onChange={setTarget} error={err.target} />
        <Field label="By when? (optional)" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Icon</p>
          <div role="radiogroup" aria-label="Icon" className="grid grid-cols-7 gap-2">
            {PICKABLE_ICONS.slice(0, 21).map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={icon === i}
                aria-label={i.replace(/-/g, ' ')}
                onClick={() => setIcon(i)}
                className={`grid aspect-square place-items-center rounded-xl ${icon === i ? 'bg-ink-fill text-on-ink-fill' : 'bg-surface text-ink-2'}`}
              >
                <Icon name={i} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function MoneySheet({ goal, saved, onClose }: { goal: Goal; saved: number; onClose: () => void }) {
  const { d, today, activeWallets, defaultWalletId } = useData();
  const once = useOnce();
  const celebrate = useUI((s) => s.celebrate);
  const toast = useUI((s) => s.toast);
  const [mode, setMode] = useState<'add' | 'take'>('add');
  const sources = activeWallets.filter((w) => w.kind !== 'bills_pot');
  const [walletId, setWalletId] = useState(defaultWalletId);
  const [amount, setAmount] = useState('');
  const cents = parseMoneyInput(amount) ?? 0;
  const reservedHere = d.reserves.byWallet.get(walletId ?? '') ?? 0;
  const freeHere = (d.totals.balances.get(walletId ?? '') ?? 0) - reservedHere;
  const go = async () => {
    if (cents <= 0 || !walletId) return;
    const amt = mode === 'add' ? cents : -Math.min(cents, saved);
    const { undo, reached } = await moveGoalMoney(goal.id, walletId, amt, today);
    onClose();
    if (reached) celebrate();
    toast(reached ? `You reached ${goal.name}` : mode === 'add' ? `Added to ${goal.name}` : `Took back from ${goal.name}`, async () => {
      await undo();
      toast('Undone');
    });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={goal.name}
      footer={
        <Button block onClick={() => once(go)} disabled={cents <= 0}>
          <span>
            {mode === 'add' ? 'Set aside' : 'Take back'} <Amount value={cents} />
          </span>
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented
          label="Add or take back"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'add', label: 'Add money' },
            { value: 'take', label: 'Take back' }
          ]}
        />
        <p className="text-ink-2">
          {mode === 'add' ? (
            'The money stays in your wallet but is reserved for this goal, so it no longer counts as spendable.'
          ) : (
            <>
              Moves reserved money back to spendable. <Amount value={saved} /> is saved for this goal.
            </>
          )}
        </p>
        <MoneyField label="Amount" value={amount} onChange={setAmount} autoFocus />
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">{mode === 'add' ? 'From' : 'Back to'}</p>
          <div role="group" aria-label="Wallet" className="flex flex-wrap gap-2">
            {sources.map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name}
              </Chip>
            ))}
          </div>
          {mode === 'add' && cents > freeHere && <p className="mt-2 px-1 text-[0.875rem] text-danger-text">That's more than this wallet has free.</p>}
        </div>
      </div>
    </Sheet>
  );
}

function BoughtSheet({ goal, saved, onClose }: { goal: Goal; saved: number; onClose: () => void }) {
  const { data, today, d, activeWallets, defaultWalletId } = useData();
  const once = useOnce();
  const toast = useUI((s) => s.toast);
  const byWallet = [...d.reserves.byWallet.entries()].filter(([, v]) => v > 0);
  const wallets = data.goalMoves.filter((m) => m.goalId === goal.id).map((m) => m.walletId);
  const live = (id?: string) => (activeWallets.some((w) => w.id === id) ? id : undefined);
  const [walletId, setWalletId] = useState(live(wallets[wallets.length - 1]) ?? live(byWallet[0]?.[0]) ?? defaultWalletId);
  const [amount, setAmount] = useState(centsToInput(saved || goal.target));
  const cat = data.categories.find((c) => c.type === 'expense' && c.name === 'Shopping');
  const go = async () => {
    const cents = parseMoneyInput(amount) ?? 0;
    if (cents <= 0) return;
    const undo = await markGoalBought(goal.id, walletId, cents, today, cat?.id);
    onClose();
    toast(`Enjoy your ${goal.name.toLowerCase()}`, async () => {
      await undo();
      toast('Undone');
    });
  };
  return (
    <Sheet open onClose={onClose} title="Mark as bought" footer={<Button block onClick={() => once(go)}>Log the purchase</Button>}>
      <div className="flex flex-col gap-4">
        <p className="text-ink-2">Logs the purchase as spending and releases the reserved money. The goal moves to your archive.</p>
        <MoneyField label="What it cost" value={amount} onChange={setAmount} />
        <div role="group" aria-label="Paid from" className="flex flex-wrap gap-2">
          {data.wallets
            .filter((w) => !w.archived && w.kind !== 'bills_pot')
            .map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name}
              </Chip>
            ))}
        </div>
      </div>
    </Sheet>
  );
}

function GoalCard({ g }: { g: Goal }) {
  const { d, today } = useData();
  const [money, setMoney] = useState(false);
  const [edit, setEdit] = useState(false);
  const [bought, setBought] = useState(false);
  const saved = Math.max(0, d.reserves.byGoal.get(g.id) ?? 0);
  const pct = Math.min(100, (saved / g.target) * 100);
  const left = Math.max(0, g.target - saved);
  const days = g.targetDate ? daysBetween(today, g.targetDate) : 0;
  const perDay = g.targetDate && days > 0 ? Math.ceil(left / days / 100) * 100 : 0;
  return (
    <li className="rounded-[20px] bg-surface p-4">
      <button type="button" onClick={() => setEdit(true)} className="flex w-full items-center gap-3 text-left">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-goal-tint text-goal-text" aria-hidden="true">
          <Icon name={g.icon} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{g.name}</span>
          <span className="block text-[0.8125rem] text-ink-2">
            {g.status === 'reached' ? 'Reached' : g.targetDate ? `By ${fmtDate(g.targetDate, 'd MMM yyyy')}` : 'No deadline'}
          </span>
        </span>
        <span className="text-right">
          <span className="num block text-[1.0625rem]">
            <Amount value={saved} />
          </span>
          <span className="block text-[0.8125rem] text-ink-2">
            of <Amount value={g.target} whole />
          </span>
        </span>
      </button>
      <div className="mt-3">
        <Progress value={pct} tone="goal" label={`${g.name} ${Math.round(pct)} percent saved`} />
        <p className="mt-2 text-[0.8125rem] text-ink-2">
          {Math.round(pct)}% saved
          {g.status === 'active' && left > 0 && perDay > 0 && (
            <>
              , <Amount value={perDay} whole /> a day gets you there
            </>
          )}
          {g.status === 'active' && g.targetDate && days <= 0 && left > 0 && ', the date has passed, you can change it'}
        </p>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="plain" block onClick={() => setMoney(true)}>
          {g.status === 'reached' ? 'Adjust' : 'Add money'}
        </Button>
        {(g.status === 'reached' || saved > 0) && (
          <Button block variant={g.status === 'reached' ? 'ink' : 'plain'} onClick={() => setBought(true)}>
            Mark as bought
          </Button>
        )}
      </div>
      {money && <MoneySheet goal={g} saved={saved} onClose={() => setMoney(false)} />}
      {edit && <GoalForm existing={g} onClose={() => setEdit(false)} />}
      {bought && <BoughtSheet goal={g} saved={saved} onClose={() => setBought(false)} />}
    </li>
  );
}

export function Goals() {
  const { data, d } = useData();
  const [adding, setAdding] = useState(false);
  const live = data.goals.filter((g) => g.status !== 'archived');
  const done = data.goals.filter((g) => g.status === 'archived');
  return (
    <Page>
      <PageHeader
        title="Goals"
        action={
          <button type="button" onClick={() => setAdding(true)} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
            <Plus size={18} aria-hidden="true" />
            New goal
          </button>
        }
      />
      {live.length > 0 && (
        <section className="rounded-[20px] bg-surface p-4" aria-label="Saved for goals">
          <p className="text-[0.8125rem] text-ink-2">Reserved for goals</p>
          <p className="num text-[1.75rem]">
            <Amount value={d.totals.goalReserve} />
          </p>
          <p className="text-[0.8125rem] text-ink-2">It stays in your wallets but isn't counted as spendable.</p>
        </section>
      )}
      {live.length ? (
        <ul className="flex list-none flex-col gap-3">
          {live.map((g) => (
            <GoalCard key={g.id} g={g} />
          ))}
        </ul>
      ) : (
        <EmptyState art={<ArtJar />} title="Save for something" body="New earphones, a trip home, a buffer for emergencies. Set a target and watch it fill." action={<Button onClick={() => setAdding(true)}>Start a goal</Button>} />
      )}
      {done.length > 0 && (
        <section aria-labelledby="done-h">
          <h2 id="done-h" className="mb-2 px-1 font-display text-[1.0625rem] font-bold">
            Done
          </h2>
          <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
            {done.map((g) => (
              <li key={g.id} className="flex min-h-14 items-center gap-3">
                <Icon name={g.icon} className="text-ink-3" />
                <span className="flex-1">{g.name}</span>
                <span className="text-[0.8125rem] text-ink-2">{g.boughtOn ? `Bought ${fmtDate(g.boughtOn)}` : 'Archived'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {adding && <GoalForm onClose={() => setAdding(false)} />}
    </Page>
  );
}
