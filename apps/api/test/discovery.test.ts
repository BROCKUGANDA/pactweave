import { describe, expect, it } from 'vitest';
import { DiscoveryService, DiscoveryQuery } from '../src/discovery/discovery.service.js';
import { AgentCapability, AgentIdentity, ReputationEvent } from '@pactweave/shared';

const identity = (id: string, status: AgentIdentity['status'] = 'active'): AgentIdentity => ({
  id,
  name: id,
  roles: ['service'],
  controllerAddress: '0x' + '0'.repeat(40),
  status,
  createdAt: new Date().toISOString(),
});

const cap = (agentId: string, over: Partial<AgentCapability> = {}): AgentCapability => ({
  agentId,
  service: 'liquidity-risk assessment',
  declaredTools: ['pool_reader'],
  supportedNetworks: ['hsk-testnet'],
  supportedAssets: ['USDC'],
  ...over,
});

const ev = (agentId: string, over: Partial<ReputationEvent> = {}): ReputationEvent => ({
  id: crypto.randomUUID(),
  agentId,
  dimension: 'delivery_reliability',
  polarity: 'positive',
  weight: '1',
  createdAt: new Date().toISOString(),
  ...over,
});

describe('DiscoveryService', () => {
  const svc = new DiscoveryService();

  const providers = [
    { identity: identity('a'), capability: cap('a') },
    { identity: identity('b'), capability: cap('b', { service: 'market intelligence', supportedAssets: ['HSK'] }) },
    { identity: identity('c', 'suspended'), capability: cap('c') },
  ];

  const q: DiscoveryQuery = { service: 'liquidity-risk', network: 'hsk-testnet', asset: 'USDC' };

  it('ranks matching providers first and excludes suspended', () => {
    const res = svc.search(q, providers, []);
    expect(res.map((r) => r.agent.id)).toEqual(['a']);
  });

  it('reports zero history when no verifiable events exist — never fabricates', () => {
    const res = svc.search(q, providers, [])[0]!;
    expect(res.history.positiveEvents).toBe(0);
    expect(res.history.negativeEvents).toBe(0);
    expect(res.history.deliveryReliabilityEvents).toBe(0);
  });

  it('uses only recorded events for relevance', () => {
    const events = [ev('a'), ev('a'), ev('a', { polarity: 'negative' })];
    const scored = svc.search(q, providers, events);
    const withHistory = scored.find((r) => r.agent.id === 'a')!;
    expect(withHistory.history.positiveEvents).toBe(2);
    expect(withHistory.history.negativeEvents).toBe(1);
    expect(withHistory.relevance).toBeGreaterThan(60);
  });

  it('tracks distinct counterparties for circularity visibility', () => {
    const events = [
      ev('a', { dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev('a', { dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev('a', { dimension: 'transaction_history', counterpartyAddress: '0xbbb' }),
    ];
    const res = svc.search(q, providers, events)[0]!;
    expect(res.history.distinctCounterparties).toBe(2);
  });

  it('filters unavailable agents unless explicitly included', () => {
    const avail = new Map([['a', false]]);
    expect(svc.search(q, providers, [], avail)).toHaveLength(0);
    const incl = svc.search(q, providers, [], avail, );
    expect(incl.some((r) => r.agent.id === 'a')).toBe(false); // includeUnavailable not set
    const withInclude = svc.search({ ...q, includeUnavailable: true }, providers, [], avail);
    expect(withInclude.some((r) => r.agent.id === 'a' && r.unavailable)).toBe(true);
  });
});
