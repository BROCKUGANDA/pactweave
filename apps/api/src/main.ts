import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Module, Controller, Get } from '@nestjs/common';
import { HspMcpClient } from './hsp/hsp-mcp-client.js';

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
  controllers: [HealthController],
  providers: [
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
  app.enableCors({ origin: process.env.WEB_ORIGIN?.split(',') ?? ['http://localhost:3000'] });
  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`pactweave-api listening on :${port}`);
}

bootstrap();
