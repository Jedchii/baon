/** Small flat spot drawings for empty states. Colours follow the theme. */

export function ArtNotebook() {
  return (
    <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
      <rect x="18" y="8" width="52" height="58" rx="8" fill="var(--surface-2)" />
      <rect x="18" y="8" width="10" height="58" rx="4" fill="var(--line)" />
      <rect x="36" y="22" width="24" height="5" rx="2.5" fill="var(--ink-3)" />
      <rect x="36" y="34" width="18" height="5" rx="2.5" fill="var(--line)" />
      <rect x="36" y="46" width="22" height="5" rx="2.5" fill="var(--line)" />
      <circle cx="68" cy="56" r="12" fill="var(--primary)" />
      <path d="M63 56h10M68 51v10" stroke="var(--on-primary)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function ArtReceipt() {
  return (
    <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
      <path d="M26 6h36v60l-6-4-6 4-6-4-6 4-6-4-6 4z" fill="var(--surface-2)" />
      <rect x="33" y="18" width="22" height="5" rx="2.5" fill="var(--ink-3)" />
      <rect x="33" y="30" width="16" height="5" rx="2.5" fill="var(--line)" />
      <rect x="33" y="42" width="20" height="5" rx="2.5" fill="var(--line)" />
      <circle cx="66" cy="20" r="11" fill="var(--income-tint)" />
      <path d="m61 20 3.5 3.5L71 17" stroke="var(--income-text)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArtJar() {
  return (
    <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
      <rect x="30" y="8" width="28" height="8" rx="3" fill="var(--line)" />
      <path d="M26 20c0-3 2-5 5-5h26c3 0 5 2 5 5v38c0 4-3 8-8 8H34c-5 0-8-4-8-8z" fill="var(--surface-2)" />
      <path d="M26 44h36v14c0 4-3 8-8 8H34c-5 0-8-4-8-8z" fill="var(--goal-tint)" />
      <circle cx="44" cy="38" r="6" fill="var(--goal)" />
    </svg>
  );
}

export function ArtHands() {
  return (
    <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
      <circle cx="30" cy="34" r="16" fill="var(--surface-2)" />
      <circle cx="58" cy="34" r="16" fill="var(--surface-2)" />
      <text x="30" y="40" textAnchor="middle" fontFamily="Gabarito, sans-serif" fontWeight="700" fontSize="16" fill="var(--ink-2)">
        A
      </text>
      <text x="58" y="40" textAnchor="middle" fontFamily="Gabarito, sans-serif" fontWeight="700" fontSize="16" fill="var(--ink-2)">
        B
      </text>
      <path d="M40 58h8" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function ArtCalendar() {
  return (
    <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
      <rect x="18" y="12" width="52" height="52" rx="10" fill="var(--surface-2)" />
      <rect x="18" y="12" width="52" height="12" rx="6" fill="var(--line)" />
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3].map((c) => <rect key={`${r}${c}`} x={26 + c * 10} y={30 + r * 10} width="6" height="6" rx="2" fill={r === 1 && c === 2 ? 'var(--primary)' : 'var(--line)'} />)
      )}
    </svg>
  );
}
