import { describe, expect, it } from 'vitest';
import { WalletAuthorizationService } from '../src/wallet/wallet-authorization.service.js';

describe('WalletAuthorizationService', () => {
  it('refuses without explicit approval', async () => {
    const svc = new WalletAuthorizationService(false);
    const r = await svc.sign({ eip712: { domain: { name: 'x', version: '1', chainId: 1, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: {} }, payerConfirmed: '0xa', recipientConfirmed: '0xb', userApproval: false });
    expect(r.error).toMatch(/PW_PERMISSION_DENIED/);
  });

  it('refuses when payer equals recipient', async () => {
    const svc = new WalletAuthorizationService(false);
    const r = await svc.sign({ eip712: { domain: { name: 'x', version: '1', chainId: 1, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: {} }, payerConfirmed: '0xa', recipientConfirmed: '0xa', userApproval: true });
    expect(r.error).toMatch(/PW_RISK_FAIL_CLOSED/);
  });

  it('refuses expired quote', async () => {
    const svc = new WalletAuthorizationService(false);
    const r = await svc.sign({ eip712: { domain: { name: 'x', version: '1', chainId: 1, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: {} }, payerConfirmed: '0xa', recipientConfirmed: '0xb', userApproval: true, quoteExpiresAtMs: Date.now() - 1000 });
    expect(r.error).toMatch(/PW_HSP_QUOTE_EXPIRED/);
  });

  it('rejects malformed signature shape', async () => {
    const svc = new WalletAuthorizationService(false);
    const r = await svc.sign({ eip712: { domain: { name: 'x', version: '1', chainId: 1, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: {} }, payerConfirmed: '0xa', recipientConfirmed: '0xb', userApproval: true, signature: '0xdead' });
    expect(r.error).toMatch(/PW_SIGNATURE_INVALID/);
  });

  it('accepts a well-formed signature', async () => {
    const svc = new WalletAuthorizationService(false);
    const sig = '0x' + 'a'.repeat(130);
    const r = await svc.sign({ eip712: { domain: { name: 'x', version: '1', chainId: 1, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: {} }, payerConfirmed: '0xa', recipientConfirmed: '0xb', userApproval: true, signature: sig });
    expect(r.signature).toBe(sig);
  });

  it('refuses OKX path until session established', async () => {
    const svc = new WalletAuthorizationService(true);
    const r = await svc.sign({ eip712: { domain: { name: 'x', version: '1', chainId: 1, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: {} }, payerConfirmed: '0xa', recipientConfirmed: '0xb', userApproval: true });
    expect(r.error).toMatch(/PW_WALLET_DISCONNECTED/);
  });
});