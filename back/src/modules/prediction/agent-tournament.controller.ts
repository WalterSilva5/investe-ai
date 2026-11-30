import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { AgentTournamentService } from './agent-tournament.service';

class StartTournamentDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(240)
  durationMin?: number;

  @IsOptional()
  @IsBoolean()
  autoLoop?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxGenerations?: number;
}

/**
 * Busca automática do torneio: começa, roda por N minutos e para sozinha ao
 * encontrar um agente promissor ou candidato a real.
 */
@ApiTags('prediction')
@ApiBearerAuth()
@Controller('prediction/tournament')
@UseGuards(JwtAuthGuard, TenantGuard)
export class AgentTournamentController {
  constructor(private readonly tournament: AgentTournamentService) {}

  @Get('session')
  state(@TenantId() tenantId: string) {
    return this.tournament.state(tenantId);
  }

  @Post('start')
  start(@TenantId() tenantId: string, @Body() dto: StartTournamentDto) {
    return this.tournament.start(tenantId, dto.durationMin ?? 60, {
      autoLoop: dto.autoLoop ?? false,
      maxGenerations: dto.maxGenerations ?? 1,
    });
  }

  @Post('stop')
  stop(@TenantId() tenantId: string) {
    return this.tournament.stop(tenantId);
  }
}
