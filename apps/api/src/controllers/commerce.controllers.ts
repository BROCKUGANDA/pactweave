/**
 * REST controllers for the agent-commerce flow (Stages A–F endpoints).
 * Services are wired in AppModule; persistence adapters swap in when Postgres
 * is attached — controller contracts stay stable.
 */

import { Body, Controller, Get, Inject, NotFoundException, Param, Post, Query, UsePipes, ValidationPipe } from '@nestjs/common';
import { IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { DiscoveryService, DiscoveryQuery } from '../discovery/discovery.service.js';
import { AgreementService } from '../agreements/agreement.service.js';
import { EvidenceService } from '../evidence/evidence.service.js';
import { VerificationService } from '../verification/verification.service.js';
import { extractProposal, validateProposal, proposalToMission } from '../missions/mission-extractor.js';
import { RegistryStore, InMemoryRegistryStore } from '../registry/registry.store.js';

// Shared store (in-memory today; Postgres adapter swaps in via DI).
const defaultStore = new InMemoryRegistryStore();

export class MissionBody {
  @IsString() @MinLength(1) instruction!: string;
  @IsString() @MinLength(1) requesterId!: string;
}

@Controller('missions')
export class MissionsController {
  constructor(@Inject('REGISTRY_STORE') private readonly store: RegistryStore = defaultStore) {}

  @Post()
  async create(@Body() body: MissionBody) {
    const proposal = extractProposal(body.instruction);
    const v = validateProposal(proposal);
    if (!v.ok) return { status: 'needs_review', errors: v.errors, proposal };
    const mission = proposalToMission(proposal, body.requesterId, body.instruction);
    await this.store.createMission(mission);
    // The structured result is returned for user inspection/editing (Stage A).
    return { status: 'created', proposal, mission };
  }

  @Get()
  async list() {
    return this.store.listMissions();
  }

  @Get(':id')
  async get(@Param('id') id: string) {
    const m = await this.store.getMission(id);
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

export class OfferBody {
  @IsString() missionId!: string;
  @IsString() providerAgentId!: string;
  @IsString() priceRaw!: string;
  @IsString() denomination!: string;
  @IsString() receivingWallet!: string;
  @IsArray() deliverables!: string[];
  @IsArray() @IsOptional() acceptanceRequirements?: string[];
  @IsNumber() @Min(0) deadlineMs!: number;
  @IsNumber() @Min(0) expiresAtMs!: number;
  @IsString() supportedPaymentMethod!: string;
}

@Controller('offers')
export class OffersController {
  constructor(@Inject('REGISTRY_STORE') private readonly store: RegistryStore = defaultStore) {}

  @Post()
  async create(@Body() body: OfferBody) {
    const id = crypto.randomUUID();
    await this.store.addOffer(body.missionId, { id, version: 1, ...body, createdAt: new Date().toISOString() });
    return { status: 'recorded', id };
  }

  @Get('compare/:missionId')
  async compare(@Param('missionId') missionId: string) {
    const list = (await this.store.getOffers(missionId)) as { priceRaw: string; deadlineMs: number }[];
    if (list.length === 0) return { status: 'no_offers' };
    return {
      offers: list,
      lowestPrice: list.reduce((a, b) => (BigInt(b.priceRaw) < BigInt(a.priceRaw) ? b : a)).priceRaw,
      fastestDeadline: Math.min(...list.map((o) => o.deadlineMs)),
      warnings: [] as string[],
    };
  }
}

export class EvidenceBody {
  @IsString() agreementId!: string;
  @IsString() submittedByAgentId!: string;
  @IsString() mimeType!: string;
  @IsString() contentBase64!: string;
  @IsIn(['service_agent', 'third_party', 'manual_upload']) provenance!: 'service_agent' | 'third_party' | 'manual_upload';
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

export class VerificationBody {
  @IsString() verifierAgentId!: string;
  @IsString() agreementId!: string;
  @IsOptional() evidence?: unknown;
  @IsArray() @IsOptional() acceptanceCriteria?: string[];
  @IsArray() criteriaAssessment!: { criterion: string; satisfied: boolean; detail: string }[];
  @IsIn(['machine', 'independent_agent', 'human_reviewed']) source!: 'machine' | 'independent_agent' | 'human_reviewed';
}

@Controller('verification')
export class VerificationController {
  constructor(
    private readonly verification: VerificationService,
    private readonly agreements: AgreementService,
  ) {}

  @Post()
  async verify(@Body() body: VerificationBody) {
    // Resolve acceptance criteria from the stored agreement version when the
    // caller omits them; reject mismatches to prevent arbitrary criteria injection.
    let acceptanceCriteria: string[] | undefined = body.acceptanceCriteria ? [...body.acceptanceCriteria] : undefined;
    try {
      const stored = this.agreements.get(body.agreementId);
      if ((!Array.isArray(acceptanceCriteria) || acceptanceCriteria.length === 0) && stored) {
        acceptanceCriteria = [...stored.acceptanceCriteria];
      } else if (Array.isArray(acceptanceCriteria) && acceptanceCriteria.length > 0 && stored) {
        const same =
          acceptanceCriteria.length === stored.acceptanceCriteria.length &&
          acceptanceCriteria.every((c, i) => c === stored.acceptanceCriteria[i]);
        if (!same) {
          return { status: 'error', code: 'PW_HASH_MISMATCH', detail: 'acceptanceCriteria must match the accepted agreement version' };
        }
      }
    } catch {
      // agreement not found in store — fall through to caller-supplied criteria
    }
    if (!Array.isArray(acceptanceCriteria) || acceptanceCriteria.length === 0) {
      return { status: 'error', code: 'PW_INVALID_INPUT', detail: 'acceptanceCriteria from the accepted agreement version are required' };
    }
    try {
      const result = await this.verification.verify(body.verifierAgentId, {
        agreementId: body.agreementId,
        evidence: body.evidence as never,
        agreement: { deliverables: [], acceptanceCriteria },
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
