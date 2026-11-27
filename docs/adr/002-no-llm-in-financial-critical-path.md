# ADR 002: No LLM in the financial critical path

## Status
Accepted

## Context
The AI layer interprets language, negotiates, and evaluates deliverables.
Payment states, authorization, policy enforcement, arithmetic, and signature
validation must be trustworthy under adversarial inputs (e.g., prompt injection
carried inside agent-generated content).

## Decision
Deterministic application code owns: payment state transitions, authorization
gating, contract access, policy enforcement, idempotency, financial arithmetic
(string/raw-unit only), chain verification, signature validation. LLM adapters
may propose, parse, and summarize, but every LLM-proposed tool argument passes
schema validation and Risk Guardian review before execution. A model can never
issue or approve a payment by itself.

## Consequences
Negotiation output is structured data with schema validation. Verification
findings produced by models are labeled `machine` and never satisfy
`independent` attestation requirements.
