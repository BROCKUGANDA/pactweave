/**
 * Pactweave emblem as a React component (inline, theme-aware via currentColor).
 * Two interlaced paths meeting at the central mandate node.
 */
export function Emblem({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" role="img" aria-label="Pactweave emblem">
      <path
        d="M12 20 C 40 20, 40 48, 48 48 C 56 48, 56 76, 84 76"
        fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" opacity={0.55}
      />
      <path
        d="M12 76 C 40 76, 40 48, 48 48 C 56 48, 56 20, 84 20"
        fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round"
      />
      <rect x="36" y="36" width="24" height="24" rx={4} transform="rotate(45 48 48)"
        fill="none" stroke="currentColor" strokeWidth={5} />
      <circle cx="48" cy="48" r="4.5" fill="currentColor" />
      <circle cx="12" cy="20" r="4" fill="currentColor" opacity={0.55} />
      <circle cx="12" cy="76" r="4" fill="currentColor" />
      <circle cx="84" cy="20" r="4" fill="currentColor" />
      <circle cx="84" cy="76" r="4" fill="currentColor" opacity={0.55} />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <Emblem size={compact ? 22 : 28} />
      {!compact && (
        <span style={{ letterSpacing: '0.22em', fontWeight: 600, textTransform: 'uppercase', fontSize: 14 }}>
          Pactweave
        </span>
      )}
    </span>
  );
}
