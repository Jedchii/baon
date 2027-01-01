import { AlertCircle, CalendarPlus, Check, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Amount } from '../../components/ui/Amount';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Chip, DateTile, EmptyState, Field, MoneyField, Page, PageHeader, Progress, Swatch } from '../../components/ui/ui';
import { deleteLoan, payInstallment } from '../../data/repos/loans';
import { interestPaid, isOverdue, lateFeeFor, loanPaid, loanRemaining, loanStatus, loanTotal, nextUnpaid, paidCount } from '../../domain/loans';
import type { Loan, LoanInstallment } from '../../domain/types';
import { dueIn, fmtDate } from '../../lib/dates';
import { centsToInput, parseMoneyInput } from '../../lib/money';
import { useOnce } from '../../lib/useOnce';
import { addToCalendar, loanEvents } from '../../reminders/calendar';
import { LoanStatusTag, ProviderTile } from './Loans';

export function PaySheet({ loan, inst, onClose }: { loan: Loan; inst: LoanInstallment; onClose: () => void }) {
  const { data, d, today, activeWallets, defaultWalletId } = useData();
  const once = useOnce();
  const toast = useUI((s) => s.toast);
  const celebrate = useUI((s) => s.celebrate);
  const overdue = isOverdue(inst, today);
  const [fee, setFee] = useState(overdue ? centsToInput(lateFeeFor(loan, inst)) : '');
  const feeCents = parseMoneyInput(fee || '0') ?? 0;
  const total = inst.amount + feeCents;
  const potId = d.totals.billsPotId;
  const potBal = potId ? d.totals.balances.get(potId) ?? 0 : 0;
  const [walletId, setWalletId] = useState(potId && potBal >= total ? potId : defaultWalletId);
  const [date, setDate] = useState(today);
  const bills = data.categories.find((c) => c.type === 'expense' && /bill/i.test(c.name));
  const bal = d.totals.balances.get(walletId) ?? 0;

  const pay = async () => {
    const { undo, loanDone } = await payInstallment(loan.id, inst.id, { walletId, date, lateFee: feeCents, categoryId: bills?.id });
    onClose();
    if (loanDone) celebrate();
    toast(loanDone ? `${loan.provider} is paid off` : `Payment ${inst.index} marked paid`, async () => {
      await undo();
      toast('Undone');
    });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Pay ${loan.provider}`}
      footer={
        <Button block onClick={() => once(pay)}>
          <span>
            Mark as paid, <Amount value={total} />
          </span>
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-ink-2">
          Payment {inst.index} of {loan.installments.length}, due {fmtDate(inst.dueDate, 'd MMM')}. This logs a Bills expense from the wallet you pick.
        </p>
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Pay from</p>
          <div role="group" aria-label="Pay from" className="flex flex-wrap gap-2">
            {activeWallets.map((w) => (
              <Chip key={w.id} selected={walletId === w.id} onClick={() => setWalletId(w.id)}>
                <Swatch color={w.color} />
                {w.name}
              </Chip>
            ))}
          </div>
          {bal < total && <p className="mt-2 px-1 text-[0.875rem] text-danger-text">This wallet has less than the payment. You can still save it.</p>}
        </div>
        <MoneyField
          label={overdue ? 'Late fee charged (edit if different)' : 'Late fee charged, if any'}
          value={fee}
          onChange={setFee}
          hint={overdue ? `Based on your loan's late fee` : undefined}
        />
        <Field label="Paid on" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>
    </Sheet>
  );
}

export function LoanDetail() {
  const { id } = useParams();
  const { data, today } = useData();
  const nav = useNavigate();
  const toast = useUI((s) => s.toast);
  const loan = data.loans.find((l) => l.id === id);
  const [paying, setPaying] = useState<LoanInstallment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [calSheet, setCalSheet] = useState(false);

  if (!loan)
    return (
      <Page>
        <PageHeader title="Loan" back="/loans" />
        <EmptyState title="This loan is gone" body="It may have been deleted." />
      </Page>
    );

  const status = loanStatus(loan, today, data.settings.reminderLeadDays);
  const next = nextUnpaid(loan);
  const paidN = paidCount(loan);
  const n = loan.installments.length;
  const events = loanEvents([loan]);

  return (
    <Page>
      <PageHeader
        title={loan.provider}
        back="/loans"
        action={
          <Link to={`/loans/${loan.id}/edit`} className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 font-semibold text-primary-text">
            <Pencil size={16} aria-hidden="true" />
            Edit
          </Link>
        }
        sub={loan.label}
      />
      <section className="rounded-[20px] bg-surface p-4">
        <div className="flex items-center gap-3">
          <ProviderTile provider={loan.provider} size={48} />
          <div className="flex-1">
            <p className="text-[0.8125rem] text-ink-2">{status === 'paid' ? 'All paid' : 'Left to pay'}</p>
            <p className="num text-[1.75rem] leading-tight">
              <Amount value={loanRemaining(loan)} />
            </p>
          </div>
          <LoanStatusTag status={status} />
        </div>
        <div className="mt-4">
          <Progress value={status === 'paid' ? 100 : (loanPaid(loan) / Math.max(1, loanTotal(loan))) * 100} label={`${paidN} of ${n} payments made`} />
          <p className="mt-2 text-[0.8125rem] text-ink-2">
            {paidN} of {n} paid
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div>
            <dt className="text-[0.8125rem] text-ink-2">Total</dt>
            <dd className="num">
              <Amount value={loanTotal(loan)} />
            </dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-ink-2">Paid so far</dt>
            <dd className="num">
              <Amount value={loanPaid(loan)} />
            </dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-ink-2">Interest</dt>
            <dd className="num">
              <Amount value={loan.interest} />
            </dd>
          </div>
          <div>
            <dt className="text-[0.8125rem] text-ink-2">Interest paid</dt>
            <dd className="num">
              <Amount value={interestPaid(loan)} />
            </dd>
          </div>
        </dl>
      </section>

      {next && (
        <section aria-label="Next payment" className={`rounded-[20px] p-4 ${status === 'overdue' ? 'bg-danger-tint' : 'bg-primary-tint'}`}>
          <p className={`flex items-center gap-1.5 font-semibold ${status === 'overdue' ? 'text-danger-text' : 'text-primary-text'}`}>
            {status === 'overdue' && <AlertCircle size={16} aria-hidden="true" />}
            Next payment {dueIn(next.dueDate, today)}
          </p>
          <p className="num mt-1 text-[1.5rem]">
            <Amount value={next.amount} />
          </p>
          <p className="text-[0.875rem] text-ink-2">
            {fmtDate(next.dueDate, 'EEEE, d MMMM')}
            {lateFeeFor(loan, next) > 0 && (
              <>
                . If late: +<Amount value={lateFeeFor(loan, next)} />
              </>
            )}
          </p>
          <Button block className="mt-3" onClick={() => setPaying(next)}>
            Mark as paid
          </Button>
        </section>
      )}

      <section aria-labelledby="sch-h">
        <h2 id="sch-h" className="mb-2 px-1 font-display text-[1.0625rem] font-bold">
          Schedule
        </h2>
        <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
          {loan.installments.map((i) => {
            const od = isOverdue(i, today);
            const fee = lateFeeFor(loan, i);
            return (
              <li key={i.id} className="flex min-h-16 items-center gap-3 py-2">
                <DateTile weekday={fmtDate(i.dueDate, 'MMM')} day={fmtDate(i.dueDate, 'd')} tone={od ? 'danger' : i.paidAt ? 'neutral' : 'neutral'} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    Payment {i.index} of {n}
                  </span>
                  <span className={`flex items-center gap-1 text-[0.8125rem] ${od ? 'font-semibold text-danger-text' : 'text-ink-2'}`}>
                    {i.paidAt ? (
                      <>
                        <Check size={13} strokeWidth={2.6} className="text-income-text" aria-hidden="true" />
                        Paid {fmtDate(i.paidAt)}
                        {i.lateFeeApplied ? (
                          <>
                            , with <Amount value={i.lateFeeApplied} /> late fee
                          </>
                        ) : i.paidAmount !== undefined ? (
                          <>
                            , out of <Amount value={i.amount} />
                          </>
                        ) : null}
                      </>
                    ) : od ? (
                      <>
                        <AlertCircle size={13} aria-hidden="true" />
                        Overdue, about +<Amount value={fee} /> late fee
                      </>
                    ) : fee > 0 ? (
                      <>
                        If late: +<Amount value={fee} />
                      </>
                    ) : (
                      dueIn(i.dueDate, today)
                    )}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className={`num ${i.paidAt ? 'text-ink-2' : ''}`}>
                    <Amount value={i.paidAmount ?? i.amount} />
                  </span>
                  {!i.paidAt && loan.status === 'active' && (
                    <button type="button" onClick={() => setPaying(i)} className="min-h-9 rounded-lg px-2 text-[0.875rem] font-semibold text-primary-text">
                      Mark paid
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-col gap-2">
        {events.length > 0 && (
          <Button variant="plain" block onClick={() => setCalSheet(true)}>
            <CalendarPlus size={18} aria-hidden="true" />
            Add to Calendar
          </Button>
        )}
        <Button variant="danger" block onClick={() => setConfirmDelete(true)}>
          <Trash2 size={18} aria-hidden="true" />
          Delete loan
        </Button>
      </div>

      {paying && <PaySheet loan={loan} inst={paying} onClose={() => setPaying(null)} />}

      <Sheet open={calSheet} onClose={() => setCalSheet(false)} title="Add to Calendar">
        <p className="text-ink-2">
          Adds {events.length === 1 ? 'the next due date' : `all ${events.length} unpaid due dates`} with two alerts: 8 AM the day before, and 8 AM on the day.
        </p>
        <p className="mt-2 text-ink-2">On iPhone, tap View when asked, then Add All. If that doesn't show, use Share and pick Calendar or Save to Files.</p>
        <div className="mt-4 flex flex-col gap-2">
          <Button block onClick={() => addToCalendar(events, `${loan.provider} due dates`)}>
            <CalendarPlus size={18} aria-hidden="true" />
            {events.length === 1 ? 'Add due date' : `Add ${events.length} due dates`}
          </Button>
          <Button variant="plain" block onClick={() => addToCalendar(events, `${loan.provider} due dates`, 'share')}>
            Share the calendar file
          </Button>
          {events.length > 1 && (
            <Button variant="quiet" block onClick={() => addToCalendar(events.slice(0, 1), `${loan.provider} next due`)}>
              Only the next one
            </Button>
          )}
        </div>
      </Sheet>

      <Sheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this loan?"
        footer={
          <div className="flex gap-2">
            <Button variant="plain" block onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              block
              onClick={async () => {
                const undo = await deleteLoan(loan.id);
                nav('/loans', { replace: true });
                toast('Loan deleted', async () => {
                  await undo();
                  toast('Undone');
                });
              }}
            >
              Delete
            </Button>
          </div>
        }
      >
        <p className="text-ink-2">The schedule and reminders go away. Payments you already logged stay in your history as normal expenses.</p>
      </Sheet>
    </Page>
  );
}
