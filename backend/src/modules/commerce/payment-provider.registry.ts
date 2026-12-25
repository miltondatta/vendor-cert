import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaymentProvider } from './payment-provider.interface';
import { ManualPaymentProvider } from './payment-providers/manual-payment.provider';
import { MockPaymentProvider } from './payment-providers/mock-payment.provider';

/**
 * Brief §7 "do not hardcode a payment provider into commerce business
 * logic" — `PaymentsService` asks this registry for a provider by name; it
 * never imports a concrete provider class itself. Adding a real gateway
 * later (once credentials/configuration exist) means implementing
 * `PaymentProvider` and registering it here — no change to any business
 * logic that already calls `get(name)`.
 */
@Injectable()
export class PaymentProviderRegistry {
  private readonly providers: Map<string, PaymentProvider>;

  constructor(manual: ManualPaymentProvider, mock: MockPaymentProvider) {
    this.providers = new Map<string, PaymentProvider>([
      [manual.name, manual],
      [mock.name, mock],
    ]);
  }

  get(name?: string): PaymentProvider {
    const resolved = name ?? 'manual';
    const provider = this.providers.get(resolved);
    if (!provider) {
      throw new BadRequestException(
        `Unknown payment provider "${resolved}". Configured providers: ${[...this.providers.keys()].join(', ')}.`,
      );
    }
    return provider;
  }
}
