/**
 * Risk Guardian types. The Risk Guardian fails closed: an assessment that
 * cannot complete is a block, not a pass.
 */

export type RiskDecision = 'allow' | 'block' | 'require_step_up';

export interface RiskAssessment {
  readonly id: string;
  readonly subjectType: 'payment_authorization' | 'agreement_acceptance' | 'counterparty' | 'evidence';
  readonly subjectId: string;
  readonly decision: RiskDecision;
  readonly factors: readonly {
    readonly name: string;
    readonly severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
    readonly detail: string;
  }[];
  /** Policy rules evaluated, with outcomes — for auditability. */
  readonly ruleOutcomes: readonly { readonly ruleId: string; readonly passed: boolean }[];
  readonly createdAt: string;
}
