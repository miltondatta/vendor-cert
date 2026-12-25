import { Injectable, OnModuleInit } from '@nestjs/common';
import { collectDefaultMetrics, Registry } from 'prom-client';

/**
 * Milestone 15 Part D §21 — a real, self-hosted Prometheus-compatible
 * metrics registry (default Node.js process/event-loop metrics only; no
 * custom business counters are invented here, since none were requested
 * by name in the brief — a future milestone can add `Counter`/`Histogram`
 * instances against this same `registry` without touching the endpoint).
 */
@Injectable()
export class MetricsService implements OnModuleInit {
  readonly registry = new Registry();

  onModuleInit(): void {
    collectDefaultMetrics({ register: this.registry });
  }

  async metrics(): Promise<string> {
    return this.registry.metrics();
  }
}
