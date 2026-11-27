/**
 * Agreement domain types — Stage D.
 * Canonical, content-hashed, versioned. Amendments create new versions.
 */
import { HskNetwork } from '../chains/hsk.js';

export type AgreementStatus = 'proposed' | 'accepted' | 'executing' | 'completed' | 'disputed' | 'cancelled';

export interface AgreementVersion {
  readonly id: string;
  readonly agreementId: string;
  readonly version: number;
  /** SHA-256 of the canonical JSON serialization of this version's content. */
  readonly contentHash: string;
  readonly requesterAgentId: string;
  readonly providerAgentId: string;
  readonly missionId: string;
  readonly priceRaw: string;
  readonly denomination: string;
  readonly network: HskNetwork;
  readonly deliverables: readonly string[];
  readonly acceptanceCriteria: readonly string[];
  readonly deadlineMs: number;
  readonly expiresAtMs: number;
  readonly status: AgreementStatus;
  readonly supersedesVersion?: number;
  readonly createdAt: string;
}
