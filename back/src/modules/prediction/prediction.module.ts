import { Module } from '@nestjs/common';
import { MarketModule } from '../market/market.module';
import { PolymarketService } from './polymarket.service';
import { PredictionController } from './prediction.controller';
import { DeskService } from './desk.service';
import { DeskController } from './desk.controller';
import { TuningService } from './tuning.service';
import { TuningController } from './tuning.controller';

/**
 * Mesa de previsões (paper) dos mercados Up/Down da Polymarket.
 * - PolymarketService: dados (Gamma + CLOB + Binance/CoinGecko) e modelo HAR+Student-t.
 * - DeskService: estratégia HFT direcional + hedge, inventário, carteira e settlement.
 * - TuningService: calibração (Brier/gap/edge) e auto-ajuste limitado da config.
 */
@Module({
  imports: [MarketModule],
  controllers: [PredictionController, DeskController, TuningController],
  providers: [PolymarketService, DeskService, TuningService],
  exports: [PolymarketService, DeskService, TuningService],
})
export class PredictionModule {}
