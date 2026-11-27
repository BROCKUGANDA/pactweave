// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {AgreementRegistry} from "../src/AgreementRegistry.sol";
import {EvidenceRegistry} from "../src/EvidenceRegistry.sol";
import {SettlementAttestor} from "../src/SettlementAttestor.sol";
import {ReputationLedger} from "../src/ReputationLedger.sol";

/**
 * @notice Deploys the Pactweave registry suite.
 *  Configuration via env:
 *   DEPLOY_ADMIN      - admin/multisig address (required)
 *   DEPLOY_ATTESTOR   - application attestation service address (required)
 *   DEPLOY_VERIFIER   - authorized verification agent address (optional)
 *
 *  Network selection is via forge's --rpc-url / broadcast settings. Testnet and
 *  mainnet deployments MUST be run separately; the deployment manifest records
 *  which network each suite instance belongs to.
 */
contract Deploy is Script {
    function run() external returns (address agentRegistry, address agreementRegistry, address evidenceRegistry, address settlementAttestor, address reputationLedger) {
        address admin = vm.envAddress("DEPLOY_ADMIN");
        address attestor = vm.envAddress("DEPLOY_ATTESTOR");

        vm.startBroadcast();
        agentRegistry = address(new AgentRegistry(admin));
        agreementRegistry = address(new AgreementRegistry(admin));
        evidenceRegistry = address(new EvidenceRegistry(admin));
        settlementAttestor = address(new SettlementAttestor(admin));
        reputationLedger = address(new ReputationLedger(admin));

        // Grant the application attestation role across all registries.
        AgentRegistry(agentRegistry).grantRole(AgentRegistry(agentRegistry).ATTESTOR_ROLE(), attestor);
        AgreementRegistry(agreementRegistry).grantRole(AgreementRegistry(agreementRegistry).ATTESTOR_ROLE(), attestor);
        EvidenceRegistry(evidenceRegistry).grantRole(EvidenceRegistry(evidenceRegistry).ATTESTOR_ROLE(), attestor);
        SettlementAttestor(settlementAttestor).grantRole(SettlementAttestor(settlementAttestor).ATTESTOR_ROLE(), attestor);
        ReputationLedger(reputationLedger).grantRole(ReputationLedger(reputationLedger).ATTESTOR_ROLE(), attestor);

        address verifier = vm.envOr("DEPLOY_VERIFIER", address(0));
        if (verifier != address(0)) {
            EvidenceRegistry(evidenceRegistry).grantRole(EvidenceRegistry(evidenceRegistry).VERIFIER_ROLE(), verifier);
        }
        vm.stopBroadcast();

        // Deployment manifest content (stdout captured by deploy tooling).
        console.log("MANIFEST admin=%s", admin);
        console.log("MANIFEST attestor=%s", attestor);
        console.log("MANIFEST agentRegistry=%s", agentRegistry);
        console.log("MANIFEST agreementRegistry=%s", agreementRegistry);
        console.log("MANIFEST evidenceRegistry=%s", evidenceRegistry);
        console.log("MANIFEST settlementAttestor=%s", settlementAttestor);
        console.log("MANIFEST reputationLedger=%s", reputationLedger);
    }
}
