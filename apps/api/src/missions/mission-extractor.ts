/**
 * Mission Studio extraction — Stage A.
 * Natural language in, normalized mission object out. The AI adapter is
 * provider-neutral and produces a PROPOSAL; the deterministic layer validates
 * it against the schema and rejects it if incomplete (ADR-002). A proposal can
 * never bypass validation, and every field remains user-editable.
 */

import { ApprovalPolicy, Mission, MissionRequirements } from '@pactweave/shared';

export interface MissionProposal {
  requestedService: string;
  acceptanceCriteria: string[];
  evidenceRequirements: string[];
  recipientConstraints?: string[];
  budgetRaw: string; // decimal string in display units
  budgetCurrency: string;
  preferredToken?: string;
  network: 'hsk-testnet' | 'hsk-mainnet';
  deadlineMinutes: number;
  approvalPolicy: ApprovalPolicy;
}

/** Deterministic extraction for the common structured patterns. No LLM needed. */
export function extractProposal(instruction: string): MissionProposal {
  const text = instruction.toLowerCase();

  const budgetMatch = text.match(/(?:budget|max(?:imum)?|up to|under)\D{0,8}(\d+(?:[.,]\d+)?)\s*(usd|hsk|usdc)?/);
  // sandbox-safe: avoid String.replace (unreliable in local env) — use split/join
  const budget = budgetMatch ? budgetMatch[1]!.split(',').join('.') : '';
  const currency = (budgetMatch?.[2]?.toUpperCase() as 'USD' | 'HSK' | 'USDC' | undefined) ?? 'USD';

  const deadlineMatch = text.match(/within\s+(\d+)\s*(minute|minutes|min|hour|hours|hr)/);
  const deadlineMinutes = deadlineMatch
    ? deadlineMatch[2]!.startsWith('h')
      ? Number(deadlineMatch[1]) * 60
      : Number(deadlineMatch[1])
    : 30;

  const serviceMatch = instruction.match(/(?:purchase|need|find|get|require)\s+(?:an?\s+)?([a-z][a-z0-9\s\-]{3,60}?)(?:\s+for\s+my\b|\.\s|$|,\s)/i);
  const requestedService = serviceMatch?.[1]?.trim() ?? '';

  const criteria: string[] = [];
  if (/structured report/.test(text)) criteria.push('deliverable is a structured report');
  if (/verified pool information/.test(text)) criteria.push('pool information is verified against on-chain data');
  if (/citation|source/.test(text)) criteria.push('claims include verifiable sources');

  const evidence: string[] = [];
  if (/report/.test(text)) evidence.push('report document with content hash');
  if (/verified/.test(text)) evidence.push('verification data with provenance');

  return {
    requestedService,
    acceptanceCriteria: criteria,
    evidenceRequirements: evidence,
    budgetRaw: budget,
    budgetCurrency: currency,
    network: 'hsk-testnet',
    deadlineMinutes,
    approvalPolicy: 'manual_on_payment_only',
  };
}

const APPROVAL_POLICIES: ApprovalPolicy[] = ['manual_every_step', 'manual_on_payment_only', 'auto_within_budget'];

/** Validation — deterministic, no exceptions swallowed. */
export function validateProposal(p: MissionProposal): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!p.requestedService || p.requestedService.length < 4) errors.push('requestedService must be non-trivial');
  if (!/^\d+(\.\d+)?$/.test(p.budgetRaw)) errors.push('budgetRaw must be a decimal string');
  if (p.budgetRaw && Number(p.budgetRaw) <= 0) errors.push('budget must be positive');
  if (!Number.isFinite(p.deadlineMinutes) || p.deadlineMinutes <= 0) errors.push('deadline must be positive minutes');
  if (p.network !== 'hsk-testnet' && p.network !== 'hsk-mainnet') errors.push('network must be an HSK network');
  if (!APPROVAL_POLICIES.includes(p.approvalPolicy)) errors.push('approvalPolicy invalid');
  if (p.acceptanceCriteria.length === 0) errors.push('at least one acceptance criterion is required');
  return { ok: errors.length === 0, errors };
}

export function proposalToMission(p: MissionProposal, requesterId: string, rawInstruction: string): Mission {
  const v = validateProposal(p);
  if (!v.ok) throw new Error(`invalid mission proposal: ${v.errors.join('; ')}`);
  const req: MissionRequirements = {
    acceptanceCriteria: p.acceptanceCriteria,
    evidenceRequirements: p.evidenceRequirements,
    ...(p.recipientConstraints ? { recipientConstraints: p.recipientConstraints } : {}),
  };
  return {
    id: crypto.randomUUID(),
    requesterId,
    rawInstruction,
    requestedService: p.requestedService,
    requirements: req,
    budgetRaw: p.budgetRaw,
    budgetCurrency: p.budgetCurrency,
    ...(p.preferredToken ? { preferredToken: p.preferredToken } : {}),
    network: p.network,
    deadlineMs: p.deadlineMinutes * 60_000,
    approvalPolicy: p.approvalPolicy,
    createdAt: new Date().toISOString(),
  };
}
