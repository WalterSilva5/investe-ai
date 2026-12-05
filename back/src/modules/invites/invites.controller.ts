import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { CreateInviteDto } from './dto/create-invite.dto';
import { InvitesService } from './invites.service';

@ApiTags('invites')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Get()
  @UseGuards(TenantGuard)
  list(@TenantId() tenantId: string, @Req() req: any) {
    return this.invites.list(tenantId, req.tenantRole);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(TenantGuard)
  create(@TenantId() tenantId: string, @Req() req: any, @Body() dto: CreateInviteDto) {
    return this.invites.create(
      tenantId,
      req.tenantRole,
      req.user.userId,
      dto.email,
      dto.role || 'MEMBER',
    );
  }

  @Delete(':id')
  @UseGuards(TenantGuard)
  revoke(@TenantId() tenantId: string, @Req() req: any, @Param('id') id: string) {
    return this.invites.revoke(tenantId, req.tenantRole, id);
  }

  /**
   * Aceite: só exige login. O tenant de destino vem do próprio convite
   * (o e-mail logado precisa conferir com o convidado).
   */
  @Post('accept')
  accept(@Req() req: any, @Body() dto: AcceptInviteDto) {
    return this.invites.accept(req.user.userId, req.user.email, dto.token);
  }
}
