// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProtocolGovernance} from "./ProtocolGovernance.sol";

/**
 * @title ReputationLedger
 * @notice Records verified outcome events per agent across separate dimensions.
 *  Events are written ONLY by the ATTESTOR role, sourced from verifiable
 *  outcomes (verified evidence, finalized payments, disputes). Duplicate
 *  scoring of the same event is prevented via the eventKey mechanism.
 *
 *  Scoring itself stays explainable and off-chain deterministic; this ledger
 *  provides the immutable, independently inspectable event history.
 */
contract ReputationLedger is ProtocolGovernance {
    // Dimensions
    string public constant DIM_DELIVERY_RELIABILITY = "delivery_reliability";
    string public constant DIM_PAYMENT_RELIABILITY = "payment_reliability";
    string public constant DIM_AGREEMENT_ADHERENCE = "agreement_adherence";
    string public constant DIM_VERIFICATION_OUTCOMES = "verification_outcomes";
    string public constant DIM_DISPUTE_HISTORY = "dispute_history";
    string public constant DIM_COUNTERPARTY_FEEDBACK = "counterparty_feedback";
    string public constant DIM_TRANSACTION_HISTORY = "transaction_history";

    struct ReputationEvent {
        uint256 agentId;
        string dimension;
        bool positive;
        int256 weight; // signed weight, computed deterministically off-chain
        bytes32 sourceKey; // dedupe key derived from evidence/agreement/flow ids
        address counterparty;
        uint64 recordedAt;
    }

    mapping(bytes32 => ReputationEvent) private _events; // key: eventId (bytes32)
    mapping(bytes32 => bool) public eventKeyRecorded; // sourceKey dedupe
    mapping(uint256 => uint256) public positiveCount;
    mapping(uint256 => uint256) public negativeCount;
    mapping(uint256 => int256) public cumulativeWeight;
    // counterparty circularity observability
    mapping(uint256 => mapping(address => uint256)) public eventsWithCounterparty;
    mapping(uint256 => uint256) public distinctCounterparties;

    uint256 public eventCount;

    event ReputationEventRecorded(
        bytes32 indexed eventId, uint256 indexed agentId, string dimension, bool positive, int256 weight, bytes32 indexed sourceKey
    );

    error EventKeyAlreadyRecorded();
    error InvalidWeight();
    error EventNotFound();

    constructor(address admin) ProtocolGovernance(admin) {}

    function recordEvent(
        bytes32 eventId,
        uint256 agentId,
        string calldata dimension,
        bool positive,
        int256 weight,
        bytes32 sourceKey,
        address counterparty
    ) external whenNotPaused onlyRole(ATTESTOR_ROLE) {
        if (eventId == bytes32(0) || sourceKey == bytes32(0)) revert ZeroBytes();
        if (weight == 0) revert InvalidWeight();
        if (eventKeyRecorded[sourceKey]) revert EventKeyAlreadyRecorded();

        eventKeyRecorded[sourceKey] = true;
        _events[eventId] = ReputationEvent({
            agentId: agentId,
            dimension: dimension,
            positive: positive,
            weight: weight,
            sourceKey: sourceKey,
            counterparty: counterparty,
            recordedAt: uint64(block.timestamp)
        });
        eventCount++;

        if (positive) {
            positiveCount[agentId]++;
            cumulativeWeight[agentId] += weight;
        } else {
            negativeCount[agentId]++;
            cumulativeWeight[agentId] -= weight;
        }
        if (counterparty != address(0)) {
            if (eventsWithCounterparty[agentId][counterparty] == 0) {
                distinctCounterparties[agentId]++;
            }
            eventsWithCounterparty[agentId][counterparty]++;
        }

        emit ReputationEventRecorded(eventId, agentId, dimension, positive, weight, sourceKey);
    }

    function getEvent(bytes32 eventId) external view returns (ReputationEvent memory) {
        ReputationEvent memory e = _events[eventId];
        if (e.recordedAt == 0) revert EventNotFound();
        return e;
    }

    /**
     * @notice Explainable summary view: raw counts + cumulative weight +
     *  counterparty distribution for circularity inspection. Scoring policy
     *  (damping thresholds) is applied deterministically off-chain and is
     *  part of the published reputation methodology.
     */
    function reputationSummary(uint256 agentId)
        external
        view
        returns (uint256 positive, uint256 negative, int256 cumulative, uint256 distinctCounterpartiesSeen)
    {
        return (positiveCount[agentId], negativeCount[agentId], cumulativeWeight[agentId], distinctCounterparties[agentId]);
    }
}
