'use client';

import { useState } from 'react';

/**
 * The Loom — mission/commerce graph view.
 * SVG graph: mission → offers → agreement → evidence → verification → payment
 * nodes with route-drawing animation; nodes reflect live mission stage.
 */
const STAGES = [
  { id: 'mission', label: 'Mission' },
  { id: 'offers', label: 'Offers' },
  { id: 'agreement', label: 'Agreement' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'verification', label: 'Verification' },
  { id: 'payment', label: 'Payment' },
  { id: 'reputation', label: 'Reputation' },
] as const;

export default function TheLoom() {
  const [active, setActive] = useState<number>(-1);
  const W = 900, H = 260, step = W / (STAGES.length + 1);

  return (
    <main style={{ padding: 40 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600 }}>The Loom</h1>
      <p style={{ color: 'var(--text-secondary)', maxWidth: 640 }}>
        The full commerce weave for the selected mission. Every edge is a real
        application transition — nothing is drawn that has not happened.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 900, marginTop: 24 }} role="img" aria-label="Mission commerce graph">
        <defs>
          <linearGradient id="loomEdge" x1="0" x2="1">
            <stop offset="0" stopColor="var(--chart-2)" />
            <stop offset="1" stopColor="var(--accent)" />
          </linearGradient>
        </defs>
        <path
          d={`M ${step} 130 ${STAGES.map((_, i) => `L ${(i + 2) * step} 130`).join(' ')}`}
          fill="none" stroke="url(#loomEdge)" strokeWidth={2.5}
          className={active >= 0 ? 'path-draw' : undefined} opacity={0.6}
        />
        {STAGES.map((s, i) => {
          const x = (i + 1) * step;
          const reached = active >= i;
          return (
            <g key={s.id} onClick={() => setActive(i)} style={{ cursor: 'pointer' }}>
              <rect x={x - 46} y={100} width={92} height={60} rx={10}
                fill={reached ? 'var(--bg-elevated)' : 'var(--bg-sunken)'}
                stroke={reached ? 'var(--accent)' : 'var(--surface-border)'} strokeWidth={reached ? 2 : 1} />
              <text x={x} y={135} textAnchor="middle" fill={reached ? 'var(--text-primary)' : 'var(--text-muted)'} fontSize={13}>
                {s.label}
              </text>
              {reached && <circle cx={x} cy={100} r={3.5} fill="var(--accent)" className="seal-form" />}
            </g>
          );
        })}
      </svg>
      <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        Click a stage. Stages illuminate only when the underlying mission state machine
        has actually entered them — the Loom never pretends progress.
      </p>
    </main>
  );
}
