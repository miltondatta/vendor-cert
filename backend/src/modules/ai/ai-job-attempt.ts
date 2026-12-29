import { UnrecoverableError, type Job } from 'bullmq';
import type { AiCallMetadata, AiCallResult, AiProvider } from './provider/ai-provider.interface';

/** Whether the queue will give up on this job if the current attempt fails. */
export function isFinalAttempt(job: Pick<Job, 'attemptsMade' | 'opts'>, error: unknown): boolean {
  if (error instanceof UnrecoverableError) return true;
  return (job.attemptsMade ?? 0) + 1 >= (job.opts?.attempts ?? 1);
}

/** Usage metadata for a job that ended before any provider was called. Never a provider's name. */
export const noProviderCall = (correlationId: string): AiCallMetadata => ({
  provider: 'none',
  model: 'none',
  tokensPrompt: null,
  tokensCompletion: null,
  durationMs: 0,
  correlationId,
});

/**
 * Remembers which provider was really called, so that a failed attempt is
 * recorded against that provider, and an attempt that never reached one is not.
 */
export class ProviderCall {
  private called?: AiCallMetadata;
  private startedAt = 0;

  constructor(private readonly correlationId: string) {}

  async run<T>(
    { provider, model }: { provider: AiProvider; model: string },
    call: (provider: AiProvider, model: string) => Promise<AiCallResult<T>>,
  ): Promise<AiCallResult<T>> {
    this.startedAt = Date.now();
    this.called = {
      ...noProviderCall(this.correlationId),
      provider: provider.name,
      model,
    };
    return call(provider, model);
  }

  get happened(): boolean {
    return this.called !== undefined;
  }

  /** For the usage record of a failed attempt. */
  failedMetadata(): AiCallMetadata {
    if (!this.called) return noProviderCall(this.correlationId);
    return { ...this.called, durationMs: Date.now() - this.startedAt };
  }
}
