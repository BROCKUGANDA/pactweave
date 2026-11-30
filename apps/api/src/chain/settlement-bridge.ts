/**
 * Settlement bridge — wires payment polling outcomes into on-chain anchoring
 * and reputation updates. Runs only when PollOutcome is finalized + attributed.
 * Anchoring/reputation calls are no-ops until contract bindings are configured.
 */
import { PaymentPoller, PollOutcome } from '../payments/payment-poller.js';
import { AnchoringWorker, AnchorRecord } from './anchoring.worker.js';

export interface SettlementBridgeDeps {
  readonly anchoring: AnchoringWorker;
}

export class SettlementBridge {
  constructor(private readonly deps: SettlementBridgeDeps) {}

  /** Returns true when the payment is ready for settlement attestation. */
  handle(outcome: PollOutcome, agreementId: string, evidenceId: string): boolean {
    if (!PaymentPoller.readyForSettlement(outcome)) return false;
    const record: AnchorRecord = { entityType: 'settlement', entityId: agreementId };
    this.deps.anchoring.enqueue(record);
    void evidenceId;
    return true;
  }
}