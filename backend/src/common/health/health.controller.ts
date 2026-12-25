import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { Public } from '../../auth/decorators/public.decorator';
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
}
