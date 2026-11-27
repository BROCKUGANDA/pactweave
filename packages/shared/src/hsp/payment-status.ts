/**
 * HSP payment lifecycle statuses, exactly as reported by the HSP Agentic
 * Payment Gateway. These are wire-level values — do not rename or alias them.
 *
 * Critical distinctions enforced across the application:
 *  - `payment-submitted` / `payment-safe` are NOT terminal confirmation.
 *  - `payment-timeout` is recoverable, not failed.
 *  - Only `payment-finalized` permits reputation update and settlement attestation.
 */
export const HSP_PAYMENT_STATUSES = [
  'payment-submitted',
  'payment-verified',
  'payment-processing',
  'payment-included',
  'payment-timeout',
  'payment-safe',
  'payment-finalized',
  'payment-failed',
] as const;

export type HspPaymentStatus = (typeof HSP_PAYMENT_STATUSES)[number];

export interface HspPaymentStatusMeta {
  readonly terminal: boolean;
  readonly finalConfirmation: boolean;
  readonly recoverable: boolean;
  readonly userLabel: string;
  /** UI semantic band. `uncertain` must never render as success. */
  readonly band: 'pending' | 'progressing' | 'uncertain' | 'success' | 'failed';
}

export const HSP_PAYMENT_STATUS_META: Record<HspPaymentStatus, HspPaymentStatusMeta> = {
  'payment-submitted': { terminal: false, finalConfirmation: false, recoverable: true, userLabel: 'Submitted', band: 'progressing' },
  'payment-verified': { terminal: false, finalConfirmation: false, recoverable: true, userLabel: 'Verified', band: 'progressing' },
  'payment-processing': { terminal: false, finalConfirmation: false, recoverable: true, userLabel: 'Processing', band: 'progressing' },
  'payment-included': { terminal: false, finalConfirmation: false, recoverable: true, userLabel: 'Included in block', band: 'progressing' },
  'payment-timeout': { terminal: false, finalConfirmation: false, recoverable: true, userLabel: 'Timed out (recoverable)', band: 'uncertain' },
  'payment-safe': { terminal: false, finalConfirmation: false, recoverable: true, userLabel: 'Safe (not yet final)', band: 'uncertain' },
  'payment-finalized': { terminal: true, finalConfirmation: true, recoverable: false, userLabel: 'Finalized', band: 'success' },
  'payment-failed': { terminal: true, finalConfirmation: false, recoverable: false, userLabel: 'Failed', band: 'failed' },
};

export const isFinalized = (s: HspPaymentStatus): boolean => HSP_PAYMENT_STATUS_META[s].finalConfirmation;
export const isRecoverable = (s: HspPaymentStatus): boolean => HSP_PAYMENT_STATUS_META[s].recoverable;
