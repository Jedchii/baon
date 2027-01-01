import { ArrowLeft, Check, Plus, Share, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Button, Chip, Field, MoneyField, Segmented, Swatch } from '../../components/ui/ui';
import { applyBackup, parseBackup } from '../../data/backup';
import { db } from '../../data/db';
import { buildSchedule } from '../../domain/loans';
import type { Frequency, IncomeInterval, Loan, Recurring, RecurringKind, Wallet, WalletColor } from '../../domain/types';
import { addMonths, fmtDate } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { formatMoney, parseMoneyInput } from '../../lib/money';
import { isIosSafari, isStandalone } from '../../lib/share';

const STEPS = 6;
const EXTRA_COLORS: WalletColor[] = ['lavender', 'pink', 'sky', 'lime', 'coral'];
const SOURCE_PRESETS = ['Mama', 'Papa', 'Lola', 'Lolo', 'Tita', 'Kuya', 'Ate', 'Part-time', 'Scholarship', 'Sold something'];
const PROVIDERS = ['SPayLater', 'TikTok PayLater', 'LazPayLater', 'GGives'];

interface WalletDraft {
  id: string;
  name: string;
  kind: 'cash' | 'emoney' | 'bank';
  color: WalletColor;
  on: boolean;
  balance: string;
  isNew?: boolean;
}
interface LoanDraft {
  provider: string;
  total: string;
  count: string;
  firstDue: string;
}
interface CostDraft {
  key: string;
  name: string;
  kind: RecurringKind;
  frequency: Frequency;
  amount: string;
  on: boolean;
}

function Logo() {
  return (
    <svg width="64" height="64" viewBox="0 0 512 512" aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="var(--primary)" />
      <rect x="150" y="104" width="64" height="300" rx="32" fill="#1F2233" />
      <circle cx="276" cy="318" r="88" fill="none" stroke="#1F2233" strokeWidth="64" />
    </svg>
  );
}

export function Onboarding() {
  const { data, today } = useData();
  const toast = useUI((s) => s.toast);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [wallets, setWallets] = useState<WalletDraft[]>(() =>
    data.wallets
      .filter((w) => w.kind !== 'bills_pot')
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((w) => ({ id: w.id, name: w.name, kind: w.kind as WalletDraft['kind'], color: w.color, on: true, balance: '' }))
  );
  const [newWallet, setNewWallet] = useState('');
  const [interval, setInterval] = useState<IncomeInterval>('weekly');
  const [sources, setSources] = useState<string[]>(['Mama', 'Papa']);
  const [customSource, setCustomSource] = useState('');
  const [loans, setLoans] = useState<LoanDraft[]>([]);
  const [draft, setDraft] = useState<LoanDraft>({ provider: 'SPayLater', total: '', count: '3', firstDue: addMonths(today, 1) });
  const [costs, setCosts] = useState<CostDraft[]>([
    { key: 'fare', name: 'Fare', kind: 'transport', frequency: 'weekdays', amount: '', on: false },
    { key: 'load', name: 'Load', kind: 'load', frequency: 'weekly', amount: '', on: false },
    { key: 'spotify', name: 'Spotify', kind: 'subscription', frequency: 'monthly', amount: '', on: false }
  ]);
  const [err, setErr] = useState('');

  const finish = async (skipAll = false) => {
    const potId = data.wallets.find((w) => w.kind === 'bills_pot')?.id;
    const cats = data.categories;
    const catFor = (k: RecurringKind) =>
      cats.find((c) => c.type === 'expense' && (k === 'transport' ? /transport/i : k === 'load' ? /load/i : k === 'school' ? /school/i : /bill/i).test(c.name))?.id ?? cats[0].id;
    await db.transaction('rw', [db.wallets, db.loans, db.recurring, db.kv], async () => {
      if (!skipAll) {
        let order = 0;
        for (const w of wallets) {
          const bal = parseMoneyInput(w.balance || '0') ?? 0;
          if (w.isNew) {
            if (!w.on) continue;
            const nw: Wallet = { id: w.id, name: w.name, kind: w.kind, color: w.color, icon: 'smartphone', openingBalance: bal, openingDate: today, archived: false, sortOrder: order++ };
            await db.wallets.put(nw);
          } else {
            await db.wallets.update(w.id, { openingBalance: bal, openingDate: today, archived: !w.on, sortOrder: order++ });
          }
        }
        for (const l of loans) {
          const id = newId();
          const total = parseMoneyInput(l.total) ?? 0;
          const n = Math.max(1, parseInt(l.count, 10) || 1);
          const loan: Loan = {
            id,
            provider: l.provider,
            principal: total,
            interest: 0,
            lateFee: { kind: 'fixed', value: 0 },
            plan: n === 1 ? 'full' : 'installments',
            installments: buildSchedule(id, { total, count: n, firstDue: l.firstDue, frequency: 'monthly' }, newId),
            purchaseDate: today,
            status: 'active',
            createdAt: new Date().toISOString()
          };
          await db.loans.put(loan);
        }
        const firstSpend = wallets.find((w) => w.on && w.kind === 'cash')?.id ?? wallets.find((w) => w.on)?.id ?? potId!;
        const firstE = wallets.find((w) => w.on && w.kind === 'emoney')?.id ?? firstSpend;
        for (const c of costs) {
          const amt = parseMoneyInput(c.amount) ?? 0;
          if (!c.on || amt <= 0) continue;
          const r: Recurring = {
            id: newId(),
            name: c.name,
            kind: c.kind,
            amount: amt,
            walletId: c.kind === 'transport' ? firstSpend : firstE,
            categoryId: catFor(c.kind),
            frequency: c.frequency,
            startDate: today,
            autoLog: c.kind === 'subscription',
            active: true,
            createdOn: today
          };
          await db.recurring.put(r);
        }
        const ip = ((await db.kv.get('incomeProfile'))?.value ?? {}) as object;
        await db.kv.put({ key: 'incomeProfile', value: { ...ip, usualInterval: interval, typicalSources: sources.length ? sources : ['Mama', 'Papa'] } });
      }
      const s = ((await db.kv.get('settings'))?.value ?? {}) as object;
      await db.kv.put({ key: 'settings', value: { ...s, onboardingDone: true, name: name.trim() || undefined } });
    });
    window.scrollTo(0, 0);
  };

  const next = () => {
    setErr('');
    if (step === 1 && !wallets.some((w) => w.on)) return setErr('Keep at least one wallet');
    setStep((s) => Math.min(STEPS - 1, s + 1));
    window.scrollTo(0, 0);
  };

  const addLoan = () => {
    const t = parseMoneyInput(draft.total) ?? 0;
    if (t <= 0) return setErr('Enter how much you still owe');
    setErr('');
    setLoans([...loans, draft]);
    setDraft({ provider: 'SPayLater', total: '', count: '3', firstDue: addMonths(today, 1) });
  };

  const titles = ['', 'Your wallets', 'How you get money', 'Any PayLater?', 'Regular costs?', "You're set"];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-5 pt-safe pb-[max(env(safe-area-inset-bottom),20px)]">
      {step > 0 && (
        <div className="flex items-center gap-3 pt-2">
          <button type="button" aria-label="Back" onClick={() => setStep(step - 1)} className="-ml-2 grid size-11 place-items-center rounded-full text-ink-2">
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
          <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS - 1} aria-valuenow={step} aria-label={`Step ${step} of ${STEPS - 1}`}>
            {Array.from({ length: STEPS - 1 }, (_, i) => (
              <span key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? 'bg-ink-fill' : 'bg-line'}`} />
            ))}
          </div>
          {step < STEPS - 1 && (
            <button type="button" onClick={next} className="min-h-11 px-2 font-semibold text-ink-2">
              Skip
            </button>
          )}
        </div>
      )}

      <div className="flex flex-1 flex-col gap-4 pt-4">
        {step === 0 && (
          <div className="flex flex-1 flex-col justify-center gap-5">
            <Logo />
            <h1 className="font-display text-[2.25rem] leading-[1.1] font-extrabold tracking-[-0.02em]">Know what you can spend today.</h1>
            <p className="text-[1.0625rem] text-ink-2">
              Baon keeps your cash, GCash, Maya and PayLater in one place, plans for due dates, and tells you how much is safe to spend. It works offline and stays on your phone.
            </p>
            <Field label="What should we call you? (optional)" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="Bea" />
          </div>
        )}

        {step > 0 && <h1 className="font-display text-[1.875rem] leading-tight font-extrabold tracking-[-0.02em]">{titles[step]}</h1>}

        {step === 1 && (
          <>
            <p className="text-ink-2">Turn on the ones you use and enter what's in them now. You can change these later.</p>
            <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
              {wallets.map((w, i) => (
                <li key={w.id} className="py-3">
                  <label className="flex min-h-11 items-center gap-3">
                    <Swatch color={w.color} />
                    <span className="flex-1 font-semibold">{w.name}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={w.on}
                      onChange={(e) => setWallets(wallets.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))}
                      className="peer sr-only"
                    />
                    <span aria-hidden="true" className={`relative h-[30px] w-[50px] rounded-full transition-colors ${w.on ? 'bg-income' : 'bg-line'}`}>
                      <span className={`absolute top-[3px] size-6 rounded-full bg-white transition-transform ${w.on ? 'translate-x-[23px]' : 'translate-x-[3px]'}`} />
                    </span>
                  </label>
                  {w.on && (
                    <div className="mt-2">
                      <MoneyField label={`In ${w.name} now`} value={w.balance} onChange={(v) => setWallets(wallets.map((x, j) => (j === i ? { ...x, balance: v } : x)))} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = newWallet.trim();
                if (!n) return;
                setWallets([...wallets, { id: newId(), name: n, kind: 'emoney', color: EXTRA_COLORS[wallets.filter((w) => w.isNew).length % EXTRA_COLORS.length], on: true, balance: '', isNew: true }]);
                setNewWallet('');
              }}
            >
              <input
                aria-label="Another e-wallet"
                value={newWallet}
                onChange={(e) => setNewWallet(e.target.value)}
                placeholder="Another e-wallet, like ShopeePay"
                className="min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 outline-none placeholder:text-ink-3"
              />
              <button type="submit" aria-label="Add wallet" className="grid size-12 place-items-center rounded-xl bg-ink-fill text-on-ink-fill">
                <Plus size={20} aria-hidden="true" />
              </button>
            </form>
            <p className="rounded-2xl bg-surface p-4 text-[0.9375rem] text-ink-2">
              There's also a <span className="font-semibold text-ink">For bills</span> pot. Money you move there is kept for PayLater and bills, so you don't spend it by accident.
            </p>
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-ink-2">This helps Baon guess when your next allowance comes, so it can spread your money over the days.</p>
            <div>
              <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Money usually comes in</p>
              <div role="radiogroup" aria-label="Money usually comes in" className="flex flex-wrap gap-2">
                {(
                  [
                    ['daily', 'Daily'],
                    ['weekly', 'Weekly'],
                    ['biweekly', 'Every 2 weeks'],
                    ['monthly', 'Monthly'],
                    ['irregular', 'No fixed time']
                  ] as Array<[IncomeInterval, string]>
                ).map(([v, l]) => (
                  <Chip key={v} selected={interval === v} onClick={() => setInterval(v)}>
                    {l}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Who or where it usually comes from</p>
              <div role="group" aria-label="Sources" className="flex flex-wrap gap-2">
                {[...new Set([...SOURCE_PRESETS, ...sources])].map((s) => (
                  <Chip key={s} selected={sources.includes(s)} onClick={() => setSources(sources.includes(s) ? sources.filter((x) => x !== s) : [...sources, s])}>
                    {sources.includes(s) && <Check size={16} aria-hidden="true" />}
                    {s}
                  </Chip>
                ))}
              </div>
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = customSource.trim();
                  if (v && !sources.includes(v)) setSources([...sources, v]);
                  setCustomSource('');
                }}
              >
                <input
                  aria-label="Another source"
                  value={customSource}
                  onChange={(e) => setCustomSource(e.target.value)}
                  placeholder="Another source"
                  className="min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 outline-none placeholder:text-ink-3"
                />
                <button type="submit" aria-label="Add source" className="grid size-12 place-items-center rounded-xl bg-ink-fill text-on-ink-fill">
                  <Plus size={20} aria-hidden="true" />
                </button>
              </form>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p className="text-ink-2">Add loans you're paying now. You can add interest and late fees later from the Loans tab.</p>
            {loans.length > 0 && (
              <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
                {loans.map((l, i) => (
                  <li key={i} className="flex min-h-14 items-center gap-3">
                    <span className="flex-1">
                      <span className="block font-semibold">{l.provider}</span>
                      <span className="block text-[0.8125rem] text-ink-2">
                        {formatMoney(parseMoneyInput(l.total) ?? 0)}, {l.count === '1' ? 'pay in full' : `${l.count} payments`}, first {fmtDate(l.firstDue)}
                      </span>
                    </span>
                    <button type="button" aria-label={`Remove ${l.provider}`} onClick={() => setLoans(loans.filter((_, j) => j !== i))} className="grid size-11 place-items-center text-ink-3">
                      <X size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4">
              <div role="group" aria-label="Provider" className="flex flex-wrap gap-2">
                {PROVIDERS.map((p) => (
                  <Chip key={p} selected={draft.provider === p} onClick={() => setDraft({ ...draft, provider: p })}>
                    {p}
                  </Chip>
                ))}
              </div>
              <MoneyField label="How much you still owe" value={draft.total} onChange={(v) => setDraft({ ...draft, total: v })} />
              <div>
                <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Payments left</p>
                <Segmented
                  label="Payments left"
                  value={draft.count}
                  onChange={(v) => setDraft({ ...draft, count: v })}
                  options={['1', '2', '3', '6', '12'].map((v) => ({ value: v, label: v === '1' ? 'One' : v }))}
                />
              </div>
              <Field label="Next due date" type="date" value={draft.firstDue} onChange={(e) => setDraft({ ...draft, firstDue: e.target.value })} />
              <Button variant="plain" onClick={addLoan}>
                <Plus size={18} aria-hidden="true" />
                Add this loan
              </Button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <p className="text-ink-2">Turn on what you pay regularly. Fare is set aside daily; subscriptions log themselves.</p>
            <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
              {costs.map((c, i) => (
                <li key={c.key} className="py-3">
                  <label className="flex min-h-11 items-center gap-3">
                    <span className="flex-1">
                      <span className="block font-semibold">{c.name}</span>
                      <span className="block text-[0.8125rem] text-ink-2">{c.frequency === 'weekdays' ? 'Every school day' : c.frequency === 'weekly' ? 'Every week' : 'Every month'}</span>
                    </span>
                    <input type="checkbox" role="switch" checked={c.on} onChange={(e) => setCosts(costs.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} className="peer sr-only" />
                    <span aria-hidden="true" className={`relative h-[30px] w-[50px] rounded-full transition-colors ${c.on ? 'bg-income' : 'bg-line'}`}>
                      <span className={`absolute top-[3px] size-6 rounded-full bg-white transition-transform ${c.on ? 'translate-x-[23px]' : 'translate-x-[3px]'}`} />
                    </span>
                  </label>
                  {c.on && (
                    <div className="mt-2 flex flex-col gap-2">
                      <Field label="Name" value={c.name} onChange={(e) => setCosts(costs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                      <MoneyField label={c.frequency === 'weekdays' ? 'Per day' : 'Each time'} value={c.amount} onChange={(v) => setCosts(costs.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-[0.9375rem] text-ink-2">More can be added any time in More, then Recurring.</p>
          </>
        )}

        {step === 5 && (
          <div className="flex flex-col gap-4">
            <p className="text-[1.0625rem] text-ink-2">Log what you spend with the + button. Three taps: amount, category, save.</p>
            {isIosSafari() && !isStandalone() && (
              <section className="flex items-start gap-3 rounded-[20px] bg-surface p-4">
                <Share size={22} className="mt-0.5 shrink-0 text-info-text" aria-hidden="true" />
                <p>
                  <span className="font-semibold">Add Baon to your Home Screen.</span> Tap the Share button in Safari, scroll, then tap Add to Home Screen. It opens full screen like an app and works offline.
                </p>
              </section>
            )}
            <p className="rounded-[20px] bg-surface p-4 text-[0.9375rem] text-ink-2">Your data stays on this phone. Make a backup now and then from Settings so you never lose it.</p>
          </div>
        )}

        {err && (
          <p role="alert" className="px-1 font-semibold text-danger-text">
            {err}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 flex flex-col gap-2 bg-bg pt-4 pb-2">
        {step === 0 ? (
          <>
            <Button onClick={next}>Get started</Button>
            <div className="flex justify-between">
              <button type="button" onClick={() => finish(true)} className="min-h-11 px-1 font-semibold text-ink-2">
                Skip setup
              </button>
              <button type="button" onClick={() => fileRef.current?.click()} className="min-h-11 px-1 font-semibold text-primary-text">
                Restore a backup
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Choose backup file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const r = parseBackup(await f.text());
                if (!r.ok) return setErr(r.error);
                await applyBackup(r.preview.backup, 'replace');
                toast(`Restored ${r.preview.counts.transactions} entries`);
              }}
            />
          </>
        ) : step === STEPS - 1 ? (
          <Button onClick={() => finish()}>Open Baon</Button>
        ) : (
          <Button onClick={next}>Continue</Button>
        )}
      </div>
    </main>
  );
}
