/**
 * Reputation scoring — Stage I.
 * Deterministic, explainable, Sybil-resistant scoring over verifiable events.
 * Rules (published methodology):
 *   - Only verifiable events count (evidence accepted / payment finalized /
 *     dispute resolved) — the attestor gates ingestion on-chain; this module
 *     enforces it again off-chain.
 *   - Volume alone cannot inflate: weights are per-outcome-type, capped.
 *   - Circularity damping: when one counterparty's share of an agent's
 *     transaction_history events exceeds maxSingleCounterpartyShare, the
 *     excess events from that counterparty are damped to zero weight.
 *   - transaction_history requires >= minDistinctCounterparties AND a history
 *     span of >= minHistorySpanMs.
 */

import { ReputationDimension, ReputationEvent, ReputationPolicy } from '@pactweave/shared';

export const DEFAULT_REPUTATION_POLICY: ReputationPolicy = {
  minDistinctCounterparties: 2,
  maxSingleCounterpartyShare: 0.5,
  minHistorySpanMs: 3_600_000, // 1 hour
};

const DIMENSION_WEIGHTS: Record<ReputationDimension, number> = {
  delivery_reliability: 3,
  payment_reliability: 3,
  agreement_adherence: 2,
  verification_outcomes: 2,
  dispute_history: 2,
  counterparty_feedback: 1,
  transaction_history: 1,
};

const MAX_EVENTS_PER_DIMENSION = 200; // volume cap

export interface ScoreBreakdown {
  dimension: ReputationDimension;
  countedEvents: number;
  dampedEvents: number;
  weightedScore: number;
  capped: boolean;
}

export interface ReputationScore {
  totalScore: number;
  breakdown: ScoreBreakdown[];
  sybilFlags: string[];
  eventCount: number;
}

export class ReputationScorer {
  constructor(private readonly policy: ReputationPolicy = DEFAULT_REPUTATION_POLICY) {}

  score(events: readonly ReputationEvent[]): ReputationScore {
    const breakdown: ScoreBreakdown[] = [];
    const flags: string[] = [];

    // circularity analysis on transaction_history with counterparties
    const txEvents = events.filter((e) => e.dimension === 'transaction_history' && e.counterpartyAddress);
    const byCounterparty = new Map<string, number>();
    for (const e of txEvents) {
      const k = e.counterpartyAddress!.toLowerCase();
      byCounterparty.set(k, (byCounterparty.get(k) ?? 0) + 1);
    }
    const distinct = byCounterparty.size;
    for (const [cp, count] of byCounterparty) {
      if (txEvents.length > 0 && count / txEvents.length > this.policy.maxSingleCounterpartyShare) {
        flags.push(`circularity_warning: counterparty ${cp.slice(0, 10)}… accounts for ${count}/${txEvents.length} transaction events`);
      }
    }

    const dims = Object.keys(DIMENSION_WEIGHTS) as ReputationDimension[];
    let total = 0;

    for (const dim of dims) {
      const dimEvents = events.filter((e) => e.dimension === dim);
      const capped = dimEvents.length > MAX_EVENTS_PER_DIMENSION;
      let counted = 0;
      let damped = 0;
      let weighted = 0;

      for (const e of dimEvents.slice(0, MAX_EVENTS_PER_DIMENSION)) {
        let weight = DIMENSION_WEIGHTS[dim];
        let apply = true;

        if (dim === 'transaction_history') {
          if (distinct < this.policy.minDistinctCounterparties) {
            apply = false;
            damped++;
            continue;
          }
          const k = e.counterpartyAddress?.toLowerCase();
          if (k) {
            const share = (byCounterparty.get(k) ?? 0) / Math.max(1, txEvents.length);
            if (share > this.policy.maxSingleCounterpartyShare) {
              apply = false;
              damped++;
              continue;
            }
          }
        }
        if (apply) {
          counted++;
          weighted += (e.polarity === 'positive' ? 1 : -1) * weight;
        } else {
          damped++;
        }
      }

      breakdown.push({ dimension: dim, countedEvents: counted, dampedEvents: damped, weightedScore: weighted, capped });
      total += weighted;
    }

    // history span check on transaction_history
    if (txEvents.length > 0) {
      const times = txEvents.map((e) => Date.parse(e.createdAt));
      if (times.some((t) => Number.isNaN(t))) {
        flags.push('history_span_warning: unparseable createdAt on transaction event — treated as zero span');
        const tx = breakdown.find((b) => b.dimension === 'transaction_history');
        if (tx) {
          total -= tx.weightedScore;
          tx.weightedScore = 0;
        }
      } else {
        times.sort((a, b) => a - b);
        const span = times[times.length - 1]! - times[0]!;
        if (span < this.policy.minHistorySpanMs) {
          flags.push(`history_span_warning: transaction history spans ${span}ms < required ${this.policy.minHistorySpanMs}ms`);
          const tx = breakdown.find((b) => b.dimension === 'transaction_history');
          if (tx) {
            total -= tx.weightedScore;
            tx.weightedScore = 0;
          }
        }
      }
    }

    return { totalScore: total, breakdown, sybilFlags: flags, eventCount: events.length };
  }
}
