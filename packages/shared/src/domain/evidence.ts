/**
 * Evidence and verification domain types — Stages E/F.
 * A provider can never mark its own work independently verified.
 */

export type EvidenceProvenance = 'service_agent' | 'third_party' | 'manual_upload';

export interface EvidenceObject {
  readonly id: string;
  readonly agreementId: string;
  readonly version: number;
  /** SHA-256 of the deliverable bytes. */
  readonly contentHash: string;
  readonly storageUri: string;
  readonly mimeType: string;
  readonly submittedByAgentId: string;
  readonly provenance: EvidenceProvenance;
  readonly submittedAt: string;
}

export type VerificationOutcome = 'accepted' | 'rejected' | 'requires_manual_review';

export type VerificationSource = 'machine' | 'independent_agent' | 'human_reviewed';

export interface VerificationResult {
  readonly id: string;
  readonly evidenceId: string;
  readonly verifierAgentId: string;
  readonly outcome: VerificationOutcome;
  /** Distinguishes machine judgment from independent/human attestation. */
  readonly source: VerificationSource;
  readonly checks: readonly {
    readonly name: 'deliverables_exist' | 'hash_match' | 'criteria_satisfied' | 'content_safe' | 'scope_within_agreement';
    readonly passed: boolean;
    readonly detail: string;
  }[];
  /** Verified when source !== 'machine'; signature of the attestation. */
  readonly attestationSignature?: string;
  readonly findings: readonly string[];
  readonly createdAt: string;
}
