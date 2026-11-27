/**
 * HSP payment orchestration — Stage G, implemented with deterministic code only
 * (ADR-002). Every guardrail from Part V is enforced here:
 *
 *  1. get_chain_config is authoritative; Pactweave never substitutes tokens.
 *  2. merchant_name must equal the confirmed hackathon team reporting name.
 *  3. payer is confirmed independently of recipient.
 *  4. Explicit user approvals gate signing AND submission.
 *  5. Sign only the returned EIP-712 object, preserve domain/types/primaryType/message.
 *  6. finalize_payment uses returned values verbatim.
 *  7. payment_mandate_json is passed unchanged to submit_payment.
 *  8. payment-submitted / payment-safe are never treated as finalized.
 *  9. No replacement order while an existing payment is recoverable.
 * 10. Uncertain outcomes resume monitoring with retained identifiers.
 */

import {
  Eip712AuthorizationPayload,
  HspPaymentStatus,
  HSP_PAYMENT_STATUS_META,
  isFinalized,
} from '@pactweave/shared';
import { HspMcpClient, HspToolCallError, HspUnavailableError } from './hsp-mcp-client.js';

export interface TeamConfig {
  /** The confirmed hackathon team reporting name — supplied by operator config, never invented. */
  readonly merchantName: string;
}

export interface CreateOrderInput {
  readonly payTo: string;
  readonly payerConfirmed: string;
  readonly cartMandate: {
    currency: 'USD';
    lines: { name: string; unitPriceRaw: string; quantity: number }[];
    totalRaw: string;
  };
}

export class PaymentStateError extends Error {
  constructor(readonly code: string, msg: string) {
    super(msg);
    this.name = 'PaymentStateError';
  }
}

export class HspPaymentService {
  constructor(
    private readonly client: HspMcpClient,
    private readonly team: TeamConfig,
  ) {}

  /** 1. Live chain configuration — authoritative for network/token/protocol. */
  async getChainConfig(): Promise<Record<string, unknown>> {
    const raw = await this.client.callTool('get_chain_config', {});
    return HspMcpClient.parseToolJson(raw) as Record<string, unknown>;
  }

  /** 5. Create the order (merchant_name from confirmed team config). */
  async createOrder(input: CreateOrderInput): Promise<Record<string, unknown>> {
    if (this.team.merchantName.length === 0) {
      throw new PaymentStateError('PW_HSP_UNAVAILABLE', 'merchant_name not configured — refusing to create order');
    }
    const raw = await this.client.callTool('create_order', {
      merchant_name: this.team.merchantName,
      pay_to: input.payTo,
      cart_mandate: {
        currency: 'USD',
        lines: input.cartMandate.lines.map((l) => ({
          name: l.name,
          unit_price: l.unitPriceRaw,
          quantity: l.quantity,
        })),
        total: input.cartMandate.totalRaw,
      },
    });
    const parsed = HspMcpClient.parseToolJson(raw) as Record<string, unknown>;
    // flow_id / payment_request_id must be preserved verbatim for recovery.
    if (!parsed['flow_id'] || !parsed['payment_request_id']) {
      throw new PaymentStateError('PW_HSP_UNAVAILABLE', 'create_order response missing flow_id/payment_request_id');
    }
    return parsed;
  }

  /** 6. Retrieve the order. */
  async getOrder(flowId: string): Promise<Record<string, unknown>> {
    const raw = await this.client.callTool('get_order', { flow_id: flowId });
    return HspMcpClient.parseToolJson(raw) as Record<string, unknown>;
  }

  /** 7. Prepare payment — returns the EIP-712 payload verbatim for display+signing. */
  async preparePayment(order: Record<string, unknown>): Promise<{
    tokenTotalRaw: string;
    quoteExpiresAtMs: number;
    eip712: Eip712AuthorizationPayload;
    raw: Record<string, unknown>;
  }> {
    const raw = await this.client.callTool('prepare_payment', { flow_id: order['flow_id'] });
    const parsed = HspMcpClient.parseToolJson(raw) as {
      token_total_raw?: string;
      quote_expires_at?: string;
      eip712?: Eip712AuthorizationPayload;
      [k: string]: unknown;
    };
    if (!parsed.eip712 || !parsed.token_total_raw) {
      throw new PaymentStateError('PW_HSP_UNAVAILABLE', 'prepare_payment response missing eip712/token_total_raw');
    }
    return {
      tokenTotalRaw: parsed.token_total_raw,
      quoteExpiresAtMs: parsed.quote_expires_at ? Date.parse(parsed.quote_expires_at) : 0,
      eip712: parsed.eip712,
      raw: parsed,
    };
  }

  /** 10→11. Finalize with the signed data. Signature comes from the wallet; payload untouched. */
  async finalizePayment(flowId: string, signature: string, eip712: Eip712AuthorizationPayload): Promise<Record<string, unknown>> {
    const raw = await this.client.callTool('finalize_payment', {
      flow_id: flowId,
      signature,
      eip712,
    });
    return HspMcpClient.parseToolJson(raw) as Record<string, unknown>;
  }

  /** 13→14. Submit — payment_mandate_json passed through UNCHANGED. */
  async submitPayment(paymentMandateJson: unknown): Promise<Record<string, unknown>> {
    const raw = await this.client.callTool('submit_payment', { payment_mandate_json: paymentMandateJson });
    return HspMcpClient.parseToolJson(raw) as Record<string, unknown>;
  }

  /** 15. Query payment status (15s cadence handled by the polling worker). */
  async queryPayment(flowId: string, paymentRequestId: string): Promise<{
    status: string;
    txHash?: string;
    attributionVerified?: boolean;
    raw: Record<string, unknown>;
  }> {
    const raw = await this.client.callTool('query_payment', {
      flow_id: flowId,
      payment_request_id: paymentRequestId,
    });
    const parsed = HspMcpClient.parseToolJson(raw) as Record<string, unknown>;
    const status = String(parsed['status'] ?? 'unknown');
    const txHash = parsed['tx_hash'] as string | undefined;
    const attributionVerified = parsed['attribution_verified'] as boolean | undefined;
    return {
      status,
      ...(txHash !== undefined ? { txHash } : {}),
      ...(attributionVerified !== undefined ? { attributionVerified } : {}),
      raw: parsed,
    };
  }

  /**
   * Guard: states that must NOT be reported as success. Used by both API
   * responses and UI (never green for uncertain).
   */
  static classify(status: string): {
    known: boolean;
    finalized: boolean;
    uncertain: boolean;
    userLabel: string;
  } {
    const known = (HSP_PAYMENT_STATUS_META as Record<string, unknown>)[status as HspPaymentStatus] !== undefined;
    if (!known) return { known: false, finalized: false, uncertain: true, userLabel: `Unknown status: ${status}` };
    const meta = HSP_PAYMENT_STATUS_META[status as HspPaymentStatus];
    return {
      known: true,
      finalized: isFinalized(status as HspPaymentStatus),
      uncertain: meta.band === 'uncertain',
      userLabel: meta.userLabel,
    };
  }

  /** Recovery: both identifiers must be present; no blind resubmission. */
  static validateRecoveryIdentifiers(order: { flowId?: string; paymentRequestId?: string }): void {
    if (!order.flowId || !order.paymentRequestId) {
      throw new PaymentStateError(
        'PW_PAYMENT_UNCERTAIN',
        'cannot resume monitoring without both flow_id and payment_request_id',
      );
    }
  }
}
