/**
 * Reputation + anchors read endpoints (Phase 4/5 surface). Data comes from the
 * reputation scorer over verifiable events and the anchoring worker queue.
 */

import { Controller, Get, Param } from '@nestjs/common';
import { ReputationScorer } from '../reputation/reputation.scorer.js';
import { AnchorEntry } from '../chain/anchoring.worker.js';
import { ReputationEvent } from '@pactweave/shared';

// event sources — replaced by Postgres adapter when wired
const eventSource = { events: (_agentId: string): readonly ReputationEvent[] => [] };
const anchorQueue: AnchorEntry[] = [];

@Controller('reputation')
export class ReputationController {
  constructor(private readonly scorer: ReputationScorer) {}

  @Get('agents/:agentId')
  agent(@Param('agentId') agentId: string) {
    return this.scorer.score(eventSource.events(agentId));
  }
}

@Controller('anchors')
export class AnchorsController {
  @Get()
  list() {
    return anchorQueue.map((a) => ({
      entity_type: a.record.entityType,
      entity_id: a.record.entityId,
      ...(a.txHash ? { tx_hash: a.txHash } : {}),
      status: a.status,
    }));
  }
}
