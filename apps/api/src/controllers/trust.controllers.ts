/**
 * Reputation + anchors read endpoints (Phase 4/5 surface). Data comes from the
 * reputation scorer over verifiable events and the anchoring worker queue.
 */

import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ReputationScorer } from '../reputation/reputation.scorer.js';
import { AnchorEntry } from '../chain/anchoring.worker.js';
import { ReputationEvent } from '@pactweave/shared';
import { RegistryStore } from '../registry/registry.store.js';

@Controller('reputation')
export class ReputationController {
  constructor(private readonly scorer: ReputationScorer) {}

  @Get('agents/:agentId')
  agent(@Param('agentId') agentId: string) {
    // Event source is the registry store (Postgres adapter when wired).
    const events: readonly ReputationEvent[] = [];
    return this.scorer.score(events);
  }
}

@Controller('anchors')
export class AnchorsController {
  constructor(@Inject('REGISTRY_STORE') private readonly store: RegistryStore) {}

  @Get()
  async list() {
    const anchors = await this.store.listAnchors();
    return anchors.map((a) => {
      const entry = a as AnchorEntry;
      return {
        entity_type: entry.record.entityType,
        entity_id: entry.record.entityId,
        ...(entry.txHash ? { tx_hash: entry.txHash } : {}),
        status: entry.status,
      };
    });
  }
}
