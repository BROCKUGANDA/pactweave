# HSP QA Prerequisites — Action Checklist

Team: **AI AZIMARA** (confirmed reporting name — set as `HSP_MERCHANT_NAME`).

## 1. IP allowlisting

There is **no public allowlisting portal**. Per the HSP setup guide sent to
teams and confirmed by other hackathon projects: the team owner sends the
public egress IP of the machine that runs the demo/machine hosting the API to
the **HashKey hackathon group channel** (the same channel that distributes the
setup guide and organization invite).

- Egress IP detected on this machine (2026-11-28): `104.28.195.115`
- ⚠️ This IP is in a Cloudflare range — a VPN/proxy is active. Egress IP is NOT
  stable across sessions. Before submitting, run `curl https://api.ipify.org`
  from the machine that will actually serve `apps/api`, disable VPN if needed,
  and send THAT IP.
- After confirmation, verify with the health probe: `GET /health/hsp` on the API.

## 2. MCP configuration (already applied)

- Key: `hsp-agentic-payment`, Streamable HTTP, `https://mcp-qa.hashkeymerchant.com/`
- No registration credentials required for the MCP path (confirmed by another
  team's registration notes; merchant console + keys are only needed for the
  REST rail, which is off our critical path).
- The API refuses to enter the signing/submission workflow unless all 8 tools
  are present (`assertRequiredTools()`), especially `finalize_payment`.

## 3. QA testnet token references (chain 133, hashkey-testnet)

- USDC: `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` (6 decimals, EIP-3009)
- USDT: `0x372325443233fEbaC1F6998aC750276468c83CC6` (6 decimals, Permit2)
- Authoritative config always comes from live `get_chain_config` — these
  addresses are reference data only, never substituted into payment flows.

## 4. Wallet prerequisites — MANUAL steps (cannot be automated)

The build directive explicitly forbids the application from obtaining tokens or
approving spending autonomously. A human must:

1. Install the OKX Agentic Wallet (installer requires Node.js ≥ 18 — present:
   v26.7.0).
2. Complete prerequisite approvals in the wallet.
3. Fund the payer wallet with QA testnet USDC + HSK gas from the team faucet.
4. Connect the wallet in the Pactweave UI when payment authorization is wired.

What WAS automated on our side: merchant name config, health probe, tool
preflight, recovery-identifier preservation, and the 15s poller are all wired
and tested — the moment the IP is allowlisted and the wallet is funded,
`GET /health/hsp` should report `healthy` and we can execute a full test
payment through the Settlement Desk.

## 5. Contract deployment funding (Phase 6 prerequisite)

A dedicated deployer key was generated locally (`.env.deploy.local`, gitignored):

- Address: `0xc1263E7044dddc7799aFfb68f6b9A091DB987327`
- Testnet HSK balance: 0 — needs faucet funding to deploy.

Manual steps (cannot be automated — faucet requires browser verification):
1. Open <https://faucet.hsk.xyz/faucet>, paste the address above, claim testnet HSK.
2. Hackathon participants can also get test USDC via the
   [DoraHacks hackathon token page](https://dorahacks.io/hackathon/hskchainindia/testnet-faucet-&-tokens).
3. Run `npm run contract:deploy:testnet` — the runner broadcasts and writes
   `contracts/deployments/hsk-testnet.json` (the deployment manifest).

## 6. Attribution check

Every poll result stores `attribution_verified`; reputation updates and
settlement attestations only proceed when status = `payment-finalized` AND
attribution is verified as belonging to team AI AZIMARA.
