#!/usr/bin/env bash
# One-shot testnet deployment runner. Requires funded DEPLOY key in .env.deploy.local.
# Writes the deployment manifest. NEVER runs against mainnet unless
# PACTWEAVE_ALLOW_MAINNET=true AND DEPLOY network override is explicit.
set -euo pipefail
export PATH="$PATH:$HOME/.foundry/bin"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ -f .env.deploy.local ]; then
  ADDR=$(awk '{print $1}' .env.deploy.local | head -1)
  PK=$(awk '{print $2}' .env.deploy.local | head -1)
else
  echo "PW_DEPLOY_BLOCKED: .env.deploy.local missing (run cast wallet new and fund via faucet.hsk.xyz/faucet)" >&2
  exit 1
fi

BAL=$(cast balance "$ADDR" --rpc-url https://testnet.hsk.xyz 2>/dev/null || echo 0)
if [ "$BAL" -le 1000000000000000 ]; then
  echo "PW_DEPLOY_BLOCKED: deployer balance is $BAL wei — fund at https://faucet.hsk.xyz/faucet" >&2
  exit 1
fi

DEPLOY_ADMIN="${DEPLOY_ADMIN:-$ADDR}"
export DEPLOY_ADMIN DEPLOY_ATTESTOR="${DEPLOY_ATTESTOR:-$ADDR}"
forge script script/Deploy.s.sol \
  --rpc-url https://testnet.hsk.xyz \
  --private-key "$PK" \
  --broadcast \
  --verify 2>&1 | tee deployments/hsk-testnet-$(date +%Y%m%d-%H%M%S).log

echo "Deployment complete. Manifest lines prefixed MANIFEST are in the log above."
