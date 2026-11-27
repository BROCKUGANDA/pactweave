'use client';

import { useState } from 'react';
import { HSP_PAYMENT_STATUS_META, HSP_PAYMENT_STATUSES, HspPaymentStatus } from '@pactweave/shared';

/**
 * Settlement Desk — Stage G/H surface.
 * Shows recipient, payer, token, network and exact raw authorization amount.
 * Uncertain states NEVER render green; only payment-finalized does.
 */
export default function SettlementDesk() {
  const [statuses] = useState<HspPaymentStatus[]>([...HSP_PAYMENT_STATUSES]);

  return (
    <main style={{ padding: 40 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600 }}>Settlement Desk</h1>
      <p style={{ color: 'var(--text-secondary)', maxWidth: 640 }}>
        Payment authorization review before any signing. All amounts are exact raw
        units from HSP responses — Pactweave never computes or alters them.
      </p>

      <section className="surface" style={{ marginTop: 24, padding: 20, maxWidth: 640 }}>
        <h2 style={{ fontSize: 16 }}>Authorization review</h2>
        <dl style={{ display: 'grid', gridTemplateColumns: '160px 1fr', rowGap: 8, fontSize: 14 }}>
          <dt style={{ color: 'var(--text-muted)' }}>Payer (confirmed)</dt><dd data-testid="field-payer">—</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Recipient (confirmed)</dt><dd data-testid="field-recipient">—</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Network</dt><dd>—</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Token</dt><dd>—</dd>
          <dt style={{ color: 'var(--text-muted)' }}>token_total_raw</dt><dd><code>— verbatim from HSP —</code></dd>
          <dt style={{ color: 'var(--text-muted)' }}>Quote expires</dt><dd>—</dd>
        </dl>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 16 }}>
          <button disabled title="Sign only after reviewing the EIP-712 payload" style={{ padding: '10px 0', borderRadius: 8, border: 'none', background: 'var(--accent)', color: '#0c0d10' }}>
            Approve signature
          </button>
          <button disabled title="Second explicit approval before submission" style={{ padding: '10px 0', borderRadius: 8, border: '1px solid var(--surface-border-strong)', background: 'none', color: 'var(--text-primary)' }}>
            Approve submission
          </button>
        </div>
      </section>

      <section style={{ marginTop: 32, maxWidth: 640 }}>
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Payment status semantics</h2>
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
          {statuses.map((s) => {
            const m = HSP_PAYMENT_STATUS_META[s];
            const color =
              m.band === 'success' ? 'var(--success)'
              : m.band === 'failed' ? 'var(--danger)'
              : m.band === 'uncertain' ? 'var(--uncertain)'
              : 'var(--text-secondary)';
            return (
              <li key={s} className="surface" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span><code>{s}</code></span>
                <span style={{ color }}>
                  {m.userLabel}
                  {m.finalConfirmation ? ' ✓ final' : ''}
                </span>
              </li>
            );
          })}
        </ul>
        <p style={{ fontSize: 12, color: 'var(--uncertain)', marginTop: 12 }}>
          payment-safe and payment-timeout are NEVER treated as success — green is
          reserved for payment-finalized with attribution verified.
        </p>
      </section>
    </main>
  );
}
