/**
 * HSK Chain event indexer — Part VI requirements:
 *  - RPC log retrieval with block-range checkpoints
 *  - confirmation tracking + reorg recovery
 *  - transaction receipts, retry policies
 *  - canonical state reconciled against actual chain data
 */

import { PublicClient, Log } from 'viem';

export interface IndexedEvent {
  readonly contract: string;
  readonly event: string;
  readonly blockNumber: bigint;
  readonly txHash: string;
  readonly args: Record<string, unknown>;
  readonly confirmations: number;
}

export interface CheckpointStore {
  get(contract: string): Promise<bigint | undefined>;
  set(contract: string, block: bigint): Promise<void>;
}

export class InMemoryCheckpoints implements CheckpointStore {
  private map = new Map<string, bigint>();
  async get(c: string) { return this.map.get(c); }
  async set(c: string, b: bigint) { this.map.set(c, b); }
}

export interface IndexerConfig {
  readonly contractName: string;
  readonly contractAddress: string;
  /** Blocks before a transaction counts as confirmed on HSK Chain testnet. */
  readonly confirmationsRequired: number;
  readonly maxBlockRange: number; // stay within RPC limits
  readonly maxRetries: number;
}

export class ChainIndexer {
  /** In-memory record of the last block hash we advanced the checkpoint to. */
  private lastCheckpointHash: string | undefined;

  constructor(
    private readonly client: PublicClient,
    private readonly config: IndexerConfig,
    private readonly checkpoints: CheckpointStore,
  ) {}

  /**
   * Polls logs from the checkpoint to the safe head. Handles reorgs by
   * rewinding the checkpoint when the previously indexed block hash changed.
   * Only logs with enough confirmations are emitted.
   */
  async poll(_abi: readonly unknown[]): Promise<IndexedEvent[]> {
    const head: bigint = (await this.retry(() => this.client.getBlockNumber())) ?? 0n;
    let last = (await this.checkpoints.get(this.config.contractName)) ?? head;

    // Reorg detection: if the block we previously advanced to changed, rewind.
    if (this.lastCheckpointHash !== undefined && last > 0n) {
      try {
        const storedBlock = await this.retry(() => this.client.getBlock({ blockNumber: last }));
        if (storedBlock?.hash !== undefined && storedBlock.hash !== this.lastCheckpointHash) {
          const rewindTo = last - BigInt(this.config.maxBlockRange);
          last = rewindTo > 0n ? rewindTo : 0n;
          await this.checkpoints.set(this.config.contractName, last);
          this.lastCheckpointHash = undefined;
        }
      } catch {
        // RPC failure: keep checkpoint; next poll retries.
      }
    }

    let from = last + 1n;
    if (from > head) return []; // nothing new

    const to = from + BigInt(this.config.maxBlockRange) - 1n < head ? from + BigInt(this.config.maxBlockRange) - 1n : head;
    const logs = await this.retry(() =>
      this.client.getLogs({ address: this.config.contractAddress as `0x${string}`, fromBlock: from, toBlock: to }),
    );

    const events: IndexedEvent[] = [];
    for (const log of logs as unknown as Log[]) {
      const blockNumber = log.blockNumber ?? 0n;
      const confirmations = Number(head - blockNumber);
      if (confirmations < this.config.confirmationsRequired) continue;
      events.push({
        contract: this.config.contractName,
        event: String((log as unknown as { eventName?: string }).eventName ?? 'unknown'),
        blockNumber,
        txHash: String(log.transactionHash),
        args: (log as unknown as { args?: Record<string, unknown> }).args ?? {},
        confirmations: confirmations >= 0 ? confirmations : 0,
      });
    }

    // Record the hash of the block we advanced to, for future reorg detection.
    try {
      const toBlock = await this.retry(() => this.client.getBlock({ blockNumber: to }));
      if (toBlock?.hash) this.lastCheckpointHash = toBlock.hash as string;
    } catch {
      // best effort
    }
    await this.checkpoints.set(this.config.contractName, to);
    return events;
  }

  private async retry<T>(fn: () => Promise<T>): Promise<T> {
    let lastErr: unknown;
    for (let i = 0; i < this.config.maxRetries; i++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 250 * (i + 1)));
      }
    }
    throw new Error(`PW_RPC_UNAVAILABLE: indexer call failed after ${this.config.maxRetries} retries: ${String(lastErr)}`);
  }
}