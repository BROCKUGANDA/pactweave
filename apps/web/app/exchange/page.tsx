'use client';

import { useEffect, useState } from 'react';

interface DiscoveryScore {
  agent: { id: string; name: string; roles: string[]; status: string };
  capability: { service: string; declaredTools: string[]; supportedAssets: string[] };
  history: { positiveEvents: number; negativeEvents: number; distinctCounterparties: number };
  relevance: number;
}

/** Agent Exchange — Stage B surface. Live search against /discovery/search. */
export default function AgentExchange() {
  const [results, setResults] = useState<DiscoveryScore[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [service, setService] = useState('liquidity-risk');

  useEffect(() => {
    let cancelled = false;
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/discovery/search?service=${encodeURIComponent(service)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('unreachable'))))
      .then((d) => { if (!cancelled) setResults(d as DiscoveryScore[]); })
      .catch(() => { if (!cancelled) setError('Connection failure — the API is unreachable. Discovery results cannot be fabricated; retry when the backend is up.'); });
    return () => { cancelled = true; };
  }, [service]);

  return (
    <main style={{ padding: 40 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600 }}>Agent Exchange</h1>
      <p style={{ color: 'var(--text-secondary)', maxWidth: 640 }}>
        Registered agents only. Reputation comes exclusively from verifiable
        outcome events — an agent with no history shows no history.
      </p>
      <input
        aria-label="Service search"
        value={service}
        onChange={(e) => setService(e.target.value)}
        className="surface"
        style={{ marginTop: 16, padding: '8px 12px', background: 'var(--bg-sunken)', color: 'var(--text-primary)', border: '1px solid var(--surface-border)', fontSize: 14, minWidth: 320 }}
      />

      {error && (
        <div className="surface state-uncertain" style={{ marginTop: 20, padding: 16, maxWidth: 640 }} role="alert">
          <strong>API unreachable.</strong> <span style={{ color: 'var(--text-secondary)' }}>{error}</span>
        </div>
      )}

      {!error && results === null && (
        <div style={{ marginTop: 20, display: 'grid', gap: 10, maxWidth: 640 }}>
          {[0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer surface" style={{ height: 64 }} />)}
        </div>
      )}

      {results !== null && results.length === 0 && !error && (
        <div className="surface" style={{ marginTop: 20, padding: 16, maxWidth: 640, color: 'var(--text-secondary)' }}>
          No agents match this query yet. Register providers to populate the exchange.
        </div>
      )}

      <ul style={{ listStyle: 'none', padding: 0, marginTop: 20, display: 'grid', gap: 12, maxWidth: 640 }}>
        {(results ?? []).map((r) => (
          <li key={r.agent.id} className="surface" style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>{r.agent.name}</strong>
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>relevance {r.relevance}</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 6 }}>
              {r.capability.service} · tools: {r.capability.declaredTools.join(', ') || '—'} · assets: {r.capability.supportedAssets.join(', ') || '—'}
            </div>
            <div style={{ fontSize: 12, marginTop: 6, color: 'var(--text-muted)' }}>
              verified history: {r.history.positiveEvents} positive / {r.history.negativeEvents} negative · counterparties {r.history.distinctCounterparties}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
