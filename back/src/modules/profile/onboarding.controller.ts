import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { UpdateProfileDto } from './dto/profile.dto';
import { ProfileService } from './profile.service';

/**
 * Alias do perfil para o wizard de onboarding do front (/app/onboarding).
 * Mesmos dados do GET/PUT /profile, mais o POST /complete do passo 3.
 */
@ApiTags('onboarding')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  status(@TenantId() tenantId: string) {
    return this.profile.get(tenantId);
  }

  @Put()
  save(@TenantId() tenantId: string, @Body() dto: UpdateProfileDto) {
    return this.profile.upsert(tenantId, dto);
  }

  @Post('complete')
  complete(@TenantId() tenantId: string) {
    return this.profile.complete(tenantId);
  }
}
