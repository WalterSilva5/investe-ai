import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { TuningService } from './tuning.service';

@ApiTags('prediction')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('prediction')
export class TuningController {
  constructor(private readonly tuning: TuningService) {}

  /** Calibração medida na janela recente (Brier, gap, edges e faixas). */
  @Get('calibration')
  calibration(@TenantId() tenantId: string) {
    return this.tuning.calibration(tenantId);
  }

  /** Roda uma rodada manual de auto-ajuste e devolve config + mudanças. */
  @Post('tune')
  tune(@TenantId() tenantId: string) {
    return this.tuning.tune(tenantId, 'manual');
  }

  /** Config vigente do modelo + últimos eventos de tuning (auditoria). */
  @Get('model')
  model(@TenantId() tenantId: string) {
    return this.tuning.model(tenantId);
  }
}
