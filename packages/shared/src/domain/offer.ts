/**
 * Offer and negotiation domain types — Stage C.
 * Every offer version is retained; approved agreements are never mutated.
 */

export interface Offer {
  readonly id: string;
  readonly agreementDraftId: string;
  readonly version: number;
  readonly providerAgentId: string;
  /** Price in raw token units (string, never float). */
  readonly priceRaw: string;
  readonly denomination: string;
  readonly receivingWallet: string;
  readonly deliverables: readonly string[];
  readonly acceptanceRequirements: readonly string[];
  readonly deadlineMs: number;
  /** Offer expiry timestamp (epoch ms). */
  readonly expiresAtMs: number;
  readonly supportedPaymentMethod: string;
  readonly createdAt: string;
}

export interface OfferComparison {
  readonly offers: readonly Offer[];
  readonly lowestPrice: string;
  readonly fastestDeadline: number;
  readonly warnings: readonly string[];
}
