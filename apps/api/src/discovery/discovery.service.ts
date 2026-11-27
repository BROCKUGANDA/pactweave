/**
 * Agent Discovery — Stage B.
 * Deterministic, explainable capability matching over registered agents.
 * Scores derive ONLY from recorded data: capability match, declared tools,
 * supported network/assets, verifiable fulfillment counts from reputation
 * events. No invented ratings; an agent with no history shows zero history.
 */

import { AgentCapability, AgentIdentity, ReputationEvent, ReputationDimension } from '@pactweave/shared';

export interface DiscoveryQuery {
  readonly service?: string;
  readonly network?: string;
  readonly asset?: string;
  readonly requiredTools?: readonly string[];
  readonly includeUnavailable?: boolean;
}

export interface DiscoveryScore {
  readonly agent: AgentIdentity;
  readonly capability: AgentCapability;
  readonly match: {
    readonly serviceMatch: boolean;
    readonly networkMatch: boolean;
    readonly assetMatch: boolean;
    readonly toolsMissing: readonly string[];
  };
  /** Verifiable-history summary (zero when none — never fabricated). */
  readonly history: {
    readonly positiveEvents: number;
    readonly negativeEvents: number;
    readonly distinctCounterparties: number;
    readonly deliveryReliabilityEvents: number;
  };
  /** Deterministic 0–100 relevance for ordering; fully explainable. */
  readonly relevance: number;
  readonly unavailable: boolean;
}

function countBy(events: readonly ReputationEvent[], dimension: ReputationDimension, polarity?: 'positive' | 'negative'): number {
  return events.filter(
    (e) => e.dimension === dimension && (polarity === undefined || e.polarity === polarity),
  ).length;
}

export class DiscoveryService {
  /**
   * providers: registered agent identities + capabilities (from registry)
   * events: reputation events (from reputation module — verifiable only)
   */
  search(
    query: DiscoveryQuery,
    providers: readonly { identity: AgentIdentity; capability: AgentCapability }[],
    reputationEvents: readonly ReputationEvent[],
    availability: ReadonlyMap<string, boolean> = new Map(),
  ): DiscoveryScore[] {
    const results = providers
      .filter((p) => p.identity.status === 'active')
      .map((p) => {
        const cap = p.capability;
        const serviceMatch =
          query.service === undefined ||
          cap.service.toLowerCase().includes(query.service.toLowerCase()) ||
          query.service.toLowerCase().includes(cap.service.toLowerCase());
        const networkMatch =
          query.network === undefined ||
          cap.supportedNetworks.some((n) => n.toLowerCase() === query.network!.toLowerCase());
        const assetMatch =
          query.asset === undefined ||
          cap.supportedAssets.some((a) => a.toLowerCase() === query.asset!.toLowerCase());
        const toolsMissing = (query.requiredTools ?? []).filter(
          (t) => !cap.declaredTools.some((d) => d.toLowerCase() === t.toLowerCase()),
        );

        const agentEvents = reputationEvents.filter((e) => e.agentId === p.identity.id);
        const positive = agentEvents.filter((e) => e.polarity === 'positive').length;
        const negative = agentEvents.length - positive;
        const counterparties = new Set(
          agentEvents
            .map((e) => e.counterpartyAddress?.toLowerCase())
            .filter((a): a is string => a !== undefined),
        );

        // Explainable relevance: capability match dominates; verified history nudges.
        let relevance = 0;
        if (serviceMatch) relevance += 40;
        if (networkMatch) relevance += 20;
        if (assetMatch) relevance += 10;
        relevance += Math.max(0, 10 - toolsMissing.length * 5);
        // reliability signal only from real recorded events
        relevance += Math.min(20, Math.max(0, positive - negative) * 2);

        return {
          agent: p.identity,
          capability: cap,
          match: { serviceMatch, networkMatch, assetMatch, toolsMissing },
          history: {
            positiveEvents: positive,
            negativeEvents: negative,
            distinctCounterparties: counterparties.size,
            deliveryReliabilityEvents: countBy(agentEvents, 'delivery_reliability'),
          },
          relevance,
          unavailable: availability.get(p.identity.id) === false,
        } satisfies DiscoveryScore;
      })
      .filter((r) => {
        if (query.service !== undefined && !r.match.serviceMatch) return false;
        if (query.network !== undefined && !r.match.networkMatch) return false;
        if (query.asset !== undefined && !r.match.assetMatch) return false;
        if (!query.includeUnavailable && r.unavailable) return false;
        return true;
      });

    results.sort((a, b) => b.relevance - a.relevance);
    return results;
  }
}
