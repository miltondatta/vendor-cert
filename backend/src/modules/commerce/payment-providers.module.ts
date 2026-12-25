import { Module } from '@nestjs/common';
import { ManualPaymentProvider } from './payment-providers/manual-payment.provider';
import { MockPaymentProvider } from './payment-providers/mock-payment.provider';
import { PaymentProviderRegistry } from './payment-provider.registry';

/**
 * Split out of `CommerceModule` so `FinanceModule`'s `RefundsService` (which
 * needs `PaymentProviderRegistry` to initiate a provider-side refund) can
 * depend on it without creating an import cycle back through
 * `CommerceModule` — both `CommerceModule` and `FinanceModule` import this
 * one leaf module instead.
 */
@Module({
  providers: [PaymentProviderRegistry, ManualPaymentProvider, MockPaymentProvider],
  exports: [PaymentProviderRegistry],
})
export class PaymentProvidersModule {}
