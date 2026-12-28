import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import {
  type ProvisioningState,
  UserProvisioningService,
} from '../identity/user-provisioning.service';
import { CreatePlatformUserDto } from './dto/create-platform-user.dto';

/** Creating platform staff accounts. Which role the caller may give is decided in the service. */
@ApiTags('platform-admin-users')
@Controller('platform-admin')
@RequirePermission('user.create')
export class UserProvisioningController {
  constructor(private readonly provisioning: UserProvisioningService) {}

  @Post('users')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Create a platform user. 201: ready and the setup email is sent. 202: recorded, but Keycloak or the email still has to be retried.',
  })
  async create(
    @Body() dto: CreatePlatformUserDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    return answer(await this.provisioning.create(actor.id, dto), HttpStatus.CREATED, response);
  }

  @Get('user-provisioning')
  @ApiOperation({ summary: 'Accounts whose creation has not finished.' })
  unfinished() {
    return this.provisioning.unfinished();
  }

  @Get('users/:userId/provisioning')
  @ApiOperation({ summary: 'How far the creation of an account has come.' })
  state(@Param('userId') userId: string) {
    return this.provisioning.state(userId);
  }

  @Post('users/:userId/provisioning/retry')
  @HttpCode(200)
  @SensitiveWrite()
  @ApiOperation({ summary: 'Continue now, or send a new setup link. 202 when still unfinished.' })
  async retry(
    @Param('userId') userId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    return answer(await this.provisioning.retry(actor.id, userId), HttpStatus.OK, response);
  }
}

/** Only a finished job gets the success status. */
function answer(state: ProvisioningState, done: HttpStatus, response: Response): ProvisioningState {
  if (state.status === 'cancelled') {
    throw new ConflictException(
      'Someone registered this address while the account was being created, so the role was not given. Ask the person to sign in, then assign the role to their existing account.',
    );
  }
  response.status(state.status === 'completed' ? done : HttpStatus.ACCEPTED);
  return state;
}
