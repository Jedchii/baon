import { RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { Button, Chip, Field, MoneyField, Page, PageHeader, Segmented } from '../../components/ui/ui';
import { saveLoan } from '../../data/repos/loans';
import { buildSchedule, interestFromMonthlyRate, type LoanFrequency } from '../../domain/loans';
import type { Loan, LoanInstallment } from '../../domain/types';
import { addMonths, daysBetween, fmtDate, isLocalDate } from '../../lib/dates';
import { newId } from '../../lib/ids';
import { centsToInput, formatMoney, parseMoneyInput } from '../../lib/money';

const PROVIDERS = ['SPayLater', 'TikTok PayLater', 'LazPayLater', 'GGives', 'Atome', 'Home Credit'];

function Label({ children }: { children: string }) {
  return <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">{children}</p>;
}

export function LoanForm() {
  const { id } = useParams();
  const { data, today } = useData();
  const nav = useNavigate();
  const toast = useUI((s) => s.toast);
  const existing = id ? data.loans.find((l) => l.id === id) : undefined;
  const hasPayments = !!existing?.installments.some((i) => i.paidAt);

  const [loanId] = useState(existing?.id ?? newId());
  const [provider, setProvider] = useState(existing ? (PROVIDERS.includes(existing.provider) ? existing.provider : 'Other') : 'SPayLater');
  const [custom, setCustom] = useState(existing && !PROVIDERS.includes(existing.provider) ? existing.provider : '');
  const [label, setLabel] = useState(existing?.label ?? '');
  const [plan, setPlan] = useState<'full' | 'installments'>(existing?.plan ?? 'installments');
  const [principal, setPrincipal] = useState(existing ? centsToInput(existing.principal) : '');
  const [interestMode, setInterestMode] = useState<'total' | 'rate'>('total');
  const [interest, setInterest] = useState(existing ? centsToInput(existing.interest) : '');
  const [rate, setRate] = useState('');
  const [count, setCount] = useState(existing ? String(existing.installments.length) : '3');
  const [freq, setFreq] = useState<LoanFrequency>(
    existing && existing.installments.length > 1 && daysBetween(existing.installments[0].dueDate, existing.installments[1].dueDate) === 14 ? 'biweekly' : 'monthly'
  );
  const [firstDue, setFirstDue] = useState(existing?.installments[0]?.dueDate ?? addMonths(today, 1));
  const [feeKind, setFeeKind] = useState<'fixed' | 'percent'>(existing?.lateFee.kind ?? 'fixed');
  const [feeValue, setFeeValue] = useState(existing ? (existing.lateFee.kind === 'fixed' ? centsToInput(existing.lateFee.value) : String(existing.lateFee.value)) : '');
  const [purchaseDate, setPurchaseDate] = useState(existing?.purchaseDate ?? today);
  const [note, setNote] = useState(existing?.note ?? '');
  const [schedule, setSchedule] = useState<LoanInstallment[]>(existing?.installments ?? []);
  const [customized, setCustomized] = useState(!!existing);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const p = parseMoneyInput(principal) ?? 0;
  const n = plan === 'full' ? 1 : Math.max(1, Math.min(48, parseInt(count, 10) || 0));
  const interestCents = interestMode === 'total' ? parseMoneyInput(interest) ?? 0 : interestFromMonthlyRate(p, parseFloat(rate) || 0, plan === 'full' ? 1 : n);
  const total = p + interestCents;

  const generated = useMemo(
    () => (p > 0 && isLocalDate(firstDue) ? buildSchedule(loanId, { total, count: n, firstDue, frequency: freq }, newId) : []),
    [p, total, n, firstDue, freq, loanId]
  );

  useEffect(() => {
    if (!customized) setSchedule(generated);
  }, [generated, customized]);

  const scheduleTotal = schedule.reduce((s, i) => s + i.amount, 0);

  const editRow = (idx: number, patch: Partial<LoanInstallment>) => {
    setCustomized(true);
    setSchedule((s) => s.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
  };

  const save = async () => {
    const e: Record<string, string> = {};
    const prov = provider === 'Other' ? custom.trim() : provider;
    if (!prov) e.provider = 'Name the PayLater or lender';
    if (p <= 0) e.principal = "Amount can't be zero";
    if (!schedule.length) e.schedule = 'Add a due date';
    if (schedule.some((i) => !isLocalDate(i.dueDate))) e.schedule = 'Every payment needs a date';
    if (schedule.some((i) => i.amount <= 0)) e.schedule = "A payment can't be zero";
    const fv = feeKind === 'fixed' ? parseMoneyInput(feeValue || '0') : parseFloat(feeValue || '0');
    if (fv === null || Number.isNaN(fv) || fv < 0) e.fee = 'Enter a late fee or leave it empty';
    setErrors(e);
    if (Object.keys(e).length) return;
    const sorted = [...schedule].sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)).map((x, i) => ({ ...x, index: i + 1, loanId }));
    const loan: Loan = {
      id: loanId,
      provider: prov,
      label: label.trim() || undefined,
      principal: p,
      interest: customized ? Math.max(0, scheduleTotal - p) : interestCents,
      lateFee: { kind: feeKind, value: fv ?? 0 },
      plan,
      installments: sorted,
      purchaseDate,
      status: existing?.status ?? 'active',
      note: note.trim() || undefined,
      createdAt: existing?.createdAt
    };
    await saveLoan(loan);
    toast(existing ? 'Loan updated' : `${prov} added`);
    nav(`/loans/${loanId}`, { replace: true });
  };

  return (
    <Page>
      <PageHeader title={existing ? 'Edit loan' : 'Add a loan'} />
      <section className="flex flex-col gap-4">
        <div>
          <Label>Which PayLater?</Label>
          <div role="group" aria-label="Provider" className="flex flex-wrap gap-2">
            {[...PROVIDERS, 'Other'].map((x) => (
              <Chip key={x} selected={provider === x} onClick={() => setProvider(x)}>
                {x}
              </Chip>
            ))}
          </div>
          {provider === 'Other' && (
            <Field className="mt-3" label="Name" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Like Billease or a friend" error={errors.provider} />
          )}
        </div>
        <Field label="What was it for? (optional)" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Earphones from Shopee" />
        <Segmented
          label="How you'll pay"
          value={plan}
          onChange={(v) => {
            if (hasPayments) return;
            setPlan(v);
            setCustomized(false);
          }}
          options={[
            { value: 'installments', label: 'Installments' },
            { value: 'full', label: 'Pay in full' }
          ]}
        />
        <MoneyField
          label="Price (before interest)"
          value={principal}
          onChange={(v) => {
            setPrincipal(v);
            if (!hasPayments) setCustomized(false);
          }}
          error={errors.principal}
        />
        <div className="flex flex-col gap-2">
          <Segmented
            label="Interest"
            value={interestMode}
            onChange={(v) => {
              setInterestMode(v);
              if (!hasPayments) setCustomized(false);
            }}
            options={[
              { value: 'total', label: 'Total fee in ₱' },
              { value: 'rate', label: 'Rate per month' }
            ]}
          />
          {interestMode === 'total' ? (
            <MoneyField
              label="Interest and fees, total"
              value={interest}
              onChange={(v) => {
                setInterest(v);
                if (!hasPayments) setCustomized(false);
              }}
              hint="Leave empty if there's none"
            />
          ) : (
            <Field
              label="Interest rate per month (%)"
              inputMode="decimal"
              value={rate}
              onChange={(e) => {
                setRate(e.target.value.replace(/[^\d.]/g, ''));
                if (!hasPayments) setCustomized(false);
              }}
              placeholder="3"
              hint={p > 0 ? `That's ${formatMoney(interestCents)} in total` : undefined}
            />
          )}
        </div>
        {plan === 'installments' && (
          <>
            <div>
              <Label>Number of payments</Label>
              <div role="group" aria-label="Number of payments" className="flex flex-wrap gap-2">
                {['2', '3', '4', '6', '12'].map((c) => (
                  <Chip
                    key={c}
                    selected={count === c}
                    onClick={() => {
                      if (hasPayments) return;
                      setCount(c);
                      setCustomized(false);
                    }}
                  >
                    {c}
                  </Chip>
                ))}
                <input
                  aria-label="Other number of payments"
                  inputMode="numeric"
                  value={['2', '3', '4', '6', '12'].includes(count) ? '' : count}
                  disabled={hasPayments}
                  onChange={(e) => {
                    setCount(e.target.value.replace(/\D/g, '').slice(0, 2));
                    setCustomized(false);
                  }}
                  placeholder="Other"
                  className="min-h-11 w-20 rounded-xl border border-line bg-surface px-3 outline-none placeholder:text-ink-3"
                />
              </div>
            </div>
            <Segmented
              label="How often"
              value={freq}
              onChange={(v) => {
                setFreq(v);
                if (!hasPayments) setCustomized(false);
              }}
              options={[
                { value: 'monthly', label: 'Monthly' },
                { value: 'biweekly', label: 'Every 2 weeks' }
              ]}
            />
          </>
        )}
        <Field
          label={plan === 'full' ? 'Due date' : 'First due date'}
          type="date"
          value={firstDue}
          onChange={(e) => {
            setFirstDue(e.target.value);
            if (!hasPayments) setCustomized(false);
          }}
        />
        <div className="flex flex-col gap-2">
          <Segmented
            label="Late fee"
            value={feeKind}
            onChange={setFeeKind}
            options={[
              { value: 'fixed', label: 'Late fee in ₱' },
              { value: 'percent', label: 'Late fee in %' }
            ]}
          />
          {feeKind === 'fixed' ? (
            <MoneyField label="Late fee per missed payment" value={feeValue} onChange={setFeeValue} error={errors.fee} hint="Check your app's terms. Leave empty if none." />
          ) : (
            <Field
              label="Late fee per missed payment (% of the payment)"
              inputMode="decimal"
              value={feeValue}
              onChange={(e) => setFeeValue(e.target.value.replace(/[^\d.]/g, ''))}
              error={errors.fee}
            />
          )}
        </div>
        <Field label="Bought on" type="date" value={purchaseDate} onChange={(e) => e.target.value && setPurchaseDate(e.target.value)} />
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </section>

      <section aria-labelledby="sched-h" className="mt-2">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 id="sched-h" className="font-display text-[1.0625rem] font-bold">
            Payment schedule
          </h2>
          {customized && !hasPayments && (
            <button
              type="button"
              onClick={() => {
                setCustomized(false);
                setSchedule(generated);
              }}
              className="flex min-h-11 items-center gap-1.5 font-semibold text-primary-text"
            >
              <RotateCcw size={16} aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
        {schedule.length ? (
          <>
            <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
              {schedule.map((inst, idx) => (
                <li key={inst.id} className="flex items-center gap-3 py-3">
                  <span className="w-6 text-center font-display font-bold text-ink-3">{idx + 1}</span>
                  <input
                    type="date"
                    aria-label={`Payment ${idx + 1} due date`}
                    value={inst.dueDate}
                    disabled={!!inst.paidAt}
                    onChange={(e) => editRow(idx, { dueDate: e.target.value })}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-2 outline-none disabled:opacity-50"
                  />
                  <span className="flex min-h-11 w-[7.5rem] items-center rounded-xl border border-line bg-bg px-2">
                    <span className="num mr-0.5 text-ink-2" aria-hidden="true">
                      ₱
                    </span>
                    <input
                      inputMode="decimal"
                      aria-label={`Payment ${idx + 1} amount`}
                      defaultValue={centsToInput(inst.amount)}
                      key={inst.id + inst.amount}
                      disabled={!!inst.paidAt}
                      onBlur={(e) => {
                        const v = parseMoneyInput(e.target.value);
                        if (v !== null && v !== inst.amount) editRow(idx, { amount: v });
                      }}
                      className="num w-full min-w-0 bg-transparent outline-none disabled:opacity-50"
                    />
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 px-1 text-[0.9375rem] text-ink-2">
              Total to pay <Amount value={scheduleTotal} />
              {scheduleTotal > p && p > 0 && (
                <>
                  , including <Amount value={scheduleTotal - p} /> interest
                </>
              )}
              . First payment {schedule[0] && isLocalDate(schedule[0].dueDate) ? fmtDate(schedule[0].dueDate, 'd MMM yyyy') : ''}.
            </p>
          </>
        ) : (
          <p className="rounded-[20px] bg-surface p-4 text-ink-2">Enter the price and due date to see the schedule.</p>
        )}
        {errors.schedule && <p className="mt-2 px-1 font-semibold text-danger-text">{errors.schedule}</p>}
      </section>

      <Button block onClick={save}>
        {existing ? 'Save loan' : 'Add loan'}
      </Button>
    </Page>
  );
}
