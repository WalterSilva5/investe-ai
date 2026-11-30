import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { AgentEvolutionService } from './agent-evolution.service';
import { AgentRunnerService } from './agent-runner.service';

class RunAgentsDto {
  @IsOptional()
  @IsString()
  agentId?: string;

  @IsOptional()
  @IsIn(['BTC', 'ETH', 'SOL', 'XRP'])
  asset?: 'BTC' | 'ETH' | 'SOL' | 'XRP';

  @IsOptional()
  @IsIn(['5m', '15m'])
  window?: '5m' | '15m';
}

/**
 * Operações do torneio: rodar um ciclo agora e evoluir sob demanda.
 * O ciclo automático roda em cron no AgentRunnerService.
 */
@ApiTags('prediction')
@ApiBearerAuth()
@Controller('prediction/agents')
@UseGuards(JwtAuthGuard, TenantGuard)
export class AgentsOpsController {
  constructor(
    private readonly runner: AgentRunnerService,
    private readonly evolution: AgentEvolutionService,
  ) {}

  @Post('run')
  run(@TenantId() tenantId: string, @Body() dto: RunAgentsDto) {
    return this.runner.run(tenantId, dto);
  }

  @Post('evolve')
  evolve(@TenantId() tenantId: string) {
    return this.evolution.run(tenantId, 'manual');
  }
}
