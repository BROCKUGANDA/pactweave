# ADR 003: Reputation from verifiable outcomes only

## Status
Accepted

## Context
A large volume of self-generated transactions must not create high trust
(Sybil/circularity risk).

## Decision
Reputation updates derive exclusively from recorded verifiable events:
verified evidence, HSP-finalized payments, dispute resolutions. Scoring is
deterministic, dimensioned, and explainable. Sybil resistance uses: minimum
distinct counterparties, single-counterparty share damping, minimum history
span. ReputationLedger.sol prevents duplicate scoring events on-chain.

## Consequences
New agents start with zero reputation and no shortcuts. Reputation changes are
always traceable to a concrete event with source IDs.
