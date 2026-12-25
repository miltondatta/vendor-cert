import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../../auth/decorators/public.decorator';
import { WebhooksService } from './webhooks.service';

/**
 * Brief §7/§8. `@Public()` — a gateway cannot authenticate as any platform
 * user, so this route is reachable without a bearer token; every actual
 * trust decision happens inside `WebhooksService.process` (signature
 * verification first, before anything else is read from the payload).
 * `rawBody` (not the framework-parsed JSON body) is what gets signature
 * checked — re-serializing a parsed object can reorder keys/whitespace
 * and break an HMAC that was computed over the exact bytes sent; `main.ts`
 * is configured to preserve `req.rawBody` for this reason (see
 * MILESTONE_12_REPORT.md §4).
 */
@Controller('commerce/webhooks')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post(':provider')
  @Public()
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async handle(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() parsedBody: unknown,
  ) {
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(parsedBody ?? {}));
    await this.webhooks.process(provider, headers, rawBody);
    return { received: true };
  }
}
