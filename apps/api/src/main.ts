import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Module, Controller, Get, ValidationPipe } from '@nestjs/common';
import { HspMcpClient } from './hsp/hsp-mcp-client.js';
import { DiscoveryService } from './discovery/discovery.service.js';
import { ReputationScorer } from './reputation/reputation.scorer.js';
import { AgreementService } from './agreements/agreement.service.js';
import { EvidenceService } from './evidence/evidence.service.js';
import { VerificationService } from './verification/verification.service.js';
import { RiskGuardian } from './risk/risk-guardian.js';
import { ReputationController, AnchorsController } from './controllers/trust.controllers.js';
import {
  MissionsController,
  DiscoveryController,
  OffersController,
  EvidenceController,
  VerificationController,
} from './controllers/commerce.controllers.js';

import { InMemoryStorage as EvidenceStorageDefault } from './evidence/evidence.service.js';
import { InMemoryRegistryStore } from './registry/registry.store.js';
import { PostgresRegistryStore } from './registry/postgres-registry.store.js';

/** Registered agent providers + reputation events (registry module source). */
const registry = { providers: (): readonly unknown[] => [], events: (): readonly unknown[] => [] };

@Controller('health')
class HealthController {
  @Get()
  health() {
    return { status: 'ok', service: 'pactweave-api', version: '0.1.0' };
  }

  @Get('hsp')
  async hsp() {
    // Tool availability probe — integration_health source of truth for HSP.
    try {
      const tools = await this.client.initialize();
      const missing = ['finalize_payment'].filter((t) => !tools.has(t));
      return { status: missing.length === 0 ? 'healthy' : 'degraded', missing };
    } catch {
      return { status: 'unavailable' };
    }
  }

  constructor(private readonly client: HspMcpClient) {}
}

@Module({
  controllers: [HealthController, MissionsController, DiscoveryController, OffersController, EvidenceController, VerificationController, ReputationController, AnchorsController],
  providers: [
    DiscoveryService,
    AgreementService,
    ReputationScorer,
    EvidenceService,
    { provide: 'OBJECT_STORAGE', useValue: new EvidenceStorageDefault() },
    VerificationService,
    {
      provide: 'REGISTRY_SOURCE',
      useValue: registry,
    },
    {
      provide: 'REGISTRY_STORE',
      useValue: process.env.DATABASE_URL
        ? new PostgresRegistryStore(process.env.DATABASE_URL)
        : new InMemoryRegistryStore(),
    },
    {
      provide: 'TESTNET_ONLY_MODE',
      useValue: process.env.PACTWEAVE_TESTNET_ONLY !== 'false',
    },
    RiskGuardian,
    {
      provide: HspMcpClient,
      useFactory: () =>
        new HspMcpClient({
          endpointUrl: process.env.HSP_MCP_ENDPOINT ?? 'https://mcp-qa.hashkeymerchant.com/',
          logger: { warn: (m) => console.warn(m), info: (m) => console.log(m) },
        }),
    },
  ],
})
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }));
  app.enableCors({ origin: process.env.WEB_ORIGIN?.split(',') ?? ['http://localhost:3000'] });
  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`pactweave-api listening on :${port}`);
}

bootstrap();
