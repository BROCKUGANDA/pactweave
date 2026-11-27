/**
 * REST controllers for the agent-commerce flow (Stages A–F endpoints).
 * Services are wired in AppModule; persistence adapters swap in when Postgres
 * is attached — controller contracts stay stable.
 */

import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { DiscoveryService, DiscoveryQuery } from '../discovery/discovery.service.js';
import { AgreementService } from '../agreements/agreement.service.js';
import { EvidenceService } from '../evidence/evidence.service.js';
import { VerificationService } from '../verification/verification.service.js';
import { extractProposal, validateProposal, proposalToMission } from '../missions/mission-extractor.js';

// ---- in-memory registries until Postgres adapter is attached ----
const missions: Record<string, unknown> = {};
const offers: Record<string, unknown[]> = {};

interface MissionBody {
  instruction: string;
  requesterId: string;
}

@Controller('missions')
export class MissionsController {
  @Post()
  create(@Body() body: MissionBody) {
    const proposal = extractProposal(body.instruction);
    const v = validateProposal(proposal);
    if (!v.ok) return { status: 'needs_review', errors: v.errors, proposal };
    const mission = proposalToMission(proposal, body.requesterId, body.instruction);
    missions[mission.id] = mission;
    // The structured result is returned for user inspection/editing (Stage A).
    return { status: 'created', proposal, mission };
  }

  @Get()
  list() {
    return Object.values(missions);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    const m = missions[id];
    if (!m) throw new NotFoundException('PW_NOT_FOUND: mission does not exist');
    return m;
  }
}

@Controller('discovery')
export class DiscoveryController {
  constructor(
    private readonly discovery: DiscoveryService,
    // providers + reputation events are injected from the registry module
    @Inject('REGISTRY_SOURCE') private readonly registry: { providers: () => readonly unknown[]; events: () => readonly unknown[] },
  ) {}

  @Get('search')
  search(@Query('service') service?: string, @Query('network') network?: string, @Query('asset') asset?: string) {
    const q: DiscoveryQuery = {
      ...(service ? { service } : {}),
      ...(network ? { network } : {}),
      ...(asset ? { asset } : {}),
    };
    return this.discovery.search(
      q,
      this.registry.providers() as Parameters<DiscoveryService['search']>[1],
      this.registry.events() as Parameters<DiscoveryService['search']>[2],
    );
  }
}

interface OfferBody {
  missionId: string;
  providerAgentId: string;
  priceRaw: string;
  denomination: string;
  receivingWallet: string;
  deliverables: string[];
  acceptanceRequirements: string[];
  deadlineMs: number;
  expiresAtMs: number;
  supportedPaymentMethod: string;
}

@Controller('offers')
export class OffersController {
  @Post()
  create(@Body() body: OfferBody) {
    // Structured offer with all required fields (Stage C) — schema-checked.
    const required: (keyof OfferBody)[] = [
      'missionId', 'providerAgentId', 'priceRaw', 'denomination', 'receivingWallet',
      'deliverables', 'deadlineMs', 'expiresAtMs', 'supportedPaymentMethod',
    ];
    const missing = required.filter((k) => body[k] === undefined);
    if (missing.length > 0) return { status: 'invalid', missing };
    const id = crypto.randomUUID();
    (offers[body.missionId] ??= []).push({ id, version: 1, ...body, createdAt: new Date().toISOString() });
    return { status: 'recorded', id };
  }

  @Get('compare/:missionId')
  compare(@Param('missionId') missionId: string) {
    const list = (offers[missionId] ?? []) as { priceRaw: string; deadlineMs: number }[];
    if (list.length === 0) return { status: 'no_offers' };
    return {
      offers: list,
      lowestPrice: list.reduce((a, b) => (BigInt(b.priceRaw) < BigInt(a.priceRaw) ? b : a)).priceRaw,
      fastestDeadline: Math.min(...list.map((o) => o.deadlineMs)),
      warnings: [] as string[],
    };
  }
}

interface EvidenceBody {
  agreementId: string;
  submittedByAgentId: string;
  mimeType: string;
  /** Base64 deliverable bytes. */
  contentBase64: string;
  provenance: 'service_agent' | 'third_party' | 'manual_upload';
}

@Controller('evidence')
export class EvidenceController {
  constructor(private readonly evidence: EvidenceService) {}

  @Post()
  async submit(@Body() body: EvidenceBody) {
    const bytes = new Uint8Array(Buffer.from(body.contentBase64, 'base64'));
    const obj = await this.evidence.submit({
      agreementId: body.agreementId,
      submittedByAgentId: body.submittedByAgentId,
      mimeType: body.mimeType,
      bytes,
      provenance: body.provenance,
    });
    return { status: 'committed', evidence: obj };
  }
}

interface VerificationBody {
  verifierAgentId: string;
  agreementId: string;
  evidence: unknown; // EvidenceObject (as committed)
  /** Acceptance criteria from the accepted agreement version — required. */
  acceptanceCriteria: string[];
  criteriaAssessment: { criterion: string; satisfied: boolean; detail: string }[];
  source: 'machine' | 'independent_agent' | 'human_reviewed';
}

@Controller('verification')
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Post()
  async verify(@Body() body: VerificationBody) {
    if (!Array.isArray(body.acceptanceCriteria) || body.acceptanceCriteria.length === 0) {
      return { status: 'error', code: 'PW_INVALID_INPUT', detail: 'acceptanceCriteria from the accepted agreement version are required' };
    }
    try {
      const result = await this.verification.verify(body.verifierAgentId, {
        agreementId: body.agreementId,
        evidence: body.evidence as never,
        agreement: { deliverables: [], acceptanceCriteria: body.acceptanceCriteria },
        criteriaAssessment: body.criteriaAssessment,
        source: body.source,
      });
      return { status: result.outcome, result };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { status: 'error', code: msg.startsWith('PW_') ? msg.slice(0, msg.indexOf(':')) : 'PW_INTERNAL', detail: msg };
    }
  }
}
