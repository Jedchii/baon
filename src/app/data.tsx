import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadAll } from '../data/db';
import { runAutoLog } from '../data/repos/plans';
import { earnBadges, recordBudgetDay } from '../data/repos/setup';
import { newlyEarned } from '../domain/badges';
import { derive, type Derived } from '../domain/derive';
import type { AppData, Category, Wallet } from '../domain/types';
import { todayLocal } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useUI } from './store';

interface Ctx {
  data: AppData;
  d: Derived;
  today: string;
  wallet: (id?: string) => Wallet | undefined;
  category: (id?: string) => Category | undefined;
  activeWallets: Wallet[];
  /** The wallet to preselect: the last one used, as long as it is still in use and is not For bills. */
  defaultWalletId: string;
}

const DataCtx = createContext<Ctx | null>(null);

export function useData(): Ctx {
  const v = useContext(DataCtx);
  if (!v) throw new Error('useData outside DataProvider');
  return v;
}

function useToday() {
  const [today, setToday] = useState(todayLocal);
  useEffect(() => {
    const check = () => setToday((t) => (t === todayLocal() ? t : todayLocal()));
    const iv = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}

export function applyTheme(theme: 'light' | 'dark' | 'system') {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121317' : '#F2F2EF');
  try {
    localStorage.setItem('baon-theme', theme);
  } catch {
    /* ignore */
  }
}

export function DataProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const data = useLiveQuery(loadAll, []);
  const today = useToday();
  const d = useMemo(() => (data ? derive(data, today) : null), [data, today]);
  const busy = useRef(false);
  const missed = useRef(false);
  const [kick, setKick] = useState(0);

  const theme = data?.settings.theme;
  useEffect(() => {
    if (!theme) return;
    applyTheme(theme);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyTheme('system');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [theme]);

  // Housekeeping that follows the data: auto-logged recurring costs, the day's budget, badges.
  useEffect(() => {
    if (!data || !d || !data.settings.onboardingDone) return;
    if (busy.current) {
      // Data changed while the last pass was running: run again once it finishes.
      missed.current = true;
      return;
    }
    const run = async () => {
      busy.current = true;
      try {
        if (d.autoDue.length) {
          const logged = await runAutoLog(d.autoDue);
          const amount = (c: number) => (data.settings.hideBalances ? '' : ` ${formatMoney(c, { hideZeroCents: true })}`);
          if (logged.length === 1) useUI.getState().toast(`Logged ${logged[0].name}${amount(logged[0].amount)}`);
          else if (logged.length > 1) useUI.getState().toast(`Logged ${logged.length} recurring costs`);
          return;
        }
        await recordBudgetDay(today, d.safe.safeToday);
        const fresh = newlyEarned(d.badgeCtx);
        if (fresh.length) {
          await earnBadges(fresh.map((b) => b.id));
          useUI.getState().toast(fresh.length === 1 ? `New badge: ${fresh[0].name}` : `${fresh.length} new badges`);
          useUI.getState().celebrate();
        }
      } finally {
        busy.current = false;
        if (missed.current) {
          missed.current = false;
          setKick((k) => k + 1);
        }
      }
    };
    void run();
  }, [data, d, today, kick]);

  const value = useMemo<Ctx | null>(() => {
    if (!data || !d) return null;
    const wm = new Map(data.wallets.map((w) => [w.id, w]));
    const cm = new Map(data.categories.map((c) => [c.id, c]));
    const activeWallets = data.wallets.filter((w) => !w.archived).sort((a, b) => a.sortOrder - b.sortOrder);
    const spending = activeWallets.filter((w) => w.kind !== 'bills_pot');
    const preselect = spending.find((w) => w.id === data.settings.lastUsedWalletId) ?? spending[0] ?? activeWallets[0];
    return {
      data,
      d,
      today,
      wallet: (id) => (id ? wm.get(id) : undefined),
      category: (id) => (id ? cm.get(id) : undefined),
      activeWallets,
      defaultWalletId: preselect?.id ?? ''
    };
  }, [data, d, today]);

  if (!value) return <>{fallback}</>;
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>;
}
