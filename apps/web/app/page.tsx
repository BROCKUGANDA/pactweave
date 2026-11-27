'use client';

import { Wordmark } from '../components/brand';
import { useTheme } from '../components/theme-provider';

const NAV = [
  { href: '/', label: 'Mission Studio' },
  { href: '/exchange', label: 'Agent Exchange' },
  { href: '/loom', label: 'The Loom' },
  { href: '/settlement', label: 'Settlement Desk' },
  { href: '/trust', label: 'Trust Graph' },
  { href: '/policy', label: 'Policy Lab' },
];

export default function Home() {
  const { theme, setTheme } = useTheme();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', minHeight: '100vh' }}>
      <nav className="nav-rail" style={{ padding: 20 }}>
        <Wordmark />
        <ul style={{ listStyle: 'none', padding: 0, marginTop: 32, display: 'grid', gap: 10 }}>
          {NAV.map((n) => (
            <li key={n.href} style={{ color: 'var(--text-secondary)', fontSize: 14 }}>{n.label}</li>
          ))}
        </ul>
        <div style={{ marginTop: 40, fontSize: 12, color: 'var(--text-muted)' }}>
          <button
            aria-label="Toggle theme"
            onClick={() => setTheme(theme === 'obsidian-ledger' ? 'ivory-instrument' : 'obsidian-ledger')}
            className="surface"
            style={{ background: 'none', color: 'var(--text-secondary)', padding: '6px 10px' }}
          >
            Switch theme
          </button>
        </div>
      </nav>
      <main style={{ padding: 40 }}>
        <h1 style={{ fontSize: 28, fontWeight: 600 }}>Mission Studio</h1>
        <p style={{ color: 'var(--text-secondary)', maxWidth: 620 }}>
          Instruct Pactweave in plain language. Your mission is normalized into structured, editable
          requirements — service, acceptance criteria, budget, token, network, deadline, evidence and
          approval policy — before any agent is engaged.
        </p>
        <div className="surface" style={{ marginTop: 24, padding: 20, maxWidth: 620 }}>
          <textarea
            aria-label="Mission instruction"
            placeholder="e.g. Purchase a liquidity-risk assessment for my HSKChain portfolio. Maximum budget 5 USD. Require a structured report, verified pool information and delivery within 30 minutes."
            style={{
              width: '100%', minHeight: 110, background: 'var(--bg-sunken)', color: 'var(--text-primary)',
              border: '1px solid var(--surface-border)', borderRadius: 8, padding: 12, fontSize: 14,
            }}
          />
          <button
            disabled
            title="Wired to POST /missions in Phase 2"
            style={{ marginTop: 12, padding: '8px 16px', border: 'none', borderRadius: 8, background: 'var(--accent)', color: '#0c0d10' }}
          >
            Create mission
          </button>
        </div>
      </main>
    </div>
  );
}
