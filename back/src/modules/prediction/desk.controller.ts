import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { DeskService } from './desk.service';

class PaperTradeDto {
  @IsIn(['BTC', 'ETH', 'SOL', 'XRP'])
  asset: 'BTC' | 'ETH' | 'SOL' | 'XRP';

  @IsIn(['5m', '15m'])
  window: '5m' | '15m';

  @IsIn(['UP', 'DOWN'])
  outcome: 'UP' | 'DOWN';

  @IsIn(['BUY', 'SELL'])
  side: 'BUY' | 'SELL';

  @IsInt()
  @Min(1)
  @Max(100_000)
  shares: number;
}

class RunStrategyDto {
  @IsIn(['BTC', 'ETH', 'SOL', 'XRP'])
  asset: 'BTC' | 'ETH' | 'SOL' | 'XRP';

  @IsIn(['5m', '15m'])
  window: '5m' | '15m';
}

@ApiTags('prediction')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('prediction')
export class DeskController {
  constructor(private readonly deskService: DeskService) {}

  /** Mesa completa: mercado, feed, carteira, inventário, payoff e fase. */
  @Get('desk')
  @ApiQuery({ name: 'asset', required: false, enum: ['BTC', 'ETH', 'SOL', 'XRP'] })
  @ApiQuery({ name: 'window', required: false, enum: ['5m', '15m'] })
  desk(
    @TenantId() tenantId: string,
    @Query('asset') asset?: string,
    @Query('window') window?: string,
  ) {
    return this.deskService.desk(tenantId, asset, window);
  }

  /** Feed de sinais (ring buffer em memória, sem chamada externa). */
  @Get('feed')
  @ApiQuery({ name: 'asset', required: false, enum: ['BTC', 'ETH', 'SOL', 'XRP'] })
  @ApiQuery({ name: 'window', required: false, enum: ['5m', '15m'] })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  feed(
    @TenantId() tenantId: string,
    @Query('asset') asset?: string,
    @Query('window') window?: string,
    @Query('limit') limit?: string,
  ) {
    return this.deskService.feed(tenantId, asset, window, Number(limit));
  }

  /** Executa uma ordem PAPER manual (fill simulado no livro real). */
  @Post('trade')
  trade(@TenantId() tenantId: string, @Body() dto: PaperTradeDto) {
    return this.deskService.trade(tenantId, dto);
  }

  /** Roda um ciclo do motor agora (ignora o gate de 5s; só EDGE_BUY executa). */
  @Post('strategy/run')
  run(@TenantId() tenantId: string, @Body() dto: RunStrategyDto) {
    return this.deskService.runStrategy(tenantId, dto.asset, dto.window);
  }
}
