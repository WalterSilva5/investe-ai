import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CreateAgentDto, UpdateAgentDto } from './agent.dto';
import { AgentsService } from './agents.service';

/**
 * Torneio de agentes PAPER: ranking, detalhe auditável e gestão de agentes.
 * A execução (run) e a evolução ficam com o runner, não expostas aqui.
 */
@ApiTags('prediction')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('prediction/agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  /** Ranking completo + campeão, geração atual e totais do torneio. */
  @Get()
  overview(@TenantId() tenantId: string) {
    return this.agents.overview(tenantId);
  }

  /** Exporta o ranking do laboratório (CSV ou JSON). */
  @Get('export/ranking')
  async exportRanking(
    @TenantId() tenantId: string,
    @Query('format') format: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.agents.exportRanking(tenantId, format);
    res.set({
      'Content-Type': file.mime,
      'Content-Disposition': `attachment; filename="${file.filename}"`,
    });
    return new StreamableFile(Buffer.from(file.content, 'utf8'));
  }

  /** Exporta uma estratégia com os dados de análise (CSV por seção ou JSON). */
  @Get(':id/export-data')
  async exportAgentData(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Query('section') section: string,
    @Query('format') format: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.agents.exportAgentData(tenantId, id, section, format);
    res.set({
      'Content-Type': file.mime,
      'Content-Disposition': `attachment; filename="${file.filename}"`,
    });
    return new StreamableFile(Buffer.from(file.content, 'utf8'));
  }

  /** Um agente com histórico de trades, curva de equity e decisões. */
  @Get(':id')
  detail(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.agents.detail(tenantId, id);
  }

  /** Cria um agente novo (preset pronto ou configuração livre). */
  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateAgentDto) {
    return this.agents.create(tenantId, dto);
  }

  /** Edita nome, status, tese ou configuração do agente. */
  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateAgentDto,
  ) {
    return this.agents.update(tenantId, id, dto);
  }

  /** Aposenta o agente (soft delete) preservando todo o histórico. */
  @Delete(':id')
  retire(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.agents.update(tenantId, id, { status: 'RETIRED' });
  }

  /**
   * Exporta a estratégia como perfil de agente em `/app/prompts`
   * (cria o perfil `lab-*` ou atualiza o candidato vigente).
   */
  @Post(':id/export')
  exportAsProfile(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { profileId?: string },
  ) {
    return this.agents.exportAsProfile(tenantId, id, body?.profileId);
  }
}
