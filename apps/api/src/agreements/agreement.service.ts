/**
 * Agreement management — Stage D.
 * Canonical, content-hashed, versioned. Accepted versions are immutable;
 * amendments create new versions that supersede. The interface distinguishes
 * proposed vs accepted; content hash is SHA-256 over canonical JSON.
 */

import { AgreementVersion } from '@pactweave/shared';

/** Canonical JSON: recursively sorted object keys, stable serialization. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(obj[k])).join(',') + '}';
}

export function contentHash(content: unknown): string {
  // Node-compatible SHA-256 via Web Crypto? Use node:crypto synchronously.
  const { createHash } = require('node:crypto') as typeof import('node:crypto');
  return createHash('sha256').update(canonicalJson(content)).digest('hex');
}

export type AgreementStatus = AgreementVersion['status'];

export class AgreementService {
  /** agreementId -> versions (ordered). In production this is the Postgres repo. */
  private store = new Map<string, AgreementVersion[]>();

  propose(input: Omit<AgreementVersion, 'id' | 'agreementId' | 'version' | 'contentHash' | 'status' | 'createdAt'> & { agreementId?: string; content?: unknown }): AgreementVersion {
    const agreementId = input.agreementId ?? crypto.randomUUID();
    const content = {
      parties: { requester: input.requesterAgentId, provider: input.providerAgentId },
      missionId: input.missionId,
      priceRaw: input.priceRaw,
      denomination: input.denomination,
      network: input.network,
      deliverables: input.deliverables,
      acceptanceCriteria: input.acceptanceCriteria,
      deadlineMs: input.deadlineMs,
      expiresAtMs: input.expiresAtMs,
      ...(input.content ?? {}),
    };
    const version: AgreementVersion = {
      id: crypto.randomUUID(),
      agreementId,
      version: 1,
      contentHash: contentHash(content),
      requesterAgentId: input.requesterAgentId,
      providerAgentId: input.providerAgentId,
      missionId: input.missionId,
      priceRaw: input.priceRaw,
      denomination: input.denomination,
      network: input.network,
      deliverables: input.deliverables,
      acceptanceCriteria: input.acceptanceCriteria,
      deadlineMs: input.deadlineMs,
      expiresAtMs: input.expiresAtMs,
      status: 'proposed',
      createdAt: new Date().toISOString(),
    };
    this.store.set(agreementId, [version]);
    return version;
  }

  /**
   * Accept: proposed -> accepted. Hash is verified against what both parties
   * reviewed — a hash mismatch means the reviewed terms differ from stored terms.
   */
  accept(agreementId: string, version: number, reviewedContentHash: string): AgreementVersion {
    const v = this.get(agreementId, version);
    if (v.status !== 'proposed') throw new Error(`PW_AGREEMENT_STATE: cannot accept a ${v.status} agreement`);
    if (reviewedContentHash !== v.contentHash) throw new Error('PW_HASH_MISMATCH: reviewed content differs from stored agreement');
    return this.setStatus(agreementId, version, 'accepted');
  }

  /**
   * Amendment: NEVER mutates the accepted version. Creates a new version that
   * supersedes it, requiring fresh acceptance.
   */
  amend(agreementId: string, fromVersion: number, changes: Partial<Pick<AgreementVersion, 'priceRaw' | 'deliverables' | 'acceptanceCriteria' | 'deadlineMs' | 'expiresAtMs'>>): AgreementVersion {
    const base = this.get(agreementId, fromVersion);
    if (base.status === 'cancelled' || base.status === 'disputed') {
      throw new Error(`PW_AGREEMENT_STATE: cannot amend a ${base.status} agreement`);
    }
    const versions = this.store.get(agreementId)!;
    if (versions.some((v) => v.version > fromVersion)) {
      throw new Error('PW_AGREEMENT_STATE: a newer version already exists — amend the latest version');
    }
    const merged = { ...base, ...changes };
    const content = {
      parties: { requester: merged.requesterAgentId, provider: merged.providerAgentId },
      missionId: merged.missionId,
      priceRaw: merged.priceRaw,
      denomination: merged.denomination,
      network: merged.network,
      deliverables: merged.deliverables,
      acceptanceCriteria: merged.acceptanceCriteria,
      deadlineMs: merged.deadlineMs,
      expiresAtMs: merged.expiresAtMs,
    };
    const next: AgreementVersion = {
      ...base,
      id: crypto.randomUUID(),
      version: fromVersion + 1,
      contentHash: contentHash(content),
      status: 'proposed',
      supersedesVersion: fromVersion,
      createdAt: new Date().toISOString(),
    };
    versions.push(next);
    return next;
  }

  private setStatus(agreementId: string, version: number, status: AgreementStatus): AgreementVersion {
    const versions = this.store.get(agreementId)!;
    const idx = versions.findIndex((v) => v.version === version);
    if (versions[idx]!.status === 'accepted' && status !== 'accepted') {
      // immutability enforced in Postgres by trigger; mirrored here
      throw new Error('PW_AGREEMENT_IMMUTABLE: accepted version cannot be altered');
    }
    const updated = { ...versions[idx]!, status };
    versions[idx] = updated;
    return updated;
  }

  get(agreementId: string, version?: number): AgreementVersion {
    const versions = this.store.get(agreementId);
    if (!versions || versions.length === 0) throw new Error('PW_NOT_FOUND: agreement does not exist');
    if (version === undefined) return versions[versions.length - 1]!;
    const v = versions.find((x) => x.version === version);
    if (!v) throw new Error('PW_NOT_FOUND: agreement version does not exist');
    return v;
  }

  history(agreementId: string): readonly AgreementVersion[] {
    return this.store.get(agreementId) ?? [];
  }
}
