/**
 * Payment polling worker — 15-second cadence via query_payment, with the
 * state-transition rules from Part V:
 *   - payment-submitted / payment-safe are NOT finalized (never green)
 *   - payment-timeout is recoverable: keep both identifiers, resume monitoring
 *   - uncertain outcomes never trigger resubmission
 *   - attribution_verified is checked before claiming team attribution
 */

import { HspPaymentService } from '../hsp/hsp-payment.service.js';
import { HspUnavailableError } from '../hsp/hsp-mcp-client.js';

export const POLL_INTERVAL_MS = 15_000;

export interface PollState {
  orderId: string;
  flowId: string;
  paymentRequestId: string;
  lastStatus?: string;
  finalized: boolean;
  attempts: number;
}

export interface PollOutcome {
  readonly status: string;
  readonly known: boolean;
  readonly finalized: boolean;
  readonly uncertain: boolean;
  readonly userLabel: string;
  readonly txHash?: string;
  readonly attributionVerified?: boolean;
  /** Raw HSP response — persisted to payment_status_events verbatim. */
  readonly raw: Record<string, unknown>;
}

export class PaymentPoller {
  constructor(private readonly hsp: HspPaymentService) {}

  /** Single poll tick — safe to call repeatedly; no resubmission, ever. */
  async poll(state: PollState): Promise<PollOutcome> {
    HspPaymentService.validateRecoveryIdentifiers(state);
    state.attempts++;

    let result;
    try {
      result = await this.hsp.queryPayment(state.flowId, state.paymentRequestId);
    } catch (err) {
      // Network/gateway failure is NOT payment failure: remain uncertain,
      // keep polling with retained identifiers.
      const unavailable = err instanceof HspUnavailableError;
      return {
        status: state.lastStatus ?? 'query-unavailable',
        known: false,
        finalized: false,
        uncertain: true,
        userLabel: unavailable
          ? 'HSP unavailable — payment state unknown, monitoring continues'
          : 'Query error — payment state unknown, monitoring continues',
        raw: { error: String(err) },
      };
    }

    const cls = HspPaymentService.classify(result.status);
    state.lastStatus = result.status;
    state.finalized = cls.finalized;

    return {
      status: result.status,
      known: cls.known,
      finalized: cls.finalized,
      uncertain: cls.uncertain,
      userLabel: cls.userLabel,
      ...(result.txHash !== undefined ? { txHash: result.txHash } : {}),
      ...(result.attributionVerified !== undefined ? { attributionVerified: result.attributionVerified } : {}),
      raw: result.raw,
    };
  }

  /**
   * Only settlement attestation + reputation update may proceed when this
   * returns true: status payment-finalized AND attribution_verified.
   */
  static readyForSettlement(outcome: PollOutcome): boolean {
    return outcome.finalized === true && outcome.attributionVerified === true;
  }
}
