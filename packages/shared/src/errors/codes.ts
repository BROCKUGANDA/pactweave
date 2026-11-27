/**
 * Pactweave application error codes with recovery guidance.
 * Every user-visible failure maps to one of these; no bare stack traces in UI.
 */

export interface ErrorCodeMeta {
  readonly userMessage: string;
  readonly recovery: string;
  readonly band: 'retryable' | 'recoverable' | 'fatal' | 'policy';
}

export const ERROR_CODES = {
  PW_HSP_UNAVAILABLE: {
    userMessage: 'HSP payment gateway is unavailable.',
    recovery: 'Payment execution is paused. Existing payment recovery data is preserved; retry when the gateway is healthy.',
    band: 'policy',
  },
  PW_HSP_QUOTE_EXPIRED: {
    userMessage: 'The payment quote expired before signing.',
    recovery: 'A new quote must be prepared and freshly signed. Never sign an expired quote.',
    band: 'recoverable',
  },
  PW_SIGNATURE_INVALID: {
    userMessage: 'The wallet signature could not be validated.',
    recovery: 'Re-sign the exact EIP-712 payload returned by HSP, without modification.',
    band: 'recoverable',
  },
  PW_WALLET_DISCONNECTED: {
    userMessage: 'Wallet is not connected.',
    recovery: 'Connect your wallet, then resume the authorization.',
    band: 'recoverable',
  },
  PW_WRONG_NETWORK: {
    userMessage: 'Your wallet is connected to the wrong network.',
    recovery: 'Switch your wallet to the network named in the payment mandate.',
    band: 'recoverable',
  },
  PW_NETWORK_POLICY: {
    userMessage: 'Mainnet operation is blocked in the current execution mode.',
    recovery: 'This application is configured testnet-only. Mainnet requires an explicit configuration change.',
    band: 'policy',
  },
  PW_PAYMENT_UNCERTAIN: {
    userMessage: 'Payment outcome is uncertain — the submission may or may not have landed.',
    recovery: 'Do not resubmit. Resume monitoring with the retained flow_id and payment_request_id.',
    band: 'recoverable',
  },
  PW_RPC_UNAVAILABLE: {
    userMessage: 'HSK Chain RPC is unreachable.',
    recovery: 'Anchoring and indexing are paused. Nothing is assumed about pending transactions.',
    band: 'retryable',
  },
  PW_RATE_LIMITED: {
    userMessage: 'Too many requests.',
    recovery: 'Retry after the indicated backoff window.',
    band: 'retryable',
  },
  PW_DUPLICATE_SUBMISSION: {
    userMessage: 'This payment was already submitted.',
    recovery: 'Query the existing payment with its identifiers instead of submitting again.',
    band: 'policy',
  },
  PW_PERMISSION_DENIED: {
    userMessage: 'The current identity lacks permission for this action.',
    recovery: 'Check the agent’s scoped permissions or authenticate with a privileged account.',
    band: 'policy',
  },
  PW_RISK_FAIL_CLOSED: {
    userMessage: 'The Risk Guardian blocked this authorization.',
    recovery: 'Review the policy decision record; resolve the flagged risk factor.',
    band: 'policy',
  },
  PW_STALE_DATA: {
    userMessage: 'Displayed data is stale.',
    recovery: 'Refresh to reconcile with chain and gateway state.',
    band: 'retryable',
  },
} as const satisfies Record<string, ErrorCodeMeta>;

export type PactweaveErrorCode = keyof typeof ERROR_CODES;
