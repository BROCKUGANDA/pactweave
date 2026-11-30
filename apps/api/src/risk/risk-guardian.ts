/**
 * Risk Guardian — deterministic, fail-closed policy engine (ADR-002, Part X).
 * A policy check that cannot complete is a BLOCK, never a pass.
 */

import { ERROR_CODES } from '@pactweave/shared';

export type RiskDecision = 'allow' | 'block' | 'require_step_up';

export interface PolicyRule {
  readonly id: string;
  readonly kind: 'budget_ceiling' | 'recipient_allowlist' | 'quote_expiry' | 'network_guard' | 'duplicate_submission' | 'token_config_match';
  readonly evaluate: (ctx: RiskContext) => { passed: boolean; detail: string };
  readonly failClosed: boolean;
}

export interface RiskContext {
  readonly testnetOnlyMode: boolean;
  readonly network: string;
  readonly budgetCeilingRaw?: string;
  readonly amountRaw?: string;
  readonly recipient?: string;
  readonly recipientAllowlist?: readonly string[];
  readonly quoteExpiresAtMs?: number;
  readonly existingRecoverablePayment?: boolean;
  readonly hspTokenSymbol?: string;
  readonly hspTokenDecimals?: number;
  readonly requestedTokenSymbol?: string;
}

export interface RiskFinding {
  readonly ruleId: string;
  readonly passed: boolean;
  readonly detail: string;
}

/** All rules fail closed: exceptions inside evaluate() => not passed. */
export const DEFAULT_RULES: readonly PolicyRule[] = [
  {
    id: 'net-guard',
    kind: 'network_guard',
    failClosed: true,
    evaluate: (ctx) => {
      if (ctx.network.includes('mainnet') && ctx.testnetOnlyMode) {
        return { passed: false, detail: 'mainnet operation refused in testnet-only mode' };
      }
      return { passed: true, detail: `network ${ctx.network} permitted` };
    },
  },
  {
    id: 'budget-ceiling',
    kind: 'budget_ceiling',
    failClosed: true,
    evaluate: (ctx) => {
      if (ctx.amountRaw === undefined || ctx.budgetCeilingRaw === undefined) {
        return { passed: false, detail: 'amount or budget ceiling missing — cannot verify' };
      }
      // string/BigInt comparison — never floats
      return {
        passed: BigInt(ctx.amountRaw) <= BigInt(ctx.budgetCeilingRaw),
        detail: `amount ${ctx.amountRaw} vs ceiling ${ctx.budgetCeilingRaw}`,
      };
    },
  },
  {
    id: 'recipient-allowlist',
    kind: 'recipient_allowlist',
    failClosed: true,
    evaluate: (ctx) => {
      if (ctx.recipientAllowlist === undefined) {
        return { passed: true, detail: 'no allowlist configured (permissive by design)' };
      }
      if (ctx.recipientAllowlist.length === 0) {
        return { passed: false, detail: 'recipient allowlist explicitly empty — misconfiguration, fail closed' };
      }
      if (ctx.recipient === undefined) {
        return { passed: false, detail: 'recipient missing' };
      }
      return {
        passed: ctx.recipientAllowlist.some((a) => a.toLowerCase() === ctx.recipient!.toLowerCase()),
        detail: `recipient ${ctx.recipient} checked against allowlist`,
      };
    },
  },
  {
    id: 'quote-expiry',
    kind: 'quote_expiry',
    failClosed: true,
    evaluate: (ctx) => {
      if (ctx.quoteExpiresAtMs === undefined) {
        return { passed: false, detail: 'quote expiry missing — refusing to sign' };
      }
      if (ctx.quoteExpiresAtMs <= Date.now()) {
        return { passed: false, detail: 'quote expired — a new quote must be prepared and signed' };
      }
      return { passed: true, detail: 'quote within validity window' };
    },
  },
  {
    id: 'no-recoverable-dupe',
    kind: 'duplicate_submission',
    failClosed: true,
    evaluate: (ctx) => {
      if (ctx.existingRecoverablePayment) {
        return { passed: false, detail: 'an existing payment is still recoverable — resume monitoring instead of creating a replacement order' };
      }
      return { passed: true, detail: 'no recoverable prior payment' };
    },
  },
  {
    id: 'token-config-match',
    kind: 'token_config_match',
    failClosed: true,
    evaluate: (ctx) => {
      if (ctx.requestedTokenSymbol === undefined) {
        return { passed: true, detail: 'no token preference asserted — HSP chain config governs' };
      }
      if (ctx.hspTokenSymbol === undefined) {
        return { passed: false, detail: 'token configuration incomplete — get_chain_config required' };
      }
      const same = ctx.hspTokenSymbol.toLowerCase() === ctx.requestedTokenSymbol.toLowerCase();
      return {
        passed: same,
        detail: same
          ? 'requested token matches live HSP chain config'
          : `token mismatch: requested ${ctx.requestedTokenSymbol}, HSP authoritative ${ctx.hspTokenSymbol}`,
      };
    },
  },
];

export interface RiskAssessmentResult {
  readonly decision: RiskDecision;
  readonly findings: readonly RiskFinding[];
  readonly code?: keyof typeof ERROR_CODES;
}

export class RiskGuardian {
  constructor(private readonly rules: readonly PolicyRule[] = DEFAULT_RULES) {}

  /** Evaluates every rule. Any failure => block. Evaluation errors => block (fail closed). */
  assess(ctx: RiskContext): RiskAssessmentResult {
    const findings: RiskFinding[] = [];
    let blocked = false;
    let code: RiskAssessmentResult['code'];

    for (const rule of this.rules) {
      let outcome: { passed: boolean; detail: string };
      try {
        outcome = rule.evaluate(ctx);
      } catch (err) {
        outcome = { passed: false, detail: `rule evaluation error (fail closed): ${String(err)}` };
      }
      findings.push({ ruleId: rule.id, passed: outcome.passed, detail: outcome.detail });
      if (!outcome.passed) {
        blocked = true;
        if (!code) {
          code =
            rule.kind === 'quote_expiry'
              ? 'PW_HSP_QUOTE_EXPIRED'
              : rule.kind === 'network_guard'
                ? 'PW_NETWORK_POLICY'
                : rule.kind === 'duplicate_submission'
                  ? 'PW_DUPLICATE_SUBMISSION'
                  : 'PW_RISK_FAIL_CLOSED';
        }
      }
    }

    return {
      decision: blocked ? 'block' : 'allow',
      findings,
      ...(code !== undefined ? { code } : {}),
    };
  }
}
