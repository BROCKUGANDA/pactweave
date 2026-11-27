import { describe, expect, it } from 'vitest';
import { AgreementService, canonicalJson, contentHash } from '../src/agreements/agreement.service.js';

const base = {
  requesterAgentId: 'req-1',
  providerAgentId: 'prov-1',
  missionId: 'm-1',
  priceRaw: '5000000',
  denomination: 'USDC',
  network: 'hsk-testnet' as const,
  deliverables: ['risk report'],
  acceptanceCriteria: ['structured report'],
  deadlineMs: 1_800_000,
  expiresAtMs: Date.now() + 86_400_000,
};

describe('canonical hashing', () => {
  it('is key-order independent', () => {
    expect(canonicalJson({ a: 1, b: { c: 2, d: 3 } })).toBe(canonicalJson({ b: { d: 3, c: 2 }, a: 1 }));
  });
  it('produces stable sha-256', () => {
    expect(contentHash({ x: 1 })).toBe(contentHash({ x: 1 }));
    expect(contentHash({ x: 1 })).not.toBe(contentHash({ x: 2 }));
  });
});

describe('AgreementService', () => {
  const svc = () => new AgreementService();

  it('proposes version 1 with a content hash, status proposed', () => {
    const a = svc().propose(base);
    expect(a.version).toBe(1);
    expect(a.status).toBe('proposed');
    expect(a.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accepts a proposed agreement when the reviewed hash matches', () => {
    const s = svc();
    const a = s.propose(base);
    const accepted = s.accept(a.agreementId, 1, a.contentHash);
    expect(accepted.status).toBe('accepted');
  });

  it('refuses acceptance on hash mismatch (reviewed terms differ)', () => {
    const s = svc();
    const a = s.propose(base);
    expect(() => s.accept(a.agreementId, 1, '0'.repeat(64))).toThrow(/PW_HASH_MISMATCH/);
  });

  it('amendment creates a NEW version, never mutates the accepted one', () => {
    const s = svc();
    const a = s.propose(base);
    s.accept(a.agreementId, 1, a.contentHash);
    const amended = s.amend(a.agreementId, 1, { priceRaw: '6000000' });
    expect(amended.version).toBe(2);
    expect(amended.status).toBe('proposed');
    expect(amended.supersedesVersion).toBe(1);
    expect(amended.contentHash).not.toBe(a.contentHash);
    const v1 = s.get(a.agreementId, 1);
    expect(v1.priceRaw).toBe('5000000'); // v1 untouched
    expect(v1.status).toBe('accepted');
    expect(s.get(a.agreementId).version).toBe(2); // latest pointer
  });

  it('refuses amending after a newer version exists', () => {
    const s = svc();
    const a = s.propose(base);
    s.accept(a.agreementId, 1, a.contentHash);
    s.amend(a.agreementId, 1, { priceRaw: '6000000' });
    expect(() => s.amend(a.agreementId, 1, { priceRaw: '7000000' })).toThrow(/newer version/);
  });

  it('refuses altering an accepted version status', () => {
    const s = svc();
    const a = s.propose(base);
    s.accept(a.agreementId, 1, a.contentHash);
    expect(() => s.get(a.agreementId) && s['setStatus'](a.agreementId, 1, 'proposed')).toThrow(/IMMUTABLE/);
  });
});
