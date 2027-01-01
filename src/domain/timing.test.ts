import { describe, expect, it } from 'vitest';
import { backupDue } from './backupNudge';
import { derive } from './derive';
import { emptyData, tx } from './testkit';
import { allTips } from './tips';
import type { Loan } from './types';

const today = '2026-12-20';

describe('entries dated in the future', () => {
  it('do not change what you have today', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 100000;
    data.transactions = [
      tx({ type: 'income', amount: 500000, walletId: 'cash', date: '2026-12-25', categoryId: 'allowance' }),
      tx({ type: 'expense', amount: 20000, walletId: 'cash', date: '2026-12-22' })
    ];
    expect(derive(data, today).totals.total).toBe(100000);
    expect(derive(data, '2026-12-22').totals.total).toBe(80000);
    expect(derive(data, '2026-12-25').totals.total).toBe(580000);
  });
});

describe('next allowance', () => {
  const weekly = (lastDate: string) => {
    const data = emptyData();
    data.wallets[0].openingBalance = 90000;
    data.transactions = [tx({ type: 'income', amount: 150000, walletId: 'cash', date: lastDate, categoryId: 'allowance', createdAt: lastDate + 'T08:00:00Z' })];
    data.incomeProfile.usualInterval = 'weekly';
    return data;
  };

  it('stretches the money when the allowance is late instead of freeing all of it', () => {
    const s = derive(weekly('2026-12-10'), today).safe;
    expect(s.late).toBe(true);
    expect(s.days).toBe(3);
    expect(s.safeToday).toBe(80000);
  });

  it('is not late the day before it is expected', () => {
    const s = derive(weekly('2026-12-14'), today).safe;
    expect(s.late).toBe(false);
    expect(s.days).toBe(1);
  });

  it('is not reset by a small gift', () => {
    const data = weekly('2026-12-16');
    data.categories.push({ id: 'gift', name: 'Gift', type: 'income', icon: 'gift', color: 'mint', isDefault: true, archived: false });
    data.transactions.push(tx({ type: 'income', amount: 5000, walletId: 'cash', date: '2026-12-19', categoryId: 'gift' }));
    expect(derive(data, today).safe.days).toBe(3);
  });

  it('uses the date you set until it passes or the allowance arrives', () => {
    const data = weekly('2026-12-16');
    data.incomeProfile.nextDate = '2026-12-30';
    data.incomeProfile.nextDateSetAt = '2026-12-16T09:00:00Z';
    expect(derive(data, today).safe.days).toBe(10);
    expect(derive(data, '2026-12-30').safe.late).toBe(true);
    // It came early: back to the weekly rhythm.
    data.transactions.push(tx({ type: 'income', amount: 150000, walletId: 'cash', date: '2026-12-19', categoryId: 'allowance', createdAt: '2026-12-19T08:00:00Z' }));
    expect(derive(data, today).safe.days).toBe(6);
  });
});

describe('tips', () => {
  it('says an overdue loan is late, not due soon', () => {
    const data = emptyData();
    data.loans = [
      {
        id: 'l',
        provider: 'SPayLater',
        principal: 45000,
        interest: 0,
        lateFee: { kind: 'fixed', value: 0 },
        plan: 'full',
        installments: [{ id: 'i', loanId: 'l', index: 1, dueDate: '2026-12-17', amount: 45000 }],
        purchaseDate: '2026-11-17',
        status: 'active'
      } as Loan
    ];
    const d = derive(data, today);
    const tip = allTips(data, today, d.plan, d.income).find((t) => t.id === 'due');
    expect(tip?.text).toContain('3 days late');
    expect(tip?.text).not.toContain('due in');
  });
});

describe('archived wallets', () => {
  it('stop reserving goal money that left the total with them', () => {
    const data = emptyData();
    data.wallets[0].openingBalance = 100000;
    data.wallets[1].openingBalance = 50000;
    data.goals = [{ id: 'g', name: 'Earphones', target: 200000, color: 'lavender', icon: 'headphones', status: 'active' }];
    data.goalMoves = [{ id: 'm', goalId: 'g', walletId: 'gcash', amount: 40000, date: '2026-12-01', createdAt: '2026-12-01T00:00:00Z' }];
    expect(derive(data, today).totals).toMatchObject({ total: 150000, spendable: 110000 });
    data.wallets[1].archived = true;
    expect(derive(data, today).totals).toMatchObject({ total: 100000, spendable: 100000 });
  });
});

describe('tips stay kind', () => {
  const tipsFor = (note: string, category: string, over: object = {}) => {
    const data = emptyData();
    data.categories.push({ id: 'transport', name: 'Transport', type: 'expense', icon: 'bus', color: 'sky', isDefault: true, archived: false });
    data.transactions = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((date) =>
      tx({ type: 'expense', amount: 5000, walletId: 'cash', date, note, categoryId: category, ...over })
    );
    const d = derive(data, today);
    return allTips(data, today, d.plan, d.income);
  };
  it('never tells anyone to skip a meal', () => {
    const t = tipsFor('Lunch', 'food').find((x) => x.id === 'repeat');
    expect(t?.text).toContain('Bringing baon');
    expect(t?.text).not.toContain('Skipping');
  });
  it('leaves fare and other needs alone', () => {
    expect(tipsFor('Jeep fare', 'transport').filter((x) => x.id === 'repeat' || x.id === 'small_buys')).toEqual([]);
    expect(tipsFor('Coffee plan', 'food', { recurringId: 'r1' }).filter((x) => x.id === 'repeat' || x.id === 'small_buys')).toEqual([]);
  });
  it('still points out treats', () => {
    expect(tipsFor('Milk tea', 'food').find((x) => x.id === 'repeat')?.text).toContain('Skipping two');
  });
});

describe('backup reminder', () => {
  const data = (n: number) => {
    const x = emptyData();
    x.transactions = Array.from({ length: n }, () => tx({ type: 'expense', amount: 100, walletId: 'cash', date: '2026-12-01', createdAt: '2026-12-01T04:00:00Z' }));
    return x;
  };
  it('waits for enough entries and two weeks', () => {
    expect(backupDue(data(3), today).due).toBe(false);
    expect(backupDue(data(12), '2026-12-10').due).toBe(false);
    expect(backupDue(data(12), today)).toEqual({ due: true, days: 19, never: true });
  });
  it('goes quiet after a backup or "later"', () => {
    const x = data(12);
    x.settings.lastBackupOn = '2026-12-15';
    expect(backupDue(x, today).due).toBe(false);
    expect(backupDue(x, '2026-12-29')).toEqual({ due: true, days: 14, never: false });
    x.settings.backupLaterUntil = '2027-01-05';
    expect(backupDue(x, '2026-12-29').due).toBe(false);
  });
});
