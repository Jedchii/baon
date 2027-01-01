import { CalendarDays, ChartNoAxesColumn, House, Plus, ReceiptText } from 'lucide-react';
import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Confetti, Toasts } from '../components/ui/Feedback';
import { Badges } from '../features/badges/Badges';
import { Calendar } from '../features/calendar/Calendar';
import { Goals } from '../features/goals/Goals';
import { History } from '../features/history/History';
import { Home } from '../features/home/Home';
import { SafeSheet } from '../features/home/SafeSheet';
import { LoanDetail } from '../features/loans/LoanDetail';
import { LoanForm } from '../features/loans/LoanForm';
import { Loans } from '../features/loans/Loans';
import { More } from '../features/more/More';
import { Onboarding } from '../features/onboarding/Onboarding';
import { Planner } from '../features/planner/Planner';
import { QuickLog } from '../features/quick-log/QuickLog';
import { Recurring } from '../features/recurring/Recurring';
import { AskClaude } from '../features/settings/AskClaude';
import { CategorySettings } from '../features/settings/CategorySettings';
import { DataSettings } from '../features/settings/DataSettings';
import { Settings } from '../features/settings/Settings';
import { WalletSettings } from '../features/settings/WalletSettings';
import { Stats } from '../features/stats/Stats';
import { Utang } from '../features/utang/Utang';
import { exportBackup } from '../data/backup';
import { copyText } from '../lib/share';
import { DataProvider, useData } from './data';
import { useUI } from './store';

class Crash extends Component<{ children: ReactNode }, { error: Error | null; copied: boolean }> {
  state = { error: null as Error | null, copied: false };
  static getDerivedStateFromError(error: Error) {
    return { error, copied: false };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center gap-4 px-5 pt-safe">
        <h1 className="font-display text-[1.5rem] font-extrabold">Something went wrong on this screen</h1>
        <p className="text-ink-2">Your money data is safe on this phone. Reload to try again. If it keeps happening, copy a backup first.</p>
        <button type="button" onClick={() => location.reload()} className="min-h-12 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
          Reload
        </button>
        <button
          type="button"
          onClick={async () => this.setState({ copied: await copyText(await exportBackup()) })}
          className="min-h-12 rounded-xl border border-line bg-surface px-4 font-semibold"
        >
          {this.state.copied ? 'Backup copied' : 'Copy a backup'}
        </button>
        <p className="font-mono text-[0.75rem] text-ink-3">{String(this.state.error.message).slice(0, 200)}</p>
      </main>
    );
  }
}

function Splash() {
  return <div className="min-h-dvh bg-bg" aria-busy="true" />;
}

function TabBar() {
  const open = useUI((s) => s.openQuickLog);
  const tab = (to: string, label: string, Icon: typeof House, end = false) => (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex min-h-[52px] flex-col items-center justify-center gap-[3px] text-[0.8125rem] ${isActive ? 'font-semibold text-ink' : 'font-medium text-ink-2'}`
      }
    >
      <Icon size={24} strokeWidth={2} aria-hidden="true" />
      {label}
    </NavLink>
  );
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[max(env(safe-area-inset-bottom),6px)]">
      <div className="mx-auto grid max-w-[480px] grid-cols-5 items-center px-1.5 pt-1.5">
        {tab('/', 'Home', House, true)}
        {tab('/calendar', 'Calendar', CalendarDays)}
        <button
          type="button"
          onClick={() => open()}
          aria-label="Log money"
          className="-mt-[30px] grid size-[60px] place-items-center justify-self-center rounded-full bg-primary text-on-primary shadow-[0_0_0_5px_var(--bg)] active:scale-95"
        >
          <Plus size={28} strokeWidth={2.5} aria-hidden="true" />
        </button>
        {tab('/loans', 'Loans', ReceiptText)}
        {tab('/stats', 'Stats', ChartNoAxesColumn)}
      </div>
    </nav>
  );
}

function ScrollTop() {
  const { pathname } = useLocation();
  // Each screen starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function Shell() {
  const { data } = useData();
  const quick = useUI((s) => s.quickLog);
  const safe = useUI((s) => s.safeSheet);
  const setSafe = useUI((s) => s.setSafeSheet);
  if (!data.settings.onboardingDone) return <Onboarding />;
  return (
    <>
      <ScrollTop />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/history" element={<History />} />
        <Route path="/loans" element={<Loans />} />
        <Route path="/loans/new" element={<LoanForm />} />
        <Route path="/loans/:id" element={<LoanDetail />} />
        <Route path="/loans/:id/edit" element={<LoanForm />} />
        <Route path="/stats" element={<Stats />} />
        <Route path="/more" element={<More />} />
        <Route path="/planner" element={<Planner />} />
        <Route path="/goals" element={<Goals />} />
        <Route path="/utang" element={<Utang />} />
        <Route path="/recurring" element={<Recurring />} />
        <Route path="/badges" element={<Badges />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/settings/wallets" element={<WalletSettings />} />
        <Route path="/settings/categories" element={<CategorySettings />} />
        <Route path="/settings/data" element={<DataSettings />} />
        <Route path="/ask-claude" element={<AskClaude />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <TabBar />
      {quick && <QuickLog key={quick.editId ?? 'new'} preset={quick} />}
      <SafeSheet open={safe} onClose={() => setSafe(false)} />
    </>
  );
}

export function App() {
  return (
    <HashRouter>
      <Crash>
        <DataProvider fallback={<Splash />}>
          <Shell />
        </DataProvider>
      </Crash>
      <Toasts />
      <Confetti />
    </HashRouter>
  );
}
