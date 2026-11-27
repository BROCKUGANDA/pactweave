'use client';

import { useState } from 'react';

/**
 * Policy Lab — Risk Guardian rule authoring view (read + toggle preview).
 * Fail-closed rules cannot be disabled in the UI; disabled rules re-enable
 * only after explicit confirmation server-side.
 */
const RULES = [
  { id: 'net-guard', label: 'Network guard — refuse mainnet in testnet-only mode', failClosed: true },
  { id: 'budget-ceiling', label: 'Budget ceiling — BigInt amount ≤ ceiling', failClosed: true },
  { id: 'recipient-allowlist', label: 'Recipient allowlist — case-insensitive match', failClosed: true },
  { id: 'quote-expiry', label: 'Quote expiry — never sign an expired quote', failClosed: true },
  { id: 'no-recoverable-dupe', label: 'No replacement orders while a payment is recoverable', failClosed: true },
  { id: 'token-config-match', label: 'Requested token must match live HSP chain config', failClosed: true },
];

export default function PolicyLab() {
  const [checked, setChecked] = useState<Record<string, boolean>>(Object.fromEntries(RULES.map((r) => [r.id, true])));

  return (
    <main style={{ padding: 40 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600 }}>Policy Lab</h1>
      <p style={{ color: 'var(--text-secondary)', maxWidth: 640 }}>
        The Risk Guardian evaluates every rule on every sensitive action and fails
        closed: an evaluation error is a block. All shipped rules are fail-closed.
      </p>
      <ul style={{ listStyle: 'none', padding: 0, marginTop: 20, display: 'grid', gap: 10, maxWidth: 640 }}>
        {RULES.map((r) => (
          <li key={r.id} className="surface" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14 }}>
            <span>{r.label}</span>
            <span style={{ fontSize: 12, color: 'var(--success)', border: '1px solid var(--success)', borderRadius: 6, padding: '2px 8px' }}>
              fail-closed · enforced
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}
