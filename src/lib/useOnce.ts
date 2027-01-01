import { useRef } from 'react';
import { useUI } from '../app/store';

/** Runs one save at a time, so a double tap can't log the same thing twice. */
export function useOnce() {
  const busy = useRef(false);
  return async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch (e) {
      useUI.getState().toast(e instanceof Error ? e.message : 'Something went wrong. Try again.', undefined, 'warn');
    } finally {
      busy.current = false;
    }
  };
}
