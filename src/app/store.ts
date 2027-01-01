import { create } from 'zustand';
import type { Centavos, ID, LocalDate, TxType } from '../domain/types';
import { newId } from '../lib/ids';

export interface QuickLogPreset {
  editId?: ID;
  type?: TxType;
  date?: LocalDate;
  walletId?: ID;
  toWalletId?: ID;
  amount?: Centavos;
  categoryId?: ID;
  note?: string;
}

export interface Toast {
  id: string;
  text: string;
  undo?: () => Promise<void> | void;
  tone?: 'default' | 'warn';
}

interface UIState {
  quickLog: QuickLogPreset | null;
  openQuickLog: (p?: QuickLogPreset) => void;
  closeQuickLog: () => void;
  toasts: Toast[];
  toast: (text: string, undo?: Toast['undo'], tone?: Toast['tone']) => void;
  dismissToast: (id: string) => void;
  /** Pause a toast's timer while it is touched or focused. */
  holdToast: (id: string) => void;
  releaseToast: (id: string) => void;
  peek: boolean;
  setPeek: (v: boolean) => void;
  confetti: number;
  celebrate: () => void;
  safeSheet: boolean;
  setSafeSheet: (v: boolean) => void;
}

const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useUI = create<UIState>((set, get) => ({
  quickLog: null,
  openQuickLog: (p = {}) => set({ quickLog: p }),
  closeQuickLog: () => set({ quickLog: null }),
  toasts: [],
  toast: (text, undo, tone = 'default') => {
    const id = newId();
    set({ toasts: [...get().toasts.slice(-2), { id, text, undo, tone }] });
    toastTimers.set(id, setTimeout(() => get().dismissToast(id), undo ? 8000 : 3500));
  },
  dismissToast: (id) => {
    clearTimeout(toastTimers.get(id));
    toastTimers.delete(id);
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  holdToast: (id) => {
    clearTimeout(toastTimers.get(id));
    toastTimers.delete(id);
  },
  releaseToast: (id) => {
    if (!get().toasts.some((t) => t.id === id)) return;
    clearTimeout(toastTimers.get(id));
    toastTimers.set(id, setTimeout(() => get().dismissToast(id), 4000));
  },
  peek: false,
  setPeek: (v) => set({ peek: v }),
  confetti: 0,
  celebrate: () => set({ confetti: get().confetti + 1 }),
  safeSheet: false,
  setSafeSheet: (v) => set({ safeSheet: v })
}));

/** Run a repo action that returns an undo, and show a toast with Undo. */
export async function withUndo(text: string, action: () => Promise<() => Promise<void>>) {
  const { toast } = useUI.getState();
  try {
    const undo = await action();
    toast(text, async () => {
      await undo();
      useUI.getState().toast('Undone');
    });
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Something went wrong. Try again.', undefined, 'warn');
  }
}
