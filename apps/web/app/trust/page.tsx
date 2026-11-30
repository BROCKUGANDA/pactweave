'use client';

import { useEffect, useState } from 'react';
import { txExplorerUrl, addressExplorerUrl, HSK_CHAINS } from '@pactweave/shared';

/**
 * Trust Graph — Stage I surface. Renders the reputation breakdown for an agent
 * from verifiable events only. Sybil flags are surfaced, never hidden.
 */
export default function TrustGraph() {
  const [score, setScore] = useState<{ totalScore: number; breakdown: { dimension: string; weightedScore: number; countedEvents: number; dampedEvents: number }[]; sybilFlags: string[] } | null>(null);
  const [anchors, setAnchors] = useState<{ entity_type: string; entity_id: string; tx_hash?: string; status: string }[] | null>(null);

  useEffect(() => {
    const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
    const agentId = process.env.NEXT_PUBLIC_DEMO_AGENT_ID ?? 'demo-provider';
    fetch(`${api}/reputation/agents/${encodeURIComponent(agentId)}`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setScore).catch(() => setScore(null));
    fetch(`${api}/anchors`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setAnchors).catch(() => setAnchors(null));
  }, []);

  return (
    <main style={{ padding: 40 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600 }}>Trust Graph</h1>
      <p style={{ color: 'var(--text-secondary)', maxWidth: 640 }}>
        Reputation is a deterministic function of verifiable events — explainable
        and independently inspectable. Volume alone cannot inflate a score.
      </p>

      {score === null ? (
        <div className="surface" style={{ marginTop: 20, padding: 16, maxWidth: 640, color: 'var(--text-secondary)' }}>
          No reputation data for this agent yet — agents start at zero.
        </div>
      ) : (
        <>
          <div className="surface" style={{ marginTop: 20, padding: 20, maxWidth: 640 }}>
            <strong style={{ fontSize: 22 }}>{score.totalScore}</strong>
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}> total (deterministic)</span>
            <table style={{ width: '100%', fontSize: 13, marginTop: 12, borderCollapse: 'collapse' }}>
              <tbody>
                {score.breakdown.map((b) => (
                  <tr key={b.dimension}>
                    <td style={{ padding: '4px 0', color: 'var(--text-secondary)' }}>{b.dimension}</td>
                    <td style={{ textAlign: 'right' }}>{b.weightedScore}</td>
                    <td style={{ textAlign: 'right', color: 'var(--text-muted)', paddingLeft: 12 }}>
                      {b.countedEvents} counted{b.dampedEvents > 0 ? `, ${b.dampedEvents} damped` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {score.sybilFlags.length > 0 && (
            <div className="surface state-uncertain" style={{ marginTop: 12, padding: 14, maxWidth: 640, fontSize: 13 }}>
              {score.sybilFlags.map((f) => <div key={f}>⚠ {f}</div>)}
            </div>
          )}
        </>
      )}

      <h2 style={{ fontSize: 16, marginTop: 32 }}>On-chain anchors</h2>
      {anchors === null || anchors.length === 0 ? (
        <div className="surface" style={{ marginTop: 12, padding: 16, maxWidth: 640, color: 'var(--text-secondary)', fontSize: 13 }}>
          No anchors yet. Agreements, evidence and settlements anchor to HSK Chain
          ({HSK_CHAINS['hsk-testnet'].name}, chain {HSK_CHAINS['hsk-testnet'].chainId}) once
          contracts are deployed. Anchors are independently inspectable application
          records — not proof that off-chain statements are true.
        </div>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, marginTop: 12, display: 'grid', gap: 8, maxWidth: 640 }}>
          {anchors.map((a) => (
            <li key={a.entity_id} className="surface" style={{ padding: 12, fontSize: 13, display: 'flex', justifyContent: 'space-between' }}>
              <span>{a.entity_type} · {a.entity_id.slice(0, 12)}…</span>
              {a.tx_hash ? (
                <a href={txExplorerUrl('hsk-testnet', a.tx_hash)} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
                  {a.tx_hash.slice(0, 10)}… ↗
                </a>
              ) : (
                <span style={{ color: 'var(--uncertain)' }}>{a.status}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
