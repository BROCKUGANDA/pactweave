import { describe, expect, it, vi } from 'vitest';
import { HspPaymentService, TeamConfig } from '../src/hsp/hsp-payment.service.js';
import { HspMcpClient } from '../src/hsp/hsp-mcp-client.js';

function mcpResult(obj: unknown) {
  return { content: [{ type: 'text', text: JSON.stringify(obj) }] };
}

describe('HspPaymentService', () => {
  const team: TeamConfig = { merchantName: 'AI AZIMARA' };

  it('refuses createOrder when merchant name is empty', async () => {
    const client = { callTool: vi.fn(), initialize: vi.fn() } as unknown as HspMcpClient;
    const svc = new HspPaymentService(client, { merchantName: '' });
    await expect(svc.createOrder({ payTo: '0x1', payerConfirmed: '0x2', cartMandate: { currency: 'USD', lines: [], totalRaw: '10' } })).rejects.toThrow(/merchant_name not configured/);
  });

  it('createOrder preserves flow_id and payment_request_id', async () => {
    const client = {
      callTool: vi.fn().mockResolvedValue(mcpResult({ flow_id: 'f1', payment_request_id: 'pr1' })),
    } as unknown as HspMcpClient;
    const svc = new HspPaymentService(client, team);
    const res = await svc.createOrder({ payTo: '0x1', payerConfirmed: '0x2', cartMandate: { currency: 'USD', lines: [{ name: 'x', unitPriceRaw: '5', quantity: 2 }], totalRaw: '10' } });
    expect(res.flow_id).toBe('f1');
    expect(res.payment_request_id).toBe('pr1');
  });

  it('preparePayment returns tokenTotalRaw and EIP-712 verbatim', async () => {
    const eip = { domain: { name: 'x', version: '1', chainId: 133, verifyingContract: '0x0' }, types: {}, primaryType: 'T', message: { a: 1 } };
    const client = {
      callTool: vi.fn().mockResolvedValue(mcpResult({ token_total_raw: '1000000', quote_expires_at: new Date(Date.now() + 60000).toISOString(), eip712: eip })),
    } as unknown as HspMcpClient;
    const svc = new HspPaymentService(client, team);
    const prep = await svc.preparePayment({ flow_id: 'f1' });
    expect(prep.tokenTotalRaw).toBe('1000000');
    expect(prep.eip712).toEqual(eip);
  });

  it('classify marks unknown as uncertain', () => {
    const c = HspPaymentService.classify('weird');
    expect(c.known).toBe(false);
    expect(c.uncertain).toBe(true);
    expect(c.finalized).toBe(false);
  });

  it('validateRecoveryIdentifiers requires both', () => {
    expect(() => HspPaymentService.validateRecoveryIdentifiers({ flowId: 'f1' })).toThrow();
  });
});