// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/**
 * @title ProtocolGovernance
 * @notice Role-based administration core for all Pactweave registries.
 *  Each registry contract inherits this so that administration, pausing and
 *  authorized-verifier management are uniform and auditable.
 *
 *  Multisig ownership support: DEFAULT_ADMIN_ROLE (and all admin roles) should
 *  be granted to a multisig / safe address by the deployer. The contract never
 *  holds funds and performs no custody or escrow.
 *
 *  Roles:
 *   - ADMIN_ROLE      : parameter + role management, pausing
 *   - ATTESTOR_ROLE   : authorized application attestor (e.g. Pactweave backend signer set)
 *   - VERIFIER_ROLE   : authorized independent verification agents
 *   - GOVERNOR_ROLE   : can rotate ATTESTOR_ROLE / VERIFIER_ROLE
 */
abstract contract ProtocolGovernance is AccessControl, Pausable {
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant ATTESTOR_ROLE = keccak256("ATTESTOR_ROLE");
    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    bytes32 public constant GOVERNOR_ROLE = keccak256("GOVERNOR_ROLE");

    error ZeroAddress();
    error ZeroBytes();

    constructor(address admin) {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);
        _grantRole(GOVERNOR_ROLE, admin);
        _setRoleAdmin(ATTESTOR_ROLE, GOVERNOR_ROLE);
        _setRoleAdmin(VERIFIER_ROLE, GOVERNOR_ROLE);
    }

    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
        emit Paused(msg.sender);
    }

    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
        emit Unpaused(msg.sender);
    }

    function _requireAttestor() internal view {
        _checkRole(ATTESTOR_ROLE, msg.sender);
    }

    function _requireVerifier() internal view {
        _checkRole(VERIFIER_ROLE, msg.sender);
    }
}
