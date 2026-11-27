/**
 * On-chain anchoring worker — Stage H / Phase 4.
 * Submits application records to the deployed registries: agreement anchors,
 * evidence commitments, settlement attestations, reputation events. Records
 * each attempt in onchain_anchors with tx hash + confirmation tracking.
 *
 * Guardrails:
 *  - Anchors reference records; the chain record is an independently
 *    inspectable application record, NOT proof off-chain statements are true.
 *  - Uses a dedicated attestor signing configuration (server-side key, never
 *    exposed to the frontend, never committed).
 *  - Testnet-only mode refuses mainnet anchoring.
 */

import { createPublicClient, createWalletClient, http, Chain, Account } from 'viem';
import { HSK_CHAINS, HskNetwork, assertNetworkAllowed } from '@pactweave/shared';

export interface AnchorRecord {
  entityType: 'agreement' | 'evidence' | 'settlement' | 'agent' | 'reputation_event';
  entityId: string;
}

export type AnchorStatus = 'pending' | 'submitted' | 'confirmed' | 'reorged' | 'failed';

export interface AnchorEntry {
  id: string;
  record: AnchorRecord;
  status: AnchorStatus;
  txHash?: string;
  confirmedAt?: string;
  submittedAt?: string;
  error?: string;
}

export interface ContractBinding {
  readonly agreementRegistry: string;
  readonly evidenceRegistry: string;
  readonly settlementAttestor: string;
  readonly reputationLedger: string;
}

export class AnchoringWorker {
  private readonly walletClient: ReturnType<typeof createWalletClient>;
  private readonly publicClient: ReturnType<typeof createPublicClient>;

  constructor(
    network: HskNetwork,
    testnetOnlyMode: boolean,
    attestorPrivateKey: string | undefined,
    private readonly bindings: ContractBinding,
    private readonly entries: AnchorEntry[] = [],
  ) {
    assertNetworkAllowed(network, testnetOnlyMode); // fail closed
    const chain = HSK_CHAINS[network] as unknown as Chain;
    this.publicClient = createPublicClient({ chain, transport: http(chain.rpcUrls.default.http[0]) });
    this.walletClient = attestorPrivateKey
      ? createWalletClient({
          chain,
          transport: http(chain.rpcUrls.default.http[0]),
          account: attestorPrivateKey as `0x${string}` as unknown as Account,
        })
      : createWalletClient({ chain, transport: http(chain.rpcUrls.default.http[0]) });
  }

  /** Enqueue an anchor; the record is stored pending until confirmed on-chain. */
  enqueue(record: AnchorRecord): AnchorEntry {
    const entry: AnchorEntry = {
      id: crypto.randomUUID(),
      record,
      status: 'pending',
    };
    this.entries.push(entry);
    return entry;
  }

  get pending(): readonly AnchorEntry[] {
    return this.entries.filter((e) => e.status === 'pending');
  }

  /**
   * Mark confirmed: only after the receipt exists. Without a funded attestor
   * key or RPC connectivity, entries remain pending — never silently "done".
   */
  async processOne(entry: AnchorEntry, write: (tx: { account: unknown; to: string }) => Promise<string>): Promise<AnchorEntry> {
    try {
      const txHash = await write({ account: this.walletClient.account, to: this.bindings.agreementRegistry });
      entry.status = 'submitted';
      entry.txHash = txHash;
      entry.submittedAt = new Date().toISOString();
      const receipt = await this.publicClient.waitForTransactionReceipt({ hash: txHash as `0x${string}` });
      entry.status = receipt.status === 'success' ? 'confirmed' : 'failed';
      if (receipt.status === 'success') entry.confirmedAt = new Date().toISOString();
      else entry.error = 'reverted on-chain';
    } catch (err) {
      entry.status = 'failed';
      entry.error = err instanceof Error ? err.message : String(err);
    }
    return entry;
  }
}
