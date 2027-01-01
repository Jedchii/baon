import { AlertCircle, Check, Clock, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../app/data';
import { Amount } from '../../components/ui/Amount';
import { ArtReceipt } from '../../components/ui/Art';
import { EmptyState, Page, Segmented, StatusTag } from '../../components/ui/ui';
import { lateFeeFor, loanRemaining, loanStatus, nextUnpaid, paidCount, totalOwed, type LoanStatus } from '../../domain/loans';
import type { Loan } from '../../domain/types';
import { dueIn, fmtDate } from '../../lib/dates';

export function providerInitials(p: string) {
  const words = p.replace(/paylater/i, ' PayLater').trim().split(/\s+/);
  if (/^spaylater$/i.test(p.replace(/\s/g, ''))) return 'SP';
  return (words[0][0] + (words[1]?.[0] ?? words[0][1] ?? '')).toUpperCase();
}

export function ProviderTile({ provider, size = 44 }: { provider: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-xl bg-surface-2 font-display font-bold text-ink-2"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {providerInitials(provider)}
    </span>
  );
}

export function LoanStatusTag({ status }: { status: LoanStatus }) {
  if (status === 'overdue')
    return (
      <StatusTag tone="danger" icon={<AlertCircle size={13} aria-hidden="true" />}>
        Overdue
      </StatusTag>
    );
  if (status === 'due_soon')
    return (
      <StatusTag tone="coral" icon={<Clock size={13} aria-hidden="true" />}>
        Due soon
      </StatusTag>
    );
  if (status === 'paid')
    return (
      <StatusTag tone="income" icon={<Check size={13} aria-hidden="true" />}>
        Paid
      </StatusTag>
    );
  if (status === 'cancelled') return <StatusTag tone="neutral">Cancelled</StatusTag>;
  return <StatusTag tone="neutral">On track</StatusTag>;
}

export function Dots({ loan }: { loan: Loan }) {
  const n = loan.installments.length;
  const paid = paidCount(loan);
  if (n > 12) return <span className="text-[0.8125rem] text-ink-2">{paid} of {n} paid</span>;
  return (
    <span className="flex items-center gap-1" role="img" aria-label={`${paid} of ${n} payments made`}>
      {loan.installments.map((i) => (
        <span key={i.id} className={`size-2 rounded-full ${i.paidAt ? 'bg-ink-fill' : 'border-[1.5px] border-ink-3'}`} />
      ))}
    </span>
  );
}

function LoanCard({ loan }: { loan: Loan }) {
  const { today, data } = useData();
  const status = loanStatus(loan, today, data.settings.reminderLeadDays);
  const next = nextUnpaid(loan);
  const fee = next ? lateFeeFor(loan, next) : 0;
  return (
    <li>
      <Link to={`/loans/${loan.id}`} className="block rounded-[20px] bg-surface p-4">
        <div className="flex items-center gap-3">
          <ProviderTile provider={loan.provider} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{loan.provider}</span>
            <span className="block truncate text-[0.8125rem] text-ink-2">{loan.label || (loan.plan === 'full' ? 'Pay in full' : `${loan.installments.length} payments`)}</span>
          </span>
          <LoanStatusTag status={status} />
        </div>
        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <p className="text-[0.8125rem] text-ink-2">{status === 'paid' ? 'Total paid' : 'Left to pay'}</p>
            <p className="num text-[1.375rem]">
              <Amount value={status === 'paid' ? loan.installments.reduce((s, i) => s + i.amount + (i.lateFeeApplied ?? 0), 0) : loanRemaining(loan)} />
            </p>
          </div>
          <Dots loan={loan} />
        </div>
        {next && status !== 'paid' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-3 text-[0.8125rem]">
            <span className={status === 'overdue' ? 'font-semibold text-danger-text' : 'text-ink-2'}>
              Next <Amount value={next.amount} /> {dueIn(next.dueDate, today)}
              {status !== 'overdue' && `, ${fmtDate(next.dueDate)}`}
            </span>
            {fee > 0 && (
              <span className="text-ink-2">
                If late: +<Amount value={fee} />
              </span>
            )}
          </div>
        )}
      </Link>
    </li>
  );
}

export function Loans() {
  const { data, today } = useData();
  const [tab, setTab] = useState<'active' | 'paid'>('active');
  const active = data.loans.filter((l) => l.status === 'active');
  const done = data.loans.filter((l) => l.status !== 'active');
  const list = (tab === 'active' ? active : done).sort((a, b) => {
    const na = nextUnpaid(a)?.dueDate ?? a.purchaseDate;
    const nb = nextUnpaid(b)?.dueDate ?? b.purchaseDate;
    return tab === 'active' ? (na < nb ? -1 : 1) : na < nb ? 1 : -1;
  });
  const owed = totalOwed(data.loans);
  const next = active
    .map((l) => ({ l, n: nextUnpaid(l) }))
    .filter((x) => x.n)
    .sort((a, b) => (a.n!.dueDate < b.n!.dueDate ? -1 : 1))[0];

  return (
    <Page>
      <header className="flex items-center justify-between pt-2">
        <h1 className="font-display text-[1.875rem] leading-tight font-extrabold tracking-[-0.02em]">Loans</h1>
        <Link to="/loans/new" className="flex min-h-11 items-center gap-1.5 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
          <Plus size={18} aria-hidden="true" />
          Add loan
        </Link>
      </header>
      {active.length > 0 && (
        <section aria-label="Summary" className="flex rounded-[20px] bg-surface p-4">
          <div className="flex-1">
            <p className="text-[0.8125rem] text-ink-2">Total owed</p>
            <p className="num text-[1.375rem]">
              <Amount value={owed} />
            </p>
          </div>
          {next && (
            <div className="flex-1 border-l border-line pl-4">
              <p className="text-[0.8125rem] text-ink-2">Next due</p>
              <p className="font-semibold">
                {next.l.provider}, {fmtDate(next.n!.dueDate)}
              </p>
              <p className={`text-[0.8125rem] ${next.n!.dueDate < today ? 'font-semibold text-danger-text' : 'text-ink-2'}`}>{dueIn(next.n!.dueDate, today)}</p>
            </div>
          )}
        </section>
      )}
      <Segmented
        label="Show loans"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: `Active${active.length ? ` (${active.length})` : ''}` },
          { value: 'paid', label: 'Paid' }
        ]}
      />
      {list.length ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {list.map((l) => (
            <LoanCard key={l.id} loan={l} />
          ))}
        </ul>
      ) : tab === 'active' ? (
        <EmptyState
          art={<ArtReceipt />}
          title="No PayLater loans"
          body="Add SPayLater, TikTok, Lazada or any other loan to get reminders and a plan to pay on time."
          action={
            <Link to="/loans/new" className="inline-flex min-h-12 items-center rounded-xl bg-ink-fill px-5 font-semibold text-on-ink-fill">
              Add a loan
            </Link>
          }
        />
      ) : (
        <EmptyState art={<ArtReceipt />} title="Nothing paid off yet" body="Loans you finish show up here." />
      )}
    </Page>
  );
}
