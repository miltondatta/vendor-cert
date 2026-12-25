import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { PaymentsService } from './payments.service';

/** Brief §7/§9 "Free Subscriptions"/§15 — administrative confirmation of an off-platform ("manual") payment. Never auto-triggered; the success URL is never proof of payment (brief §7). */
@ApiTags('payments-admin')
@Controller('platform-admin/payments')
@AllowCrossTenant()
@RequirePermission('financial.manage')
export class PaymentsAdminController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(':paymentTransactionId/confirm-manual')
  @ApiOperation({
    summary: 'Confirm a "manual" provider payment was actually received off-platform.',
  })
  confirmManual(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paymentTransactionId') paymentTransactionId: string,
  ) {
    return this.payments.confirmManualPayment(user.id, paymentTransactionId);
  }

  @Post(':paymentTransactionId/mark-failed')
  @ApiOperation({
    summary: 'Mark a payment attempt as failed (e.g. a manual payment that never arrived).',
  })
  markFailed(
    @Param('paymentTransactionId') paymentTransactionId: string,
    @Body() dto: { reason?: string },
  ) {
    return this.payments.confirmPayment(paymentTransactionId, {
      outcome: 'failed',
      rawProviderStatus: dto.reason ?? 'admin_marked_failed',
    });
  }
}
