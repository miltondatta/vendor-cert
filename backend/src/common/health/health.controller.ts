import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { Public } from '../../auth/decorators/public.decorator';
import { MetricsService } from './metrics.service';
import { PrismaHealthIndicator } from './prisma-health.indicator';
import { RedisHealthIndicator } from './redis-health.indicator';

@ApiTags('health')
@Controller()
@Public()
export class HealthController {
  constructor(
    private readonly healthCheckService: HealthCheckService,
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly redisIndicator: RedisHealthIndicator,
    private readonly metricsService: MetricsService,
  ) {}

  /**
   * Liveness: "is the process up". Never checks dependencies — a dependency
   * outage must not make the orchestrator kill/restart a healthy process.
   */
  @Get('health')
  @ApiOperation({ summary: 'Liveness probe — process is up. No dependency checks.' })
  health(): { status: 'ok'; timestamp: string } {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  /**
   * Readiness: "can this instance serve traffic right now". Checks every
   * hard dependency so an orchestrator can hold back traffic during a
   * database/cache outage instead of serving errors.
   */
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe — verifies PostgreSQL and Redis connectivity.' })
  @HealthCheck()
  ready() {
    return this.healthCheckService.check([
      () => this.prismaIndicator.check('postgres'),
      () => this.redisIndicator.check('redis'),
    ]);
  }

  /**
   * Prometheus-format scrape endpoint. Public like `/health`/`/ready` —
   * only default Node.js process/event-loop metrics are exposed, nothing
   * tenant- or user-specific. In a deployment with a network perimeter,
   * restrict this path at the reverse proxy/firewall to the monitoring
   * network rather than the public internet; that topology is not this
   * repository's to invent.
   *
   * Uses `@Res()` (non-passthrough) to write the raw exposition-format
   * body directly — the platform's global `ResponseInterceptor` would
   * otherwise wrap it in the standard `{ success, data, meta }` JSON
   * envelope, which Prometheus's scraper cannot parse.
   */
  @Get('metrics')
  @ApiOperation({ summary: 'Prometheus-format process metrics.' })
  async metrics(@Res() res: Response): Promise<void> {
    const body = await this.metricsService.metrics();
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8').send(body);
  }
}
