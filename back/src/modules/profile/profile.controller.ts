import { Body, Controller, Delete, Get, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { UpdateProfileDto } from './dto/profile.dto';
import { ProfileService } from './profile.service';

@ApiTags('profile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  get(@TenantId() tenantId: string) {
    return this.profile.get(tenantId);
  }

  @Put()
  upsert(@TenantId() tenantId: string, @Body() dto: UpdateProfileDto) {
    return this.profile.upsert(tenantId, dto);
  }

  @Delete()
  reset(@TenantId() tenantId: string) {
    return this.profile.reset(tenantId);
  }
}
