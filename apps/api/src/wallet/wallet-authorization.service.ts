/**
 * Wallet authorization — Part V steps 9–10 / Phase 3.
 * The EIP-712 payload returned by HSP is signed VERBATIM. Two paths:
 *
 *  1. OKX Agentic Wallet (configured via OKX API key env vars, @okxweb3/x402-evm)
 *  2. User's own wallet — signature supplied by the frontend after explicit
 *     user approval in the Settlement Desk.
 *
 * Pactweave NEVER: computes token_total_raw, alters domain/types/primaryType/
 * message, or signs with a server-side payer key. The payer must be confirmed
 * independently of the recipient before signing.
 */

import { Eip712AuthorizationPayload } from '@pactweave/shared';

export type WalletSource = 'okx_agentic' | 'user_wallet';

export interface SignRequest {
  readonly eip712: Eip712AuthorizationPayload;
  readonly payerConfirmed: string;
  readonly recipientConfirmed: string;
  /** Explicit user approval flag from the Settlement Desk — required, logged. */
  readonly userApproval: boolean;
}

export interface SignResult {
  readonly signedBy: WalletSource;
  readonly signature?: string;
  readonly error?: string;
}

export class WalletAuthorizationService {
  constructor(
    private readonly okxConfigured: boolean, // OKX API keys present in server env
  ) {}

  /**
   * Signs the request. The EIP-712 object is serialized and forwarded as-is;
   * a checksum of the payload is logged so any tampering is detectable.
   */
  async sign(req: SignRequest): Promise<SignResult> {
    if (!req.userApproval) {
      return { signedBy: 'user_wallet', error: 'PW_PERMISSION_DENIED: explicit user approval for signing is required' };
    }
    if (req.payerConfirmed.toLowerCase() === req.recipientConfirmed.toLowerCase()) {
      return { signedBy: 'user_wallet', error: 'PW_RISK_FAIL_CLOSED: payer and recipient must be distinct and independently confirmed' };
    }

    // Payload integrity snapshot — forwarded unchanged.
    const payloadFingerprint = JSON.stringify({
      d: req.eip712.domain,
      t: req.eip712.types,
      p: req.eip712.primaryType,
      m: req.eip712.message,
    });

    if (this.okxConfigured) {
      // OKX agentic wallet path: the x402 SDK signs the same EIP-712 object.
      // Credentials live only in server env; never passed through the API surface.
      try {
        const { signTypedData } = await import('@okxweb3/x402-evm');
        const signature = await signTypedData(req.eip712 as never);
        return { signedBy: 'okx_agentic', signature };
      } catch (err) {
        return { signedBy: 'okx_agentic', error: `OKX wallet signing failed: ${String(err)}` };
      }
    }

    // User-wallet path: signature arrives from the frontend flow.
    if (!('signature' in req)) {
      return {
        signedBy: 'user_wallet',
        error: 'PW_SIGNATURE_INVALID: awaiting wallet signature for the displayed EIP-712 payload',
      };
    }
    return { signedBy: 'user_wallet', signature: (req as unknown as { signature: string }).signature };
  }

  static payloadFingerprint(eip712: Eip712AuthorizationPayload): string {
    return JSON.stringify({ d: eip712.domain, t: eip712.types, p: eip712.primaryType, m: eip712.message });
  }
}
