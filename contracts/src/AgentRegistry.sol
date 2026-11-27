// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ProtocolGovernance} from "./ProtocolGovernance.sol";

/**
 * @title AgentRegistry
 * @notice On-chain registry of agent identities. Records identity <-> controller
 *  address binding, capability metadata references and status.
 *  Capability payloads live off-chain; only their content hashes are anchored.
 */
contract AgentRegistry is ProtocolGovernance {
    enum AgentStatus {
        None,
        Active,
        Suspended,
        Revoked
    }

    struct Agent {
        address controller;
        bytes32 capabilityHash; // content hash of the capability declaration document
        string metadataUri; // off-chain pointer (IPFS/HTTPS), may be empty
        uint64 registeredAt;
        uint64 updatedAt;
        AgentStatus status;
    }

    mapping(uint256 => Agent) private _agents;
    mapping(address => uint256) public agentIdOfController;

    uint256 public agentCount;

    event AgentRegistered(uint256 indexed agentId, address indexed controller, bytes32 capabilityHash, string metadataUri);
    event AgentCapabilityUpdated(uint256 indexed agentId, bytes32 capabilityHash, string metadataUri, uint64 version);
    event AgentStatusChanged(uint256 indexed agentId, AgentStatus status, address indexed actor);

    error AgentNotFound();
    error NotController();
    error ControllerAlreadyBound();
    error InvalidStatusTransition();

    modifier onlyAgentController(uint256 agentId) {
        Agent storage a = _agents[agentId];
        if (a.controller == address(0)) revert AgentNotFound();
        if (msg.sender != a.controller) revert NotController();
        _;
    }

    constructor(address admin) ProtocolGovernance(admin) {}

    function registerAgent(bytes32 capabilityHash, string calldata metadataUri) external whenNotPaused returns (uint256 agentId) {
        if (msg.sender == address(0)) revert ZeroAddress();
        if (agentIdOfController[msg.sender] != 0) revert ControllerAlreadyBound();

        agentId = ++agentCount;
        agentIdOfController[msg.sender] = agentId;
        _agents[agentId] = Agent({
            controller: msg.sender,
            capabilityHash: capabilityHash,
            metadataUri: metadataUri,
            registeredAt: uint64(block.timestamp),
            updatedAt: uint64(block.timestamp),
            status: AgentStatus.Active
        });

        emit AgentRegistered(agentId, msg.sender, capabilityHash, metadataUri);
    }

    function updateCapability(uint256 agentId, bytes32 capabilityHash, string calldata metadataUri)
        external
        whenNotPaused
        onlyAgentController(agentId)
    {
        Agent storage a = _agents[agentId];
        a.capabilityHash = capabilityHash;
        a.metadataUri = metadataUri;
        a.updatedAt = uint64(block.timestamp);
        emit AgentCapabilityUpdated(agentId, capabilityHash, metadataUri, a.updatedAt);
    }

    function suspend(uint256 agentId) external onlyRole(ADMIN_ROLE) {
        _setStatus(agentId, AgentStatus.Suspended);
    }

    function revoke(uint256 agentId) external onlyRole(ADMIN_ROLE) {
        _setStatus(agentId, AgentStatus.Revoked);
    }

    function reactivate(uint256 agentId) external onlyRole(ADMIN_ROLE) {
        Agent storage a = _agents[agentId];
        if (a.status != AgentStatus.Suspended) revert InvalidStatusTransition();
        _setStatus(agentId, AgentStatus.Active);
    }

    function getAgent(uint256 agentId) external view returns (Agent memory) {
        Agent storage a = _agents[agentId];
        if (a.controller == address(0)) revert AgentNotFound();
        return a;
    }

    function isAgentActive(uint256 agentId) external view returns (bool) {
        return _agents[agentId].controller != address(0) && _agents[agentId].status == AgentStatus.Active;
    }

    function _setStatus(uint256 agentId, AgentStatus status) private {
        Agent storage a = _agents[agentId];
        if (a.controller == address(0)) revert AgentNotFound();
        a.status = status;
        a.updatedAt = uint64(block.timestamp);
        emit AgentStatusChanged(agentId, status, msg.sender);
    }
}
