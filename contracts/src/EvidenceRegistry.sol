// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProtocolGovernance} from "./ProtocolGovernance.sol";

/**
 * @title EvidenceRegistry
 * @notice Records evidence commitments: content hashes of deliverables bound to
 *  an agreement, with verifier identity and outcome. Prevents duplicate evidence
 *  submissions (same content hash for the same agreement) and tracks versions.
 *
 *  A service provider CANNOT self-verify: verification outcomes are written only
 *  by authorized VERIFIER_ROLE identities, and the verifier must differ from the
 *  evidence submitter's address for an 'Accepted' outcome.
 */
contract EvidenceRegistry is ProtocolGovernance {
    enum Outcome {
        Pending,
        Accepted,
        Rejected,
        RequiresManualReview
    }

    struct Evidence {
        bytes32 agreementId;
        address submitter;
        uint32 version;
        uint64 submittedAt;
        Outcome outcome;
        address verifier;
        uint64 verifiedAt;
    }

    mapping(bytes32 => Evidence) private _evidence; // key: evidenceId (bytes32)
    mapping(bytes32 => mapping(bytes32 => bool)) private _contentCommitted; // agreementId => contentHash => committed

    uint256 public evidenceCount;

    event EvidenceCommitted(bytes32 indexed evidenceId, bytes32 indexed agreementId, bytes32 contentHash, address indexed submitter, uint32 version);
    event EvidenceVerified(bytes32 indexed evidenceId, Outcome outcome, address indexed verifier, string findingsHash);

    error EvidenceNotFound();
    error DuplicateEvidence();
    error AlreadyVerified();
    error SelfVerificationForbidden();
    error NotAuthorizedSubmitter();
    error InvalidOutcome();

    constructor(address admin) ProtocolGovernance(admin) {}

    /**
     * @notice Commit an evidence content hash. Only the ATTESTOR (backend
     *  attestation service) may commit, binding submitter identity off-chain.
     */
    function commitEvidence(bytes32 evidenceId, bytes32 agreementId, bytes32 contentHash, address submitter, uint32 version)
        external
        whenNotPaused
        onlyRole(ATTESTOR_ROLE)
    {
        if (contentHash == bytes32(0) || evidenceId == bytes32(0)) revert ZeroBytes();
        if (submitter == address(0)) revert ZeroAddress();
        if (_contentCommitted[agreementId][contentHash]) revert DuplicateEvidence();

        _contentCommitted[agreementId][contentHash] = true;
        _evidence[evidenceId] = Evidence({
            agreementId: agreementId,
            submitter: submitter,
            version: version,
            submittedAt: uint64(block.timestamp),
            outcome: Outcome.Pending,
            verifier: address(0),
            verifiedAt: 0
        });
        evidenceCount++;

        emit EvidenceCommitted(evidenceId, agreementId, contentHash, submitter, version);
    }

    /**
     * @notice Record a verification outcome. The verifier must be an authorized
     *  VERIFIER_ROLE identity and must not be the evidence submitter.
     * @param findingsHash content hash of the structured findings document.
     */
    function recordVerification(bytes32 evidenceId, Outcome outcome, string calldata findingsHash)
        external
        whenNotPaused
        onlyRole(VERIFIER_ROLE)
    {
        Evidence storage e = _requireEvidence(evidenceId);
        if (e.outcome != Outcome.Pending) revert AlreadyVerified();
        if (outcome == Outcome.Pending) revert InvalidOutcome();
        if (msg.sender == e.submitter) revert SelfVerificationForbidden();

        e.outcome = outcome;
        e.verifier = msg.sender;
        e.verifiedAt = uint64(block.timestamp);

        emit EvidenceVerified(evidenceId, outcome, msg.sender, findingsHash);
    }

    function getEvidence(bytes32 evidenceId) external view returns (Evidence memory) {
        return _requireEvidence(evidenceId);
    }

    function isContentCommitted(bytes32 agreementId, bytes32 contentHash) external view returns (bool) {
        return _contentCommitted[agreementId][contentHash];
    }

    function _requireEvidence(bytes32 evidenceId) private view returns (Evidence storage) {
        Evidence storage e = _evidence[evidenceId];
        if (e.submittedAt == 0) revert EvidenceNotFound();
        return e;
    }
}
