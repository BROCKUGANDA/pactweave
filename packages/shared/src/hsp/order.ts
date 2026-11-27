/**
 * HSP payment order / flow domain types — Stage G.
 * These mirror the HSP Agentic Payment MCP integration. Configuration values
 * (network, token, decimals, protocol) are always sourced live from
 * `get_chain_config`; local constants are display/reference only.
 */

export type HspPaymentProtocol = 'eip-3009' | 'permit2';

export interface HspChainConfigResult {
  readonly network: string;
  readonly chainId: number;
  readonly contractAddress: string;
  readonly tokenSymbol: string;
  readonly tokenDecimals: number;
  readonly paymentProtocol: HspPaymentProtocol;
}

export interface CartMandateLine {
  readonly name: string;
  readonly description?: string;
  /** Raw units, string. */
  readonly unitPriceRaw: string;
  readonly quantity: number;
}

export interface CartMandate {
  /** USD currency per x402 v2 payment method structure. */
  readonly currency: 'USD';
  readonly lines: readonly CartMandateLine[];
  readonly totalRaw: string;
}

export interface HspOrder {
  readonly flowId: string;
  readonly paymentRequestId: string;
  readonly merchantName: string;
  readonly payTo: string;
  readonly cartMandate: CartMandate;
  readonly createdAt: string;
}

export interface Eip712Domain {
  readonly name: string;
  readonly version: string;
  readonly chainId: number;
  readonly verifyingContract: string;
}

/** Preserved verbatim from prepare_payment — never modified by Pactweave. */
export interface Eip712AuthorizationPayload {
  readonly domain: Eip712Domain;
  readonly types: Record<string, readonly { readonly name: string; readonly type: string }[]>;
  readonly primaryType: string;
  readonly message: Record<string, unknown>;
}

export interface PreparedPayment {
  readonly payer: string;
  readonly recipient: string;
  readonly network: string;
  readonly tokenSymbol: string;
  /** From HSP, verbatim. Never computed locally. */
  readonly tokenTotalRaw: string;
  readonly quoteExpiresAtMs: number;
  readonly feeTreatment: string;
  readonly eip712: Eip712AuthorizationPayload;
}

export interface PaymentStatusEventRecord {
  readonly status: string;
  readonly txHash?: string;
  readonly attributionVerified?: boolean;
  readonly observedAt: string;
  readonly raw: unknown;
}
