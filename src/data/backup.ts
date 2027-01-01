import { z } from 'zod';
import type { AppData, ID } from '../domain/types';
import { DEFAULT_INCOME_PROFILE, DEFAULT_SETTINGS } from '../domain/types';
import { isLocalDate, nowIso } from '../lib/dates';
import { DATA_TABLES, db, loadAll, SCHEMA_VERSION } from './db';

const date = z.string().refine(isLocalDate, 'Expected a YYYY-MM-DD date');
const cents = z.number().int();
const id = z.string().min(1);

const wallet = z.object({
  id,
  name: z.string(),
  kind: z.enum(['cash', 'emoney', 'bank', 'bills_pot']),
  color: z.enum(['mint', 'blue', 'teal', 'slate', 'lavender', 'pink', 'sky', 'lime', 'coral']).catch('mint'),
  icon: z.string().catch('wallet'),
  openingBalance: cents,
  openingDate: date,
  archived: z.boolean(),
  sortOrder: z.number()
});
const category = z.object({
  id,
  name: z.string(),
  type: z.enum(['expense', 'income']),
  icon: z.string(),
  color: z.string(),
  isDefault: z.boolean(),
  archived: z.boolean(),
  sortOrder: z.number().optional()
});
const transaction = z.object({
  id,
  type: z.enum(['expense', 'income', 'transfer']),
  amount: cents.positive(),
  walletId: id,
  toWalletId: id.optional(),
  fee: cents.nonnegative().optional(),
  categoryId: id.optional(),
  source: z.string().optional(),
  note: z.string().optional(),
  date,
  loanPaymentId: id.optional(),
  recurringId: id.optional(),
  recurringDate: date.optional(),
  utangId: id.optional(),
  goalId: id.optional(),
  notMine: cents.nonnegative().optional(),
  createdAt: z.string(),
  updatedAt: z.string()
});
const installment = z.object({
  id,
  loanId: id,
  index: z.number().int(),
  dueDate: date,
  amount: cents,
  paidAt: date.optional(),
  paidTransactionId: id.optional(),
  lateFeeApplied: cents.optional(),
  paidAmount: cents.optional()
});
const loan = z.object({
  id,
  provider: z.string(),
  label: z.string().optional(),
  principal: cents,
  interest: cents,
  lateFee: z.object({ kind: z.enum(['fixed', 'percent']), value: z.number() }),
  plan: z.enum(['full', 'installments']),
  installments: z.array(installment),
  purchaseDate: date,
  status: z.enum(['active', 'paid', 'cancelled']),
  note: z.string().optional(),
  createdAt: z.string().optional()
});
const recurring = z.object({
  id,
  name: z.string(),
  kind: z.enum(['subscription', 'load', 'transport', 'school', 'other']),
  amount: cents,
  walletId: id,
  categoryId: id,
  frequency: z.enum(['daily', 'weekdays', 'weekly', 'monthly', 'custom_days']),
  interval: z.number().int().positive().optional(),
  startDate: date,
  endDate: date.optional(),
  autoLog: z.boolean(),
  active: z.boolean(),
  createdOn: date.optional()
});
const utang = z.object({
  id,
  direction: z.enum(['owes_me', 'i_owe']),
  person: z.string(),
  amount: cents,
  reason: z.string().optional(),
  date,
  dueDate: date.optional(),
  payments: z.array(z.object({ amount: cents, date, transactionId: id.optional() })),
  splitId: id.optional(),
  status: z.enum(['open', 'settled'])
});
const split = z.object({
  id,
  title: z.string(),
  total: cents,
  paidByMe: z.boolean(),
  paidFromWalletId: id.optional(),
  method: z.enum(['equal', 'custom']),
  people: z.array(z.object({ name: z.string(), share: cents, isMe: z.boolean() })),
  date,
  transactionId: id.optional()
});
const goal = z.object({
  id,
  name: z.string(),
  target: cents,
  targetDate: date.optional(),
  color: z.enum(['mint', 'blue', 'teal', 'slate', 'lavender', 'pink', 'sky', 'lime', 'coral']).catch('lavender'),
  icon: z.string(),
  status: z.enum(['active', 'reached', 'archived']),
  createdOn: date.optional(),
  boughtOn: date.optional()
});
const goalMove = z.object({ id, goalId: id, walletId: id, amount: cents, date, createdAt: z.string() });

export const backupSchema = z.object({
  app: z.literal('baon'),
  version: z.number().int().min(1),
  exportedAt: z.string(),
  data: z.object({
    wallets: z.array(wallet),
    categories: z.array(category),
    transactions: z.array(transaction),
    loans: z.array(loan).default([]),
    recurring: z.array(recurring).default([]),
    recurringSkips: z.array(z.object({ id, recurringId: id, date })).default([]),
    utang: z.array(utang).default([]),
    splits: z.array(split).default([]),
    goals: z.array(goal).default([]),
    goalMoves: z.array(goalMove).default([]),
    badges: z.array(z.object({ id: z.string(), earnedAt: z.string() })).default([]),
    budgetDays: z.array(z.object({ date, safe: cents })).default([]),
    noSpendDays: z.array(z.object({ date })).default([]),
    dismissedTips: z.array(z.object({ id: z.string() })).default([]),
    settings: z.record(z.unknown()).default({}),
    incomeProfile: z.record(z.unknown()).default({})
  })
});

export type Backup = z.infer<typeof backupSchema>;

export async function exportBackup(): Promise<string> {
  const data = await loadAll();
  const backup = { app: 'baon', version: SCHEMA_VERSION, exportedAt: nowIso(), data };
  return JSON.stringify(backup, null, 1);
}

export interface ImportPreview {
  backup: Backup;
  counts: { transactions: number; wallets: number; loans: number; goals: number; utang: number; recurring: number };
  from?: string;
  to?: string;
  exportedAt: string;
}

export function parseBackup(text: string): { ok: true; preview: ImportPreview } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That doesn't look like a Baon backup file. It should be the .json file Baon made." };
  }
  const r = backupSchema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    return { ok: false, error: `This backup has a problem at ${issue.path.join('.') || 'the top'}: ${issue.message}.` };
  }
  const b = r.data;
  if (b.version > SCHEMA_VERSION) return { ok: false, error: 'This backup is from a newer Baon. Update the app first.' };
  if (b.data.wallets.filter((w) => w.kind === 'bills_pot').length > 1) return { ok: false, error: 'This backup has two For bills wallets.' };
  const dates = b.data.transactions.map((t) => t.date).sort();
  return {
    ok: true,
    preview: {
      backup: b,
      exportedAt: b.exportedAt,
      from: dates[0],
      to: dates[dates.length - 1],
      counts: {
        transactions: b.data.transactions.length,
        wallets: b.data.wallets.length,
        loans: b.data.loans.length,
        goals: b.data.goals.length,
        utang: b.data.utang.length,
        recurring: b.data.recurring.length
      }
    }
  };
}

/**
 * Replace wipes everything and loads the backup.
 * Merge adds only records whose id is new, and folds the backup's For bills and
 * same-named categories into the current ones.
 */
export async function applyBackup(b: Backup, mode: 'replace' | 'merge'): Promise<void> {
  const d = b.data;
  const tables = DATA_TABLES.map((t) => db[t]);
  await db.transaction('rw', [...tables, db.kv], async () => {
    if (mode === 'replace') {
      for (const t of tables) await t.clear();
      await db.wallets.bulkPut(d.wallets);
      await db.categories.bulkPut(d.categories);
      await db.transactions.bulkPut(d.transactions);
      await db.loans.bulkPut(d.loans);
      await db.recurring.bulkPut(d.recurring);
      await db.recurringSkips.bulkPut(d.recurringSkips);
      await db.utang.bulkPut(d.utang);
      await db.splits.bulkPut(d.splits);
      await db.goals.bulkPut(d.goals);
      await db.goalMoves.bulkPut(d.goalMoves);
      await db.badges.bulkPut(d.badges);
      await db.budgetDays.bulkPut(d.budgetDays);
      await db.noSpendDays.bulkPut(d.noSpendDays);
      await db.dismissedTips.bulkPut(d.dismissedTips);
      await db.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, ...d.settings, onboardingDone: true, schemaVersion: SCHEMA_VERSION } });
      await db.kv.put({ key: 'incomeProfile', value: { ...DEFAULT_INCOME_PROFILE, ...d.incomeProfile } });
      return;
    }
    const curPot = (await db.wallets.toArray()).find((w) => w.kind === 'bills_pot');
    const theirPot = d.wallets.find((w) => w.kind === 'bills_pot');
    const remap = (wid: ID | undefined) => (wid && theirPot && curPot && wid === theirPot.id ? curPot.id : wid);
    const addNew = async <T extends { id: string }>(table: (typeof tables)[number], rows: T[]) => {
      const have = new Set((await table.toCollection().primaryKeys()) as string[]);
      const fresh = rows.filter((r) => !have.has(r.id));
      if (fresh.length) await (table as unknown as { bulkAdd: (r: T[]) => Promise<unknown> }).bulkAdd(fresh);
    };
    await addNew(db.wallets, d.wallets.filter((w) => !(curPot && w.kind === 'bills_pot')));
    const catKey = (c: { type: string; name: string }) => `${c.type}:${c.name.trim().toLowerCase()}`;
    const mine = await db.categories.toArray();
    const mineIds = new Set(mine.map((c) => c.id));
    const mineByName = new Map(mine.map((c) => [catKey(c), c.id]));
    const sameCat = new Map(d.categories.filter((c) => !mineIds.has(c.id) && mineByName.has(catKey(c))).map((c) => [c.id, mineByName.get(catKey(c)) as ID]));
    const cat = <T extends ID | undefined>(cid: T) => (cid ? ((sameCat.get(cid) ?? cid) as T) : cid);
    await addNew(db.categories, d.categories.filter((c) => !sameCat.has(c.id)));
    await addNew(
      db.transactions,
      d.transactions.map((t) => ({ ...t, walletId: remap(t.walletId) as ID, toWalletId: remap(t.toWalletId), categoryId: cat(t.categoryId) }))
    );
    await addNew(db.loans, d.loans);
    await addNew(db.recurring, d.recurring.map((r) => ({ ...r, walletId: remap(r.walletId) as ID, categoryId: cat(r.categoryId) })));
    await addNew(db.recurringSkips, d.recurringSkips);
    await addNew(db.utang, d.utang);
    await addNew(db.splits, d.splits.map((s) => ({ ...s, paidFromWalletId: remap(s.paidFromWalletId) })));
    await addNew(db.goals, d.goals);
    await addNew(db.goalMoves, d.goalMoves.map((m) => ({ ...m, walletId: remap(m.walletId) as ID })));
    await addNew(db.badges, d.badges);
  });
}

export async function deleteAllData(): Promise<void> {
  await db.delete();
  try {
    localStorage.removeItem('baon-theme');
  } catch {
    /* ignore */
  }
}

export function backupFileName(today: string) {
  return `baon-backup-${today}.json`;
}

export type { AppData };
