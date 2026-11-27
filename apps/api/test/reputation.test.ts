import { describe, expect, it } from 'vitest';
import { ReputationScorer } from '../src/reputation/reputation.scorer.js';
import { ReputationEvent } from '@pactweave/shared';

const ev = (over: Partial<ReputationEvent>): ReputationEvent => ({
  id: crypto.randomUUID(),
  agentId: 'a',
  dimension: 'delivery_reliability',
  polarity: 'positive',
  weight: '1',
  createdAt: new Date().toISOString(),
  ...over,
});

describe('ReputationScorer — Sybil resistance', () => {
  const scorer = new ReputationScorer();

  it('scores dimensions with per-outcome weights, positive minus negative', () => {
    const s = scorer.score([
      ev({ dimension: 'delivery_reliability', polarity: 'positive' }), // +3
      ev({ dimension: 'delivery_reliability', polarity: 'negative' }), // -3
      ev({ dimension: 'payment_reliability', polarity: 'positive' }), // +3
    ]);
    const delivery = s.breakdown.find((b) => b.dimension === 'delivery_reliability')!;
    expect(delivery.weightedScore).toBe(0);
    expect(s.totalScore).toBe(3);
  });

  it('zeroes transaction_history with only ONE distinct counterparty (Sybil)', () => {
    const s = scorer.score([
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
    ]);
    const tx = s.breakdown.find((b) => b.dimension === 'transaction_history')!;
    expect(tx.weightedScore).toBe(0);
    expect(tx.dampedEvents).toBe(3);
    expect(s.sybilFlags.some((f) => f.includes('circularity_warning'))).toBe(true);
  });

  it('allows healthy counterparty distribution (with adequate history span)', () => {
    const now = Date.now();
    const s = scorer.score([
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa', createdAt: new Date(now - 7_200_000).toISOString() }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xbbb', createdAt: new Date(now).toISOString() }),
    ]);
    const tx = s.breakdown.find((b) => b.dimension === 'transaction_history')!;
    expect(tx.weightedScore).toBe(2); // two events × weight 1
    expect(tx.dampedEvents).toBe(0);
  });

  it('damps events when one counterparty exceeds the share threshold', () => {
    const s = scorer.score([
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa' }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xbbb' }),
    ]);
    const tx = s.breakdown.find((b) => b.dimension === 'transaction_history')!;
    expect(tx.dampedEvents).toBeGreaterThan(0);
    expect(tx.weightedScore).toBeLessThan(4);
  });

  it('zeroes transaction_history when the span is too short (fresh Sybil burst)', () => {
    const now = Date.now();
    const s = scorer.score([
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xaaa', createdAt: new Date(now).toISOString() }),
      ev({ dimension: 'transaction_history', counterpartyAddress: '0xbbb', createdAt: new Date(now + 1000).toISOString() }),
    ]);
    const tx = s.breakdown.find((b) => b.dimension === 'transaction_history')!;
    expect(tx.weightedScore).toBe(0);
    expect(s.sybilFlags.some((f) => f.includes('history_span_warning'))).toBe(true);
  });

  it('caps volume: 500 identical events score no more than the cap', () => {
    const many = Array.from({ length: 500 }, () => ev({ dimension: 'delivery_reliability' }));
    const s = scorer.score(many);
    const d = s.breakdown.find((b) => b.dimension === 'delivery_reliability')!;
    expect(d.countedEvents).toBe(200);
    expect(d.weightedScore).toBe(600); // 200 × 3
  });

  it('reports zero for zero events — never fabricates', () => {
    const s = scorer.score([]);
    expect(s.totalScore).toBe(0);
    expect(s.sybilFlags).toHaveLength(0);
  });
});
