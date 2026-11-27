/**
 * Mission domain types — Stage A of the Pactweave commerce flow.
 * A mission is the normalized object extracted from a natural-language request.
 */
import { HskNetwork } from '../chains/hsk.js';

export type AgentRole =
  | 'procurement'
  | 'negotiation'
  | 'service'
  | 'verification'
  | 'risk_guardian'
  | 'payment'
  | 'reputation';

export type ApprovalPolicy = 'manual_every_step' | 'manual_on_payment_only' | 'auto_within_budget';

export interface MissionRequirements {
  /** Structured acceptance criteria evaluated by the Verification Agent. */
  readonly acceptanceCriteria: readonly string[];
  /** Evidence the provider must submit. */
  readonly evidenceRequirements: readonly string[];
  /** Constraints on who may receive payment, if any. */
  readonly recipientConstraints?: readonly string[];
}

export interface Mission {
  readonly id: string;
  readonly requesterId: string;
  /** Original user instruction, retained verbatim for audit. */
  readonly rawInstruction: string;
  readonly requestedService: string;
  readonly requirements: MissionRequirements;
  /** Budget ceiling in the payment asset's smallest display-consistent decimal unit (string, never float). */
  readonly budgetRaw: string;
  readonly budgetCurrency: string;
  readonly preferredToken?: string;
  readonly network: HskNetwork;
  readonly deadlineMs: number;
  readonly approvalPolicy: ApprovalPolicy;
  readonly createdAt: string;
}

export const MISSION_STAGES = [
  'created',
  'discovering',
  'negotiating',
  'agreement_formed',
  'executing',
  'verifying',
  'awaiting_payment',
  'paying',
  'settled',
  'failed',
  'cancelled',
] as const;
export type MissionStage = (typeof MISSION_STAGES)[number];
