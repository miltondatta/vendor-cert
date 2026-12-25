import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrderBuyerType } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { InvoicesService } from './invoices.service';

/** Brief §16 — a candidate's own invoices. */
@ApiTags('candidate-invoices')
@Controller()
@CandidateScope()
@RequirePermission('candidate.purchase.manage')
export class CandidateInvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get('invoices/:invoiceId')
  @ApiOperation({ summary: "One of the caller's own invoices." })
  getById(@CurrentUser() user: AuthenticatedUser, @Param('invoiceId') invoiceId: string) {
    return this.invoices.getForBuyer(invoiceId, {
      buyerType: OrderBuyerType.candidate,
      buyerId: user.id,
    });
  }
}

/** Brief §16, corporate side. */
@ApiTags('corporate-invoices')
@Controller('corporate/:corporateId/invoices')
@RequirePermission('corp.fin.view')
export class CorporateInvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get(':invoiceId')
  @ApiOperation({ summary: "One of this corporate account's own invoices." })
  getById(@Param('corporateId') corporateId: string, @Param('invoiceId') invoiceId: string) {
    return this.invoices.getForBuyer(invoiceId, {
      buyerType: OrderBuyerType.corporate,
      buyerId: corporateId,
    });
  }
}

/** Brief §16, platform side. */
@ApiTags('invoices-admin')
@Controller('platform-admin/invoices')
@AllowCrossTenant()
@RequirePermission('financial.view')
export class PlatformInvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get(':invoiceId')
  @ApiOperation({ summary: 'Invoice detail, any buyer.' })
  getById(@Param('invoiceId') invoiceId: string) {
    return this.invoices.getByIdAdmin(invoiceId);
  }
}
