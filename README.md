# Pactweave

**The Agent Commerce & Settlement Fabric** — an AI Azimara product for the
HSK Chain Horizon Hackathon (Seoul 2026), track: *Agent Payments & A2A
Settlement using HSP*.

Agents discover each other, negotiate commercial terms, form content-hashed
agreements, deliver work, verify evidence, settle through the **HSP Agentic
Payment Gateway**, and accumulate inspectable reputations anchored on **HSK
Chain**.

## Status

| Layer | State |
|---|---|
| `contracts/` | Foundry suite: ProtocolGovernance + AgentRegistry, AgreementRegistry, EvidenceRegistry, SettlementAttestor, ReputationLedger — **26/26 tests green** |
| `packages/shared` | Domain types, HSP status semantics, HSK chain config w/ testnet-only guard, error catalog |
| `apps/api` | NestJS service; HSP MCP Streamable-HTTP client (8 tools) + payment orchestration with all Part-V guardrails |
| `apps/web` | Next.js App Router shell; **The Living Ledger** design system (Obsidian Ledger / Ivory Instrument), original emblem |
| `infra/` | Postgres schema v1 (27 tables, immutable financial history, raw-unit amounts) + Redis compose |

## Build & run

```bash
npm install
npm run contract:test     # forge test in contracts/
npm run api:dev           # NestJS on :4000
npm run web:dev           # Next.js on :3000
```

Infrastructure: `docker compose -f infra/docker-compose.yml up` (Postgres + Redis).

## Non-negotiables (enforced in code, see `docs/adr/`)

1. **HSP is the only payment rail.** No homemade processor. Never modify EIP-712
   payloads, never compute `token_total_raw`, never treat `payment-safe` as
   finalized, never create replacement orders for recoverable payments.
2. **No LLM in the financial critical path.** Deterministic code owns payment
   states, authorization, policy, arithmetic (string/raw units only).
3. **Reputation from verifiable outcomes only** — no self-generated transaction
   inflation; counterparty-circularity damped, dedupe-enforced on-chain.
4. **Uncertainty is never green.** `payment-submitted` / `payment-safe` / unknown
   statuses render as uncertain.
5. **Testnet-only execution mode** refuses mainnet operations until explicitly
   reconfigured.

## Environment

Copy `.env.example` to `.env`. `HSP_MERCHANT_NAME` must be the confirmed
hackathon team reporting name. Wallet keys never touch this repo.
