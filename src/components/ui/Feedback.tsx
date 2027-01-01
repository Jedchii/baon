import { useEffect, useRef } from 'react';
import { useUI } from '../../app/store';

export function Ring({ value, size = 88, stroke = 11, track = 'rgba(31,34,51,0.18)', color = '#1F2233' }: { value: number; size?: number; stroke?: number; track?: string; color?: string }) {
  const r = (96 - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true" className="shrink-0">
      <circle cx="48" cy="48" r={r} fill="none" stroke={track} strokeWidth={stroke} />
      {pct > 0 && (
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * pct).toFixed(1)} ${c.toFixed(1)}`}
          transform="rotate(-90 48 48)"
        />
      )}
    </svg>
  );
}

export function Toasts() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismissToast);
  const hold = useUI((s) => s.holdToast);
  const release = useUI((s) => s.releaseToast);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] mx-auto flex max-w-[480px] flex-col gap-2 px-4 pt-[max(env(safe-area-inset-top),12px)]"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          onPointerEnter={() => hold(t.id)}
          onPointerDown={() => hold(t.id)}
          onPointerLeave={() => release(t.id)}
          onFocus={() => hold(t.id)}
          onBlur={() => release(t.id)}
          className={`anim-toast pointer-events-auto flex min-h-12 items-center gap-3 rounded-2xl py-1.5 pr-1.5 pl-4 ${
            t.tone === 'warn' ? 'bg-danger-tint text-danger-text' : 'bg-ink-fill text-on-ink-fill'
          }`}
        >
          <span className="flex-1 font-semibold">{t.text}</span>
          {t.undo && (
            <button
              type="button"
              onClick={async () => {
                dismiss(t.id);
                await t.undo?.();
              }}
              className="min-h-11 rounded-xl px-4 font-bold underline underline-offset-4"
            >
              Undo
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** A short burst of paper for milestones. Skipped when reduced motion is on. */
export function Confetti() {
  const n = useUI((s) => s.confetti);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!n || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr;
    cv.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement);
    const colors = ['--primary', '--income', '--w-blue', '--goal', '--w-teal'].map((v) => css.getPropertyValue(v).trim() || '#FF7A59');
    const parts = Array.from({ length: 90 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 80,
      y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 9,
      vy: -Math.random() * 9 - 4,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      w: 6 + Math.random() * 5,
      h: 8 + Math.random() * 6,
      c: colors[Math.floor(Math.random() * colors.length)]
    }));
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of parts) {
        p.vy += 0.25;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
        ctx.restore();
      }
      if (t - t0 < 2200) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[70] h-full w-full" />;
}
