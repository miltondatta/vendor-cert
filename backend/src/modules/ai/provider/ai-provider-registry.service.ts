import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiTaskType } from '@prisma/client';
import type { AiConfig } from '../../../common/config/configuration';
import type { AiProvider } from './ai-provider.interface';
import { AiProviderError } from './ai-provider.interface';
import { SimulatedAiProvider } from './simulated-ai-provider.service';

/**
 * Milestone 14 §4.2 — the one place "which provider/model for this task"
 * is resolved, from environment configuration (never hardcoded in a
 * business-logic module). Only `SimulatedAiProvider` is ever registered
 * (Decision 5); if `AI_PROVIDER` is ever set to anything else in `.env`,
 * resolution fails clearly rather than silently falling back to a live
 * call nobody approved.
 */
@Injectable()
export class AiProviderRegistry {
  private readonly providers = new Map<string, AiProvider>();

  constructor(
    private readonly config: ConfigService,
    simulated: SimulatedAiProvider,
  ) {
    this.providers.set(simulated.name, simulated);
  }

  resolve(taskType: AiTaskType): { provider: AiProvider; model: string } {
    const aiConfig = this.config.get<AiConfig>('ai')!;
    const provider = this.providers.get(aiConfig.provider);
    if (!provider) {
      throw new AiProviderError(
        `No AI provider named "${aiConfig.provider}" is registered.`,
        'provider_error',
        aiConfig.provider,
      );
    }
    if (!provider.supports(taskType)) {
      throw new AiProviderError(
        `Provider "${provider.name}" does not support task type "${taskType}".`,
        'unsupported_capability',
        provider.name,
      );
    }
    const model = aiConfig.models[taskType] ?? 'simulated-v1';
    return { provider, model };
  }

  /** Brief §3 — report configured provider/model/capabilities without ever exposing a credential (there is none to expose for the simulated provider). */
  describeStatus() {
    const aiConfig = this.config.get<AiConfig>('ai')!;
    const configured = this.providers.get(aiConfig.provider);
    return {
      configuredProvider: aiConfig.provider,
      isLive: false,
      registeredProviders: [...this.providers.keys()],
      capabilities: configured?.capabilities ?? [],
      modelsByTask: aiConfig.models,
      note: 'No live AI provider is configured in this deployment. All AI task types are served by the deterministic SimulatedAiProvider — no real LLM call is made, no credential is present.',
    };
  }
}
