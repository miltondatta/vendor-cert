import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { MyOrganizationsController } from './my-organizations.controller';
import { OrganizationMailer } from './organization-mailer.service';
import { OrganizationMembersService } from './organization-members.service';
import { OwnershipTransfersService } from './ownership-transfers.service';
import { AcademyTeamController, CorporateTeamController } from './team.controllers';

/** Members, invitations and ownership of Academies and Corporates (User Management Milestone 06). */
@Module({
  imports: [IdentityModule, SubscriptionsModule, NotificationsModule],
  controllers: [AcademyTeamController, CorporateTeamController, MyOrganizationsController],
  providers: [OrganizationMembersService, OwnershipTransfersService, OrganizationMailer],
})
export class OrganizationMembersModule {}
