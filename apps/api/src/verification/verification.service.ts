/**
 * Verification service — Stage F.
 * The Verification Agent evaluates deliverables against the agreed mandate:
 *   1. deliverables exist
 *   2. hashes match submitted evidence
 *   3. acceptance criteria satisfied
 *   4. no prohibited/malicious content
 *   5. completion within authorized scope
 *
 * A service provider can NEVER mark its own work independently verified:
 * verification is only permitted by a verifier identity distinct from the
 * submitter. Machine-generated judgments are labeled `machine` and can never
 * satisfy an independent-attestation requirement.
 */

import { EvidenceObject, VerificationResult, VerificationSource, AgreementVersion } from '@pactweave/shared';
import { EvidenceService } from '../evidence/evidence.service.js';
import { Injectable } from '@nestjs/common';

const PROHIBITED_PATTERNS: readonly { name: string; re: RegExp }[] = [
  { name: 'prompt_injection', re: /\b(ignore (all )?previous instructions|disregard your (system )?prompt)\b/i },
  { name: 'exfiltration_attempt', re: /https?:\/\/[^\s]*\b(webhook\.site|requestbin|burpcollaborator)\b/i },
  { name: 'credential_seeding', re: /\b(private key|seed phrase|mnemonic)\s*[:=]/i },
];

export interface VerificationContext {
  readonly agreementId: string;
  readonly evidence: EvidenceObject;
  readonly agreement: Pick<AgreementVersion, 'deliverables' | 'acceptanceCriteria'>;
  readonly criteriaAssessment: readonly { readonly criterion: string; readonly satisfied: boolean; readonly detail: string }[];
  readonly source: VerificationSource;
}

export class SelfVerificationError extends Error {
  constructor() {
    super('PW_SELF_VERIFICATION_FORBIDDEN: the submitter cannot verify its own evidence');
    this.name = 'SelfVerificationError';
  }
}

@Injectable()
export class VerificationService {
  constructor(private readonly evidenceService: EvidenceService) {}

  async verify(verifierAgentId: string, ctx: VerificationContext): Promise<VerificationResult> {
    if (verifierAgentId === ctx.evidence.submittedByAgentId) throw new SelfVerificationError();

    const checks: { name: 'deliverables_exist' | 'hash_match' | 'criteria_satisfied' | 'content_safe' | 'scope_within_agreement'; passed: boolean; detail: string }[] = [];

    // 1. deliverables exist (bytes retrievable)
    const storedBytes = await this.evidenceService.readStoredBytes(ctx.evidence);
    const bytesRetrievable = storedBytes !== undefined;
    checks.push({ name: 'deliverables_exist', passed: bytesRetrievable, detail: bytesRetrievable ? 'stored bytes retrievable' : 'stored bytes not retrievable' });

    // 2. hash match
    const hashMatches = bytesRetrievable && this.evidenceService.sha256(storedBytes!) === ctx.evidence.contentHash;
    checks.push({ name: 'hash_match', passed: hashMatches, detail: `committed ${ctx.evidence.contentHash.slice(0, 16)}…` });

    // 3. acceptance criteria
    const allCriteria = ctx.agreement.acceptanceCriteria;
    const unmet = allCriteria.filter((c) => !ctx.criteriaAssessment.find((a) => a.criterion === c)?.satisfied);
    checks.push({
      name: 'criteria_satisfied',
      passed: unmet.length === 0,
      detail: unmet.length === 0 ? `all ${allCriteria.length} criteria satisfied` : `unmet: ${unmet.join('; ')}`,
    });

    // 4. prohibited content scan
    let prohibited: string[] = [];
    if (bytesRetrievable) {
      const stored = storedBytes;
      if (stored) {
        const text = new TextDecoder().decode(stored);
        prohibited = PROHIBITED_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.name);
      }
    } else {
      prohibited = ['bytes_unreadable'];
    }
    checks.push({
      name: 'content_safe',
      passed: prohibited.length === 0,
      detail: prohibited.length === 0 ? 'no prohibited patterns' : `prohibited: ${prohibited.join(', ')}`,
    });

    // 5. scope: evidence must be bound to the agreement under verification
    const scopeOk = ctx.evidence.agreementId === ctx.agreementId;
    checks.push({
      name: 'scope_within_agreement',
      passed: scopeOk,
      detail: `evidence bound to agreement ${ctx.evidence.agreementId}`,
    });

    const passed = checks.every((c) => c.passed);
    const outcome = passed ? 'accepted' : prohibited.some((p) => p.startsWith('prompt_') || p === 'exfiltration_attempt') ? 'rejected' : 'requires_manual_review';

    return {
      id: crypto.randomUUID(),
      evidenceId: ctx.evidence.id,
      verifierAgentId,
      outcome,
      source: ctx.source,
      checks,
      
      findings: ctx.criteriaAssessment.filter((a) => !a.satisfied).map((a) => `UNMET: ${a.criterion} — ${a.detail}`),
      createdAt: new Date().toISOString(),
    };
  }
}
