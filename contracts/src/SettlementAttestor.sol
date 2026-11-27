// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProtocolGovernance} from "./ProtocolGovernance.sol";

/**
 * @title SettlementAttestor
 * @notice Records HSP payment references and settlement attestations bound to
 *  agreements and evidence. Idempotent updates; only the authorized ATTESTOR
 *  (application backend attestation service) may write. A frontend can never
 *  assert that a payment finalized.
 *
 *  Status semantics: `finalized` is only recordable when the attestation
 *  service supplies the actual HSP payment-finalized result. The contract
 *  stores the reference; it does not itself prove off-chain statements true.
 */
contract SettlementAttestor is ProtocolGovernance {
    enum SettlementStatus {
        None,
        Submitted,
        Processing,
        Finalized,
        Failed
    }

    struct Settlement {
        bytes32 agreementId;
        bytes32 evidenceId;
        string hspFlowId; // HSP flow_id (opaque, stored verbatim)
        string paymentRequestId;
        address payer;
        address recipient;
        uint256 amountRaw; // actual authorized amount in raw units, verbatim from HSP
        string tokenSymbol;
        uint256 tokenDecimals;
        bytes32 txHash; // actual settlement transaction hash where available
        SettlementStatus status;
        uint64 firstRecordedAt;
        uint64 lastUpdatedAt;
        bool attributionVerified; // HSP team attribution check result
    }

    mapping(bytes32 => Settlement) private _settlements; // key: settlementId (bytes32, e.g. keccak of flow id + payer)
    mapping(string => bytes32) public settlementIdOfFlowId;

    event SettlementRecorded(
        bytes32 indexed settlementId,
        bytes32 indexed agreementId,
        string hspFlowId,
        address payer,
        address recipient,
        uint256 amountRaw,
        SettlementStatus status
    );
    event SettlementUpdated(bytes32 indexed settlementId, SettlementStatus status, bytes32 txHash, bool attributionVerified);

    error SettlementNotFound();
    error InvalidTransition();
    error FinalizedRequiresTxHash();
    error FlowIdAlreadyRecorded();

    constructor(address admin) ProtocolGovernance(admin) {}

    function recordSettlement(
        bytes32 settlementId,
        bytes32 agreementId,
        bytes32 evidenceId,
        string calldata hspFlowId,
        string calldata paymentRequestId,
        address payer,
        address recipient,
        uint256 amountRaw,
        string calldata tokenSymbol,
        uint256 tokenDecimals,
        SettlementStatus initialStatus
    ) external whenNotPaused onlyRole(ATTESTOR_ROLE) {
        if (bytes(hspFlowId).length == 0) revert ZeroBytes();
        if (payer == address(0) || recipient == address(0)) revert ZeroAddress();
        if (settlementIdOfFlowId[hspFlowId] != bytes32(0)) revert FlowIdAlreadyRecorded();
        if (initialStatus == SettlementStatus.Finalized) revert FinalizedRequiresTxHash();

        settlementIdOfFlowId[hspFlowId] = settlementId;
        Settlement storage s = _settlements[settlementId];
        s.agreementId = agreementId;
        s.evidenceId = evidenceId;
        s.hspFlowId = hspFlowId;
        s.paymentRequestId = paymentRequestId;
        s.payer = payer;
        s.recipient = recipient;
        s.amountRaw = amountRaw;
        s.tokenSymbol = tokenSymbol;
        s.tokenDecimals = tokenDecimals;
        s.status = initialStatus;
        s.firstRecordedAt = uint64(block.timestamp);
        s.lastUpdatedAt = uint64(block.timestamp);

        emit SettlementRecorded(settlementId, agreementId, hspFlowId, payer, recipient, amountRaw, initialStatus);
    }

    /**
     * @notice Idempotent status update. `Finalized` requires the actual
     *  settlement transaction hash. Re-posting the same status is a no-op.
     */
    function updateSettlement(bytes32 settlementId, SettlementStatus status, bytes32 txHash, bool attributionVerified)
        external
        whenNotPaused
        onlyRole(ATTESTOR_ROLE)
    {
        Settlement storage s = _requireSettlement(settlementId);
        if (status == SettlementStatus.Finalized && txHash == bytes32(0)) revert FinalizedRequiresTxHash();
        if (s.status == SettlementStatus.Finalized) {
            // Finalized is terminal; only attribution may be amended.
            s.attributionVerified = attributionVerified;
            emit SettlementUpdated(settlementId, s.status, s.txHash, attributionVerified);
            return;
        }

        if (s.status == status && s.txHash == txHash) return; // idempotent no-op
        s.status = status;
        if (txHash != bytes32(0)) s.txHash = txHash;
        s.attributionVerified = attributionVerified;
        s.lastUpdatedAt = uint64(block.timestamp);
        emit SettlementUpdated(settlementId, status, txHash, attributionVerified);
    }

    function getSettlement(bytes32 settlementId) external view returns (Settlement memory) {
        return _requireSettlement(settlementId);
    }

    function _requireSettlement(bytes32 settlementId) private view returns (Settlement storage) {
        Settlement storage s = _settlements[settlementId];
        if (s.firstRecordedAt == 0) revert SettlementNotFound();
        return s;
    }
}
