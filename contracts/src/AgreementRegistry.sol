// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProtocolGovernance} from "./ProtocolGovernance.sol";

/**
 * @title AgreementRegistry
 * @notice Records canonical commercial agreements between agents: content hash,
 *  participants, version, expiry. Records application agreements only — this is
 *  NOT a replacement for the HSP Payment Mandate, and holds no funds.
 *
 *  Only the authorized ATTESTOR (Pactweave backend attestation service) can
 *  record accepted agreements; both parties must have consented off-chain and
 *  the attestation service vouches for the consented content hash.
 */
contract AgreementRegistry is ProtocolGovernance {
    enum AgreementStatus {
        None,
        Proposed,
        Accepted,
        Completed,
        Disputed,
        Cancelled
    }

    struct Agreement {
        bytes32 contentHash; // canonical content hash (SHA-256 of canonical JSON, stored as bytes32)
        address requester;
        address provider;
        uint32 version;
        uint64 acceptedAt;
        uint64 expiresAt;
        AgreementStatus status;
    }

    mapping(bytes32 => Agreement) private _agreements; // key: agreementId (bytes32)
    // versioned content-hash history: agreementId => version => contentHash (immutable per version)
    mapping(bytes32 => mapping(uint32 => bytes32)) public contentHashByVersion;
    // duplicate prevention: a given content hash can only be accepted once
    mapping(bytes32 => bytes32) public agreementIdOfContentHash;

    event AgreementRecorded(
        bytes32 indexed agreementId, bytes32 indexed contentHash, address indexed requester, address provider, uint32 version, uint64 expiresAt
    );
    event AgreementStatusChanged(bytes32 indexed agreementId, AgreementStatus status, address indexed actor);
    event AgreementAmended(bytes32 indexed agreementId, bytes32 newContentHash, uint32 newVersion);

    error AgreementNotFound();
    error ContentHashAlreadyRecorded();
    error AgreementExpired();
    error NotParticipant();
    error InvalidTransition();

    constructor(address admin) ProtocolGovernance(admin) {}

    function recordAcceptedAgreement(
        bytes32 agreementId,
        bytes32 contentHash,
        address requester,
        address provider,
        uint32 version,
        uint64 expiresAt
    ) external whenNotPaused onlyRole(ATTESTOR_ROLE) {
        if (requester == address(0) || provider == address(0)) revert ZeroAddress();
        if (contentHash == bytes32(0) || agreementId == bytes32(0)) revert ZeroBytes();
        if (expiresAt <= block.timestamp) revert AgreementExpired();
        if (agreementIdOfContentHash[contentHash] != bytes32(0)) revert ContentHashAlreadyRecorded();

        _agreements[agreementId] = Agreement({
            contentHash: contentHash,
            requester: requester,
            provider: provider,
            version: version,
            acceptedAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            status: AgreementStatus.Accepted
        });
        contentHashByVersion[agreementId][version] = contentHash;
        agreementIdOfContentHash[contentHash] = agreementId;

        emit AgreementRecorded(agreementId, contentHash, requester, provider, version, expiresAt);
    }

    /**
     * @notice An amendment records a NEW version. The prior record is never
     *  mutated; its content hash remains independently inspectable.
     */
    function amendAgreement(bytes32 agreementId, bytes32 newContentHash, uint32 newVersion)
        external
        whenNotPaused
        onlyRole(ATTESTOR_ROLE)
    {
        Agreement storage a = _requireAgreement(agreementId);
        if (newContentHash == bytes32(0)) revert ZeroBytes();
        if (agreementIdOfContentHash[newContentHash] != bytes32(0)) revert ContentHashAlreadyRecorded();
        if (block.timestamp > a.expiresAt) revert AgreementExpired();
        if (contentHashByVersion[agreementId][newVersion] != bytes32(0)) revert ContentHashAlreadyRecorded();

        // Retain the prior version's content hash immutably before advancing.
        contentHashByVersion[agreementId][a.version] = a.contentHash;
        contentHashByVersion[agreementId][newVersion] = newContentHash;
        a.contentHash = newContentHash;
        a.version = newVersion;
        agreementIdOfContentHash[newContentHash] = agreementId;
        emit AgreementAmended(agreementId, newContentHash, newVersion);
    }

    function markCompleted(bytes32 agreementId) external whenNotPaused onlyRole(ATTESTOR_ROLE) {
        Agreement storage a = _requireAgreement(agreementId);
        if (a.status != AgreementStatus.Accepted) revert InvalidTransition();
        a.status = AgreementStatus.Completed;
        emit AgreementStatusChanged(agreementId, AgreementStatus.Completed, msg.sender);
    }

    function markDisputed(bytes32 agreementId) external {
        Agreement storage a = _requireAgreement(agreementId);
        if (msg.sender != a.requester && msg.sender != a.provider && !hasRole(ADMIN_ROLE, msg.sender)) {
            revert NotParticipant();
        }
        if (a.status != AgreementStatus.Accepted && a.status != AgreementStatus.Completed) revert InvalidTransition();
        a.status = AgreementStatus.Disputed;
        emit AgreementStatusChanged(agreementId, AgreementStatus.Disputed, msg.sender);
    }

    function markCancelled(bytes32 agreementId) external onlyRole(ATTESTOR_ROLE) {
        Agreement storage a = _requireAgreement(agreementId);
        if (a.status != AgreementStatus.Accepted && a.status != AgreementStatus.Proposed) revert InvalidTransition();
        a.status = AgreementStatus.Cancelled;
        emit AgreementStatusChanged(agreementId, AgreementStatus.Cancelled, msg.sender);
    }

    function getAgreement(bytes32 agreementId) external view returns (Agreement memory) {
        return _requireAgreement(agreementId);
    }

    function getContentHashByVersion(bytes32 agreementId, uint32 version) external view returns (bytes32) {
        return contentHashByVersion[agreementId][version];
    }

    function _requireAgreement(bytes32 agreementId) private view returns (Agreement storage) {
        Agreement storage a = _agreements[agreementId];
        if (a.contentHash == bytes32(0)) revert AgreementNotFound();
        return a;
    }
}
