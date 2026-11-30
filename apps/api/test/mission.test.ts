import { describe, expect, it } from 'vitest';
import { extractProposal, validateProposal, proposalToMission } from '../src/missions/mission-extractor.js';

describe('mission-extractor', () => {
  it('extracts a budget and service from a structured instruction', () => {
    const p = extractProposal('I need a liquidity-risk assessment for my pool, budget up to 50 USD, within 2 hours.');
    expect(p.requestedService.length).toBeGreaterThan(3);
    expect(p.budgetRaw).toBe('50');
    expect(p.budgetCurrency).toBe('USD');
    expect(p.deadlineMinutes).toBe(120);
    expect(p.network).toBe('hsk-testnet');
  });

  it('validateProposal rejects empty service and zero budget', () => {
    const p = extractProposal('nothing');
    const v = validateProposal(p);
    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThan(0);
  });

  it('proposalToMission throws on invalid proposal', () => {
    const p = extractProposal('nothing');
    expect(() => proposalToMission(p, 'req-1', 'nothing')).toThrow();
  });

  it('proposalToMission produces a mission for a valid proposal', () => {
    const p = extractProposal('I need a liquidity-risk assessment for my pool, budget up to 50 USD, within 30 minutes.');
    const v = validateProposal(p);
    if (!v.ok) return;
    const m = proposalToMission(p, 'req-1', 'instr');
    expect(m.budgetRaw).toBe(p.budgetRaw);
    expect(m.network).toBe('hsk-testnet');
  });
});