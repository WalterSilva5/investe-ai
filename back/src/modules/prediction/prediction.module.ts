import { Module } from '@nestjs/common';
import { AiProviderModule } from '../ai-provider/ai-provider.module';
import { MarketModule } from '../market/market.module';
import { PolymarketService } from './polymarket.service';
import { PredictionController } from './prediction.controller';
import { DeskService } from './desk.service';
import { DeskController } from './desk.controller';
import { TuningService } from './tuning.service';
import { TuningController } from './tuning.controller';
import { AgentsService } from './agents.service';
import { AgentsController } from './agents.controller';
import { AgentsOpsController } from './agents-ops.controller';
import { AgentLlmService } from './agent-llm.service';
import { AgentRunnerService } from './agent-runner.service';
import { AgentEvolutionService } from './agent-evolution.service';
import { AgentTournamentService } from './agent-tournament.service';
import { AgentTournamentController } from './agent-tournament.controller';

/**
 * Mesa de previsões (paper) dos mercados Up/Down da Polymarket.
 * - PolymarketService: dados (Gamma + CLOB + Binance/CoinGecko) e modelo HAR+Student-t.
 * - DeskService: estratégia HFT direcional + hedge, inventário, carteira e settlement.
 * - TuningService: calibração (Brier/gap/edge) e auto-ajuste limitado da config.
 * - AgentsService/AgentRunnerService/AgentEvolutionService: torneio de agentes
 *   quant/LLM com carteira própria, ranking, snapshots e evolução.
 */
@Module({
  imports: [MarketModule, AiProviderModule],
  controllers: [
    PredictionController,
    DeskController,
    TuningController,
    AgentsController,
    AgentsOpsController,
    AgentTournamentController,
  ],
  providers: [
    PolymarketService,
    DeskService,
    TuningService,
    AgentsService,
    AgentLlmService,
    AgentRunnerService,
    AgentEvolutionService,
    AgentTournamentService,
  ],
  exports: [
    PolymarketService,
    DeskService,
    TuningService,
    AgentsService,
    AgentRunnerService,
    AgentEvolutionService,
    AgentTournamentService,
  ],
})
export class PredictionModule {}
