import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantId } from '../../common/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { MarketRow, PolymarketService } from './polymarket.service';

@ApiTags('prediction')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('prediction')
export class PredictionController {
  constructor(private readonly polymarket: PolymarketService) {}

  /**
   * Mercados Up/Down abertos (BTC/ETH/SOL/XRP, janelas de 5 e 15 minutos) com
   * fair value (HAR+Student-t), edge e status do livro.
   */
  @Get('markets')
  markets(
    @TenantId() _tenantId: string,
    @Query('asset') asset?: string,
    @Query('window') window?: string,
  ): Promise<MarketRow[]> {
    return this.polymarket.upDownMarkets(asset, window);
  }

  /** Um mercado pelo slug, com o livro cru dos dois outcomes. */
  @Get('market/:slug')
  market(@TenantId() _tenantId: string, @Param('slug') slug: string) {
    return this.polymarket.marketDetail(slug);
  }
}
