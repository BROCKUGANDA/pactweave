/**
 * Agent identity, capability and reputation domain types — Stages B/I.
 * No fabricated ratings: reputation derives only from recorded verifiable
 * outcome events.
 */
import { AgentRole } from './mission.js';

export interface AgentIdentity {
  readonly id: string;
  readonly onchainAgentId?: string;
  readonly name: string;
  readonly roles: readonly AgentRole[];
  readonly controllerAddress: string;
  readonly status: 'active' | 'suspended' | 'revoked';
  readonly createdAt: string;
}

export interface AgentCapability {
  readonly agentId: string;
  readonly service: string;
  readonly declaredTools: readonly string[];
  readonly supportedNetworks: readonly string[];
  readonly supportedAssets: readonly string[];
  /** Reference pricing in raw units; actual price set per-offer. */
  readonly pricingRaw?: string;
  readonly securityAttestationUri?: string;
}

export interface AgentEndpoint {
  readonly agentId: string;
  readonly transport: 'http' | 'websocket' | 'mcp';
  readonly uri: string;
  readonly available: boolean;
  readonly lastCheckedAt?: string;
}

export type ReputationDimension =
  | 'delivery_reliability'
  | 'payment_reliability'
  | 'agreement_adherence'
  | 'verification_outcomes'
  | 'dispute_history'
  | 'counterparty_feedback'
  | 'transaction_history';

export type ReputationEventPolarity = 'positive' | 'negative';

export interface ReputationEvent {
  readonly id: string;
  readonly agentId: string;
  readonly dimension: ReputationDimension;
  readonly polarity: ReputationEventPolarity;
  /** Weight derived from verifiable outcome type — not from event volume. */
  readonly weight: string;
  readonly sourceEvidenceId?: string;
  readonly sourceAgreementId?: string;
  readonly sourceHspFlowId?: string;
  /** Counterparty for circularity analysis (address), where applicable. */
  readonly counterpartyAddress?: string;
  readonly createdAt: string;
}

/**
 * Sybil/circularity resistance knobs (explainable, inspectable scoring).
 * These are policy inputs — the score computation itself stays deterministic.
 */
export interface ReputationPolicy {
  /** Distinct counterparty addresses required before transaction_history weight counts. */
  readonly minDistinctCounterparties: number;
  /** Max share of events allowed to share one counterparty before circularity damping. */
  readonly maxSingleCounterpartyShare: number;
  /** Events must span at least this duration to count toward transaction_history. */
  readonly minHistorySpanMs: number;
}
