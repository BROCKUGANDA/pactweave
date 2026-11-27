import { describe, expect, it } from 'vitest';
import { RiskGuardian, RiskContext } from '../src/risk/risk-guardian.js';
import { PaymentPoller, PollState } from '../src/payments/payment-poller.js';
import { HspPaymentService } from '../src/hsp/hsp-payment.service.js';
import { HspMcpClient } from '../src/hsp/hsp-mcp-client.js';

describe('RiskGuardian (fail closed)', () => {
  const g = new RiskGuardian();

  it('blocks mainnet in testnet-only mode', () => {
    const ctx: RiskContext = { testnetOnlyMode: true, network: 'hsk-mainnet' };
    expect(g.assess(ctx).decision).toBe('block');
  });

  it('compares amounts as BigInt, not floats', () => {
    const base: RiskContext = { testnetOnlyMode: true, network: 'hsk-testnet', amountRaw: '500000', budgetCeilingRaw: '500000', quoteExpiresAtMs: Date.now() + 60_000 };
    expect(g.assess({ ...base }).decision).toBe('allow');
    expect(g.assess({ ...base, amountRaw: '500001' }).decision).toBe('block');
  });

  it('treats missing quote expiry as a block', () => {
    const r = g.assess({ testnetOnlyMode: false, network: 'hsk-testnet', quoteExpiresAtMs: undefined, amountRaw: '1', budgetCeilingRaw: '1' });
    expect(r.decision).toBe('block');
    expect(r.code).toBe('PW_HSP_QUOTE_EXPIRED');
  });

  it('blocks expired quotes', () => {
    const r = g.assess({ testnetOnlyMode: false, network: 'hsk-testnet', quoteExpiresAtMs: Date.now() - 1000, amountRaw: '1', budgetCeilingRaw: '1' });
    expect(r.decision).toBe('block');
    expect(r.code).toBe('PW_HSP_QUOTE_EXPIRED');
  });

  it('blocks replacement orders when a payment is recoverable', () => {
    const r = g.assess({ testnetOnlyMode: false, network: 'hsk-testnet', existingRecoverablePayment: true, amountRaw: '1', budgetCeilingRaw: '1', quoteExpiresAtMs: Date.now() + 60_000 });
    expect(r.decision).toBe('block');
    expect(r.code).toBe('PW_DUPLICATE_SUBMISSION');
  });

  it('checks recipient allowlists case-insensitively', () => {
    const ctx: RiskContext = {
      testnetOnlyMode: false, network: 'hsk-testnet', amountRaw: '1', budgetCeilingRaw: '1',
      quoteExpiresAtMs: Date.now() + 60_000,
      recipient: '0xAbC0000000000000000000000000000000000001',
      recipientAllowlist: ['0xabc0000000000000000000000000000000000001'],
    };
    expect(g.assess(ctx).decision).toBe('allow');
    expect(g.assess({ ...ctx, recipient: '0xdead0000000000000000000000000000000001' }).decision).toBe('block');
  });
});

describe('HSP status classification', () => {
  it('never reports submitted/safe as final', () => {
    for (const s of ['payment-submitted', 'payment-safe', 'payment-processing', 'payment-included', 'payment-verified']) {
      const c = HspPaymentService.classify(s);
      expect(c.finalized).toBe(false);
    }
    expect(HspPaymentService.classify('payment-finalized').finalized).toBe(true);
    expect(HspPaymentService.classify('payment-finalized').uncertain).toBe(false);
  });

  it('treats unknown statuses as uncertain, never success', () => {
    const c = HspPaymentService.classify('weird-new-status');
    expect(c.known).toBe(false);
    expect(c.uncertain).toBe(true);
    expect(c.finalized).toBe(false);
  });

  it('timeout is recoverable and uncertain', () => {
    const c = HspPaymentService.classify('payment-timeout');
    expect(c.uncertain).toBe(true);
    expect(c.finalized).toBe(false);
  });
});

describe('PaymentPoller', () => {
  const makeHsp = (queryResult: Record<string, unknown>, throws = false) =>
    ({
      queryPayment: async () => {
        if (throws) throw new Error('network down');
        return queryResult;
      },
    }) as unknown as HspPaymentService;

  const state: PollState = { orderId: 'o1', flowId: 'f1', paymentRequestId: 'pr1', finalized: false, attempts: 0 };

  it('maps network failure to uncertain, not failed', async () => {
    const poller = new PaymentPoller(makeHsp({}, true));
    const out = await poller.poll({ ...state });
    expect(out.finalized).toBe(false);
    expect(out.uncertain).toBe(true);
  });

  it('requires both recovery identifiers', async () => {
    const poller = new PaymentPoller(makeHsp({ status: 'payment-finalized' }));
    await expect(poller.poll({ ...state, flowId: undefined as unknown as string })).rejects.toThrow();
  });

  it('flags settlement-ready only for finalized + attributed', async () => {
    const poller = new PaymentPoller(makeHsp({ status: 'payment-finalized', attributionVerified: true, tx_hash: '0xabc', raw: { ok: 1 } }));
    const out = await poller.poll({ ...state });
    expect(PaymentPoller.readyForSettlement(out)).toBe(true);

    const safe = await poller.poll({ ...state, flowId: 'f1', paymentRequestId: 'pr1' });
    // (this poll uses same stub returning finalized; sanity only)
    expect(safe.raw).toBeDefined();
  });
});

describe('HspMcpClient guards', () => {
  it('refuses workflow when finalize_payment missing', async () => {
    const fakeFetch = (async (_url: string, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body)) as { id: number };
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { tools: [{ name: 'create_order' }] } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const client = new HspMcpClient({ endpointUrl: 'https://hsp.test/', fetchImpl: fakeFetch });
    await expect(client.assertRequiredTools()).rejects.toThrow(/finalize_payment/);
  });
});
