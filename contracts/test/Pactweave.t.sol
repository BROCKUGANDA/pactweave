// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";
import {AgreementRegistry} from "../src/AgreementRegistry.sol";
import {EvidenceRegistry} from "../src/EvidenceRegistry.sol";
import {SettlementAttestor} from "../src/SettlementAttestor.sol";
import {ReputationLedger} from "../src/ReputationLedger.sol";

contract PactweaveBaseTest is Test {
    address internal admin = makeAddr("admin");
    address internal attestor = makeAddr("attestor");
    address internal verifier = makeAddr("verifier");
    address internal providerController = makeAddr("providerController");
    address internal requester = makeAddr("requester");

    AgentRegistry internal agents;
    AgreementRegistry internal agreements;
    EvidenceRegistry internal evidence;
    SettlementAttestor internal settlements;
    ReputationLedger internal reputation;

    function setUp() public virtual {
        agents = new AgentRegistry(admin);
        agreements = new AgreementRegistry(admin);
        evidence = new EvidenceRegistry(admin);
        settlements = new SettlementAttestor(admin);
        reputation = new ReputationLedger(admin);

        vm.startPrank(admin);
        agents.grantRole(agents.ATTESTOR_ROLE(), attestor);
        agreements.grantRole(agreements.ATTESTOR_ROLE(), attestor);
        evidence.grantRole(evidence.ATTESTOR_ROLE(), attestor);
        evidence.grantRole(evidence.VERIFIER_ROLE(), verifier);
        settlements.grantRole(settlements.ATTESTOR_ROLE(), attestor);
        reputation.grantRole(reputation.ATTESTOR_ROLE(), attestor);
        vm.stopPrank();
    }
}

contract AgentRegistryTest is PactweaveBaseTest {
    bytes32 constant CAP = keccak256("capability-doc-v1");

    function test_RegisterAndReadAgent() public {
        vm.prank(providerController);
        uint256 id = agents.registerAgent(CAP, "ipfs://cap");
        assertTrue(agents.isAgentActive(id));
        AgentRegistry.Agent memory a = agents.getAgent(id);
        assertEq(a.controller, providerController);
        assertEq(a.capabilityHash, CAP);
    }

    function test_RevertWhen_ControllerBindsTwice() public {
        vm.startPrank(providerController);
        agents.registerAgent(CAP, "");
        vm.expectRevert(AgentRegistry.ControllerAlreadyBound.selector);
        agents.registerAgent(keccak256("x"), "");
        vm.stopPrank();
    }

    function test_RevertWhen_NonControllerUpdates() public {
        vm.prank(providerController);
        uint256 id = agents.registerAgent(CAP, "");
        vm.expectRevert(AgentRegistry.NotController.selector);
        vm.prank(makeAddr("attacker"));
        agents.updateCapability(id, keccak256("evil"), "");
    }

    function test_SuspendRevokeRequireAdmin() public {
        vm.prank(providerController);
        uint256 id = agents.registerAgent(CAP, "");
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, attestor, agents.ADMIN_ROLE())
        );
        vm.prank(attestor);
        agents.suspend(id);
        vm.prank(admin);
        agents.suspend(id);
        assertFalse(agents.isAgentActive(id));
        vm.prank(admin);
        agents.reactivate(id);
        assertTrue(agents.isAgentActive(id));
    }

    function testFuzz_RegisterUniqueControllers(address[3] calldata controllers) public {
        vm.assume(controllers[0] != address(0) && controllers[1] != address(0) && controllers[2] != address(0));
        vm.assume(controllers[0] != controllers[1] && controllers[1] != controllers[2] && controllers[0] != controllers[2]);
        for (uint256 i; i < 3; ++i) {
            vm.prank(controllers[i]);
            agents.registerAgent(keccak256(abi.encode(i)), "");
        }
        assertEq(agents.agentCount(), 3);
    }
}

contract AgreementRegistryTest is PactweaveBaseTest {
    bytes32 constant AID = keccak256("agreement-1");
    bytes32 constant CH = keccak256("agreement-content-v1");

    function _record() internal {
        vm.prank(attestor);
        agreements.recordAcceptedAgreement(AID, CH, requester, providerController, 1, uint64(block.timestamp + 30 days));
    }

    function test_RecordAcceptedAgreement() public {
        _record();
        AgreementRegistry.Agreement memory a = agreements.getAgreement(AID);
        assertEq(a.contentHash, CH);
        assertEq(uint8(a.status), uint8(AgreementRegistry.AgreementStatus.Accepted));
        assertEq(agreements.agreementIdOfContentHash(CH), AID);
    }

    function test_RevertWhen_DuplicateContentHash() public {
        _record();
        vm.expectRevert(AgreementRegistry.ContentHashAlreadyRecorded.selector);
        vm.prank(attestor);
        agreements.recordAcceptedAgreement(keccak256("a2"), CH, requester, providerController, 2, uint64(block.timestamp + 30 days));
    }

    function test_RevertWhen_ExpiryInPast() public {
        vm.expectRevert(AgreementRegistry.AgreementExpired.selector);
        vm.prank(attestor);
        agreements.recordAcceptedAgreement(AID, CH, requester, providerController, 1, uint64(block.timestamp - 1));
    }

    function test_RevertWhen_NonAttestorRecords() public {
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, makeAddr("random"), agreements.ATTESTOR_ROLE())
        );
        vm.prank(makeAddr("random"));
        agreements.recordAcceptedAgreement(AID, CH, requester, providerController, 1, uint64(block.timestamp + 30 days));
    }

    function test_AmendCreatesNewVersionNotMutation() public {
        _record();
        bytes32 ch2 = keccak256("agreement-content-v2");
        vm.prank(attestor);
        agreements.amendAgreement(AID, ch2, 2);
        assertEq(agreements.getAgreement(AID).contentHash, ch2);
        assertEq(agreements.getAgreement(AID).version, 2);
        // both hashes resolve to same agreement id — history retained via events
        assertEq(agreements.agreementIdOfContentHash(ch2), AID);
    }

    function test_RevertWhen_AmendAfterExpiry() public {
        _record();
        vm.warp(block.timestamp + 31 days);
        vm.expectRevert(AgreementRegistry.AgreementExpired.selector);
        vm.prank(attestor);
        agreements.amendAgreement(AID, keccak256("v2"), 2);
    }

    function test_ParticipantCanMarkDisputed() public {
        _record();
        vm.prank(providerController);
        agreements.markDisputed(AID);
        assertEq(uint8(agreements.getAgreement(AID).status), uint8(AgreementRegistry.AgreementStatus.Disputed));
    }

    function test_RevertWhen_StrangerMarksDisputed() public {
        _record();
        vm.expectRevert(AgreementRegistry.NotParticipant.selector);
        vm.prank(makeAddr("stranger"));
        agreements.markDisputed(AID);
    }
}

contract EvidenceRegistryTest is PactweaveBaseTest {
    bytes32 constant AID = keccak256("agreement-1");
    bytes32 constant EH = keccak256("deliverable-bytes");

    function _commit() internal returns (bytes32 evidenceId) {
        evidenceId = keccak256("evidence-1");
        vm.prank(attestor);
        evidence.commitEvidence(evidenceId, AID, EH, providerController, 1);
    }

    function test_CommitAndDuplicatePrevention() public {
        bytes32 id = _commit();
        EvidenceRegistry.Evidence memory e = evidence.getEvidence(id);
        assertEq(e.agreementId, AID);
        assertTrue(evidence.isContentCommitted(AID, EH));
        vm.expectRevert(EvidenceRegistry.DuplicateEvidence.selector);
        vm.prank(attestor);
        evidence.commitEvidence(keccak256("e2"), AID, EH, providerController, 2);
    }

    function test_VerifierCannotBeSubmitter() public {
        bytes32 id = _commit();
        // grant verifier role to the submitter and try to self-verify
        bytes32 verifierRole = evidence.VERIFIER_ROLE();
        vm.startPrank(admin);
        evidence.grantRole(verifierRole, providerController);
        vm.stopPrank();
        vm.expectRevert(EvidenceRegistry.SelfVerificationForbidden.selector);
        vm.prank(providerController);
        evidence.recordVerification(id, EvidenceRegistry.Outcome.Accepted, "findings-v1");
    }

    function test_VerificationFlowAndNoDoubleVerify() public {
        bytes32 id = _commit();
        vm.prank(verifier);
        evidence.recordVerification(id, EvidenceRegistry.Outcome.Accepted, "findings-v1");
        EvidenceRegistry.Evidence memory e = evidence.getEvidence(id);
        assertEq(e.verifier, verifier);
        vm.expectRevert(EvidenceRegistry.AlreadyVerified.selector);
        vm.prank(verifier);
        evidence.recordVerification(id, EvidenceRegistry.Outcome.Rejected, "findings-v2");
    }

    function test_RevertWhen_UnauthorizedVerifier() public {
        bytes32 id = _commit();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, makeAddr("rogue"), evidence.VERIFIER_ROLE())
        );
        vm.prank(makeAddr("rogue"));
        evidence.recordVerification(id, EvidenceRegistry.Outcome.Accepted, "findings-v1");
    }
}

contract SettlementAttestorTest is PactweaveBaseTest {
    bytes32 constant SID = keccak256("settlement-1");
    bytes32 constant AID = keccak256("agreement-1");
    bytes32 constant EID = keccak256("evidence-1");
    string constant FLOW = "flow-abc-123";

    function test_RecordAndUpdateToFinalized() public {
        vm.startPrank(attestor);
        settlements.recordSettlement(SID, AID, EID, FLOW, "req-1", requester, providerController, 5_000_000, "USDC", 6, SettlementAttestor.SettlementStatus.Submitted);
        settlements.updateSettlement(SID, SettlementAttestor.SettlementStatus.Processing, bytes32(0), false);
        vm.stopPrank();

        // finalized without tx hash must revert
        vm.expectRevert(SettlementAttestor.FinalizedRequiresTxHash.selector);
        vm.prank(attestor);
        settlements.updateSettlement(SID, SettlementAttestor.SettlementStatus.Finalized, bytes32(0), true);

        bytes32 txH = keccak256("actual-tx-hash");
        vm.prank(attestor);
        settlements.updateSettlement(SID, SettlementAttestor.SettlementStatus.Finalized, txH, true);

        SettlementAttestor.Settlement memory s = settlements.getSettlement(SID);
        assertEq(uint8(s.status), uint8(SettlementAttestor.SettlementStatus.Finalized));
        assertEq(s.txHash, txH);
        assertTrue(s.attributionVerified);
        assertEq(settlements.settlementIdOfFlowId(FLOW), SID);
    }

    function test_RevertWhen_DuplicateFlowId() public {
        vm.prank(attestor);
        settlements.recordSettlement(SID, AID, EID, FLOW, "req-1", requester, providerController, 1, "USDC", 6, SettlementAttestor.SettlementStatus.Submitted);
        vm.expectRevert(SettlementAttestor.FlowIdAlreadyRecorded.selector);
        vm.prank(attestor);
        settlements.recordSettlement(keccak256("s2"), AID, EID, FLOW, "req-1", requester, providerController, 1, "USDC", 6, SettlementAttestor.SettlementStatus.Submitted);
    }

    function test_FinalizedIsTerminalExceptAttribution() public {
        vm.startPrank(attestor);
        settlements.recordSettlement(SID, AID, EID, FLOW, "req-1", requester, providerController, 1, "USDC", 6, SettlementAttestor.SettlementStatus.Submitted);
        settlements.updateSettlement(SID, SettlementAttestor.SettlementStatus.Finalized, keccak256("tx"), true);
        vm.stopPrank();
        // attempt to demote status after finalized — must stay Finalized
        vm.prank(attestor);
        settlements.updateSettlement(SID, SettlementAttestor.SettlementStatus.Failed, bytes32(0), false);
        SettlementAttestor.Settlement memory s = settlements.getSettlement(SID);
        assertEq(uint8(s.status), uint8(SettlementAttestor.SettlementStatus.Finalized));
        // attribution amended
        assertFalse(s.attributionVerified, "attribution amendment should have set false");
    }

    function test_IdempotentUpdateIsNoOp() public {
        vm.prank(attestor);
        settlements.recordSettlement(SID, AID, EID, FLOW, "req-1", requester, providerController, 1, "USDC", 6, SettlementAttestor.SettlementStatus.Submitted);
        vm.prank(attestor);
        settlements.updateSettlement(SID, SettlementAttestor.SettlementStatus.Submitted, bytes32(0), false);
        assertEq(settlements.getSettlement(SID).lastUpdatedAt, settlements.getSettlement(SID).firstRecordedAt);
    }
}

contract ReputationLedgerTest is PactweaveBaseTest {
    bytes32 constant SRC = keccak256("source-evidence-finalized-payment-1");

    function test_RecordEventAndDedupe() public {
        vm.prank(attestor);
        reputation.recordEvent(
            keccak256("ev-1"), 1, "delivery_reliability", true, int256(10), SRC, requester
        );
        (uint256 p, uint256 n, int256 cum, uint256 dcp) = reputation.reputationSummary(1);
        assertEq(p, 1);
        assertEq(n, 0);
        assertEq(cum, 10);
        assertEq(dcp, 1);

        vm.expectRevert(ReputationLedger.EventKeyAlreadyRecorded.selector);
        vm.prank(attestor);
        reputation.recordEvent(keccak256("ev-2"), 1, "delivery_reliability", true, int256(10), SRC, requester);
    }

    function test_DistinctCounterpartyTracking() public {
        address cp1 = makeAddr("cp1");
        address cp2 = makeAddr("cp2");
        vm.startPrank(attestor);
        reputation.recordEvent(keccak256("e1"), 1, "transaction_history", true, int256(5), keccak256("k1"), cp1);
        reputation.recordEvent(keccak256("e2"), 1, "transaction_history", true, int256(5), keccak256("k2"), cp1);
        reputation.recordEvent(keccak256("e3"), 1, "transaction_history", true, int256(5), keccak256("k3"), cp2);
        vm.stopPrank();
        (,,, uint256 dcp) = reputation.reputationSummary(1);
        assertEq(dcp, 2, "distinct counterparties should be 2 despite 3 events");
    }

    function test_RevertWhen_ZeroWeight() public {
        vm.expectRevert(ReputationLedger.InvalidWeight.selector);
        vm.prank(attestor);
        reputation.recordEvent(keccak256("e"), 1, "dispute_history", false, int256(0), keccak256("k"), address(0));
    }

    function test_NegativeEventsReduceCumulative() public {
        vm.startPrank(attestor);
        reputation.recordEvent(keccak256("e1"), 1, "agreement_adherence", true, int256(10), keccak256("k1"), address(0));
        reputation.recordEvent(keccak256("e2"), 1, "dispute_history", false, int256(4), keccak256("k2"), address(0));
        vm.stopPrank();
        (,, int256 cum,) = reputation.reputationSummary(1);
        assertEq(cum, 6);
    }
}

contract PauseTest is PactweaveBaseTest {
    function test_PauseBlocksAllRegistries() public {
        vm.startPrank(admin);
        agents.pause();
        agreements.pause();
        evidence.pause();
        settlements.pause();
        reputation.pause();
        vm.stopPrank();

        vm.expectRevert(); // EnforcedPause
        vm.prank(providerController);
        agents.registerAgent(keccak256("c"), "");

        vm.expectRevert();
        vm.prank(attestor);
        agreements.recordAcceptedAgreement(bytes32("a"), bytes32("b"), requester, providerController, 1, uint64(block.timestamp + 1 days));
    }
}
