import { BadGatewayException, Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AuditService } from '../audit/audit.service';
import { LogoutDto } from './dto/logout.dto';

/**
 * This API never issues or stores credentials — Keycloak does (Milestone
 * 03 §5). Logout is a thin, authenticated proxy to Keycloak's own
 * end-session endpoint so a client never needs Keycloak's client secret
 * itself; the secret stays server-side.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  @Post('logout')
  @HttpCode(204)
  @SensitiveWrite()
  @ApiOperation({ summary: "End the caller's session at the identity provider." })
  async logout(@Body() dto: LogoutDto, @CurrentUser() user: AuthenticatedUser): Promise<void> {
    const issuer = this.config.get<string>('auth.issuer');
    // The refresh token the browser holds was issued to the public,
    // PKCE-only web client, never to this API's own confidential client —
    // Keycloak's end-session endpoint rejects a refresh token revoked
    // through any other client ("Token client and authorized client
    // don't match"). A public client has no secret to send.
    const webClientId = this.config.get<string>('keycloak.webClientId');
    if (!issuer || !webClientId) {
      throw new BadGatewayException('Identity provider is not configured.');
    }

    const response = await fetch(`${issuer}/protocol/openid-connect/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: webClientId,
        refresh_token: dto.refreshToken,
      }),
    });

    if (!response.ok) {
      throw new BadGatewayException('Identity provider rejected the logout request.');
    }

    await this.audit.record({ actorUserId: user.id, action: 'auth.logout' });
  }
}
