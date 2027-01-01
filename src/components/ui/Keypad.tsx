import { Delete } from 'lucide-react';
import { useRef } from 'react';

/** Apply one key press to the typed amount string ("125.5"). */
export function pressKey(cur: string, key: string): string {
  if (key === 'back') return cur.slice(0, -1);
  if (key === 'clear') return '';
  if (key === '.') {
    if (cur.includes('.')) return cur;
    return (cur || '0') + '.';
  }
  const [whole, dec] = cur.split('.');
  if (dec !== undefined) return dec.length >= 2 ? cur : cur + key;
  if (whole === '0') return key;
  if (whole.length >= 7) return cur;
  return cur + key;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

export function Keypad({ onKey }: { onKey: (k: string) => void }) {
  const timer = useRef<number | null>(null);
  const longFired = useRef(false);
  const start = () => {
    longFired.current = false;
    timer.current = window.setTimeout(() => {
      longFired.current = true;
      onKey('clear');
    }, 500);
  };
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div className="grid grid-cols-3 gap-2 [@media(max-height:700px)]:gap-1.5" role="group" aria-label="Amount keypad">
      {KEYS.map((k) =>
        k === 'back' ? (
          <button
            key={k}
            type="button"
            aria-label="Delete last digit. Hold to clear."
            onPointerDown={start}
            onPointerUp={stop}
            onPointerLeave={stop}
            onClick={() => {
              if (!longFired.current) onKey('back');
            }}
            className="grid min-h-[52px] place-items-center rounded-xl bg-surface-2 [@media(max-height:700px)]:min-h-11 text-ink active:bg-line"
          >
            <Delete size={24} aria-hidden="true" />
          </button>
        ) : (
          <button
            key={k}
            type="button"
            onClick={() => onKey(k)}
            aria-label={k === '.' ? 'Decimal point' : k}
            className="num min-h-[52px] rounded-xl bg-surface text-[1.5rem] [@media(max-height:700px)]:min-h-11 text-ink active:bg-surface-2"
          >
            {k}
          </button>
        )
      )}
    </div>
  );
}
