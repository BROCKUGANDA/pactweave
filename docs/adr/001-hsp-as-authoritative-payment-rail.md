# ADR 001: HSP as the authoritative payment rail

## Status
Accepted

## Context
Pactweave must settle agent commerce on the HSK hackathon track using HSP
Agentic Payment and its existing Gateway. Building a homemade payment processor
is explicitly out of scope and would be judged as both a security and a
compliance failure.

## Decision
The HSP Agentic Payment MCP integration (`hsp-agentic-payment`, Streamable HTTP,
`https://mcp-qa.hashkeymerchant.com/`) is the sole payment rail. The eight tools
(`get_chain_config`, `create_order`, `get_order`, `prepare_payment`,
`finalize_payment`, `estimate_fee`, `submit_payment`, `query_payment`) are
wrapped in a typed client. Invariants:

1. Pactweave never constructs JWTs, modifies EIP-712 payloads, or computes
   `token_total_raw`.
2. `get_chain_config` is authoritative for network/chain/token/protocol.
3. Payment execution refuses to start if `finalize_payment` is unavailable.
4. `payment-submitted`/`payment-safe` never render as success; only
   `payment-finalized` is final.
5. Uncertain outcomes resume monitoring with retained `flow_id` and
   `payment_request_id`; no replacement orders are created while a payment is
   recoverable.

## Consequences
Pactweave's own contracts record *attestations* about payments, never custody.
Every displayed payment fact must trace to a real HSP response or be labeled
local application data.
