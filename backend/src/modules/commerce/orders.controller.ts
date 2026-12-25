import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrderBuyerType } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { OrdersService } from './orders.service';
import { PaymentsService } from './payments.service';

/**
 * Brief §6 — candidate self-checkout. `buyerType`/`buyerId` are always
 * fixed from the authenticated caller, never the request body (see
 * `CreateOrderDto`'s own header comment).
 */
@ApiTags('candidate-orders')
@Controller()
@CandidateScope()
@RequirePermission('candidate.purchase.manage')
export class CandidateOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  @Post('candidates/me/orders')
  @ApiOperation({ summary: 'Checkout: create an order for one or more products.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrderDto) {
    return this.orders.createOrder(
      user.id,
      { buyerType: OrderBuyerType.candidate, buyerId: user.id },
      dto,
    );
  }

  @Get('candidates/me/orders')
  @ApiOperation({ summary: "List the caller's own orders." })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListOrdersQueryDto) {
    return this.orders.listForBuyer(
      { buyerType: OrderBuyerType.candidate, buyerId: user.id },
      query,
    );
  }

  @Get('orders/:orderId')
  @ApiOperation({ summary: "One of the caller's own orders." })
  getById(@CurrentUser() user: AuthenticatedUser, @Param('orderId') orderId: string) {
    return this.orders.getForBuyer(orderId, {
      buyerType: OrderBuyerType.candidate,
      buyerId: user.id,
    });
  }

  @Post('orders/:orderId/cancel')
  @ApiOperation({ summary: "Cancel one of the caller's own not-yet-paid orders." })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId') orderId: string,
    @Body() dto: StatusReasonDto,
  ) {
    return this.orders.cancel(
      user.id,
      orderId,
      { buyerType: OrderBuyerType.candidate, buyerId: user.id },
      dto.reason,
    );
  }

  @Post('orders/:orderId/pay')
  @ApiOperation({ summary: "Create a payment attempt for one of the caller's own orders." })
  async pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId') orderId: string,
    @Body() dto: { provider?: string },
  ) {
    await this.orders.getForBuyer(orderId, {
      buyerType: OrderBuyerType.candidate,
      buyerId: user.id,
    });
    return this.payments.createPaymentAttempt(user.id, orderId, dto.provider);
  }
}

/** Brief §4/§6 — corporate bulk/subscription purchases, gated by `corp.buy` (already seeded in Milestone 03). */
@ApiTags('corporate-orders')
@Controller('corporate/:corporateId/orders')
export class CorporateOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  @Post()
  @RequirePermission('corp.buy')
  @ApiOperation({ summary: 'Checkout on behalf of this corporate account.' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('corporateId') corporateId: string,
    @Body() dto: CreateOrderDto,
  ) {
    return this.orders.createOrder(
      user.id,
      { buyerType: OrderBuyerType.corporate, buyerId: corporateId },
      dto,
    );
  }

  @Get()
  @RequirePermission('corp.fin.view')
  @ApiOperation({ summary: "This corporate account's own orders." })
  list(@Param('corporateId') corporateId: string, @Query() query: ListOrdersQueryDto) {
    return this.orders.listForBuyer(
      { buyerType: OrderBuyerType.corporate, buyerId: corporateId },
      query,
    );
  }

  @Get(':orderId')
  @RequirePermission('corp.fin.view')
  @ApiOperation({ summary: "One of this corporate account's own orders." })
  getById(@Param('corporateId') corporateId: string, @Param('orderId') orderId: string) {
    return this.orders.getForBuyer(orderId, {
      buyerType: OrderBuyerType.corporate,
      buyerId: corporateId,
    });
  }

  @Post(':orderId/pay')
  @RequirePermission('corp.buy')
  @ApiOperation({ summary: 'Create a payment attempt for this order.' })
  async pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('corporateId') corporateId: string,
    @Param('orderId') orderId: string,
    @Body() dto: { provider?: string },
  ) {
    await this.orders.getForBuyer(orderId, {
      buyerType: OrderBuyerType.corporate,
      buyerId: corporateId,
    });
    return this.payments.createPaymentAttempt(user.id, orderId, dto.provider);
  }
}

/** Brief §18 — Platform Finance Administrator, cross-tenant read of every order. */
@ApiTags('orders-admin')
@Controller('platform-admin/orders')
@AllowCrossTenant()
@RequirePermission('financial.view')
export class PlatformOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'List every order across every buyer.' })
  list(@Query() query: ListOrdersQueryDto & { buyerType?: OrderBuyerType }) {
    return this.orders.listAll(query);
  }

  @Get(':orderId')
  @ApiOperation({ summary: 'Order detail, any buyer.' })
  getById(@Param('orderId') orderId: string) {
    return this.orders.getByIdAdmin(orderId);
  }
}
