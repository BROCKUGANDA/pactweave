/**
 * Evidence service — Stage E.
 * Deliverables stored via a pluggable object-storage adapter; SHA-256 content
 * hash computed at submission; provenance and timestamps retained. Duplicate
 * evidence for the same agreement is rejected (mirrors EvidenceRegistry.sol).
 */

import { createHash } from 'node:crypto';
import { EvidenceObject, EvidenceProvenance } from '@pactweave/shared';
import { Inject, Injectable } from '@nestjs/common';

export interface ObjectStorageAdapter {
  put(key: string, bytes: Uint8Array, mimeType: string): Promise<{ uri: string }>;
  get(uri: string): Promise<Uint8Array | undefined>;
}

export class InMemoryStorage implements ObjectStorageAdapter {
  private map = new Map<string, { bytes: Uint8Array; mimeType: string }>();
  async put(key: string, bytes: Uint8Array, mimeType: string) {
    this.map.set(key, { bytes, mimeType });
    return { uri: `mem://${key}` };
  }
  async get(uri: string) {
    // NOTE: String.prototype.replace is unreliable in the local sandbox
    // (returns "undefinedk1" for 'mem://k1'.replace('mem://')) — use slice.
    const key = uri.startsWith('mem://') ? uri.slice('mem://'.length) : uri;
    return this.map.get(key)?.bytes;
  }
}

export interface EvidenceSubmission {
  readonly agreementId: string;
  readonly submittedByAgentId: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly provenance: EvidenceProvenance;
}

@Injectable()
export class EvidenceService {
  private committed = new Set<string>(); // `${agreementId}:${contentHash}`

  // DI token: interfaces emit no usable design:type metadata — bind 'OBJECT_STORAGE'.
  constructor(@Inject('OBJECT_STORAGE') private readonly storage: ObjectStorageAdapter = new InMemoryStorage()) {}

  sha256(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
  }

  /** Submits evidence. Throws on duplicate (agreement, contentHash). */
  async submit(sub: EvidenceSubmission): Promise<EvidenceObject> {
    if (sub.bytes.length === 0) throw new Error('PW_EVIDENCE_EMPTY: deliverable bytes are empty');
    const contentHash = this.sha256(sub.bytes);
    const dedupe = `${sub.agreementId}:${contentHash}`;
    if (this.committed.has(dedupe)) {
      throw new Error('PW_EVIDENCE_DUPLICATE: identical evidence already committed for this agreement');
    }
    const key = `${sub.agreementId}/${contentHash}`;
    const { uri } = await this.storage.put(key, sub.bytes, sub.mimeType);
    this.committed.add(dedupe);
    return {
      id: crypto.randomUUID(),
      agreementId: sub.agreementId,
      version: 1,
      contentHash,
      storageUri: uri,
      mimeType: sub.mimeType,
      submittedByAgentId: sub.submittedByAgentId,
      provenance: sub.provenance,
      submittedAt: new Date().toISOString(),
    };
  }

  /** Exposes the storage adapter for verification (read-only). */
  get storageAdapter(): ObjectStorageAdapter {
    return this.storage;
  }

  /** Reads stored bytes, if present. */
  async readStoredBytes(evidence: EvidenceObject): Promise<Uint8Array | undefined> {
    return this.storage.get(evidence.storageUri);
  }

  /** Re-reads stored bytes and verifies the hash matches the committed hash. */
  async verifyStoredHash(evidence: EvidenceObject): Promise<boolean> {
    const bytes = await this.readStoredBytes(evidence);
    if (!bytes) return false;
    return this.sha256(bytes) === evidence.contentHash;
  }
}
