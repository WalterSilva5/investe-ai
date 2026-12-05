import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { HealthModule } from './modules/health/health.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { AssetsModule } from './modules/assets/assets.module';
import { PortfoliosModule } from './modules/portfolios/portfolios.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { FixedIncomeModule } from './modules/fixed-income/fixed-income.module';
import { MarketModule } from './modules/market/market.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { ImportModule } from './modules/import/import.module';
import { ReportsModule } from './modules/reports/reports.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { MemoriesModule } from './modules/memories/memories.module';
import { AnalysisModule } from './modules/analysis/analysis.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { AdminModule } from './modules/admin/admin.module';
import { AiProviderModule } from './modules/ai-provider/ai-provider.module';
import { AiModule } from './modules/ai/ai.module';
import { InsightsModule } from './modules/insights/insights.module';
import { BankingModule } from './modules/banking/banking.module';
import { FinanceModule } from './modules/finance/finance.module';
import { DailyModule } from './modules/daily/daily.module';
import { OpportunitiesModule } from './modules/opportunities/opportunities.module';
import { BusinessModule } from './modules/business/business.module';
import { LearningModule } from './modules/learning/learning.module';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { ProfileModule } from './modules/profile/profile.module';
import { CurrencyModule } from './modules/currency/currency.module';
import { PromptsModule } from './modules/prompts/prompts.module';
import { PaperModule } from './modules/paper/paper.module';
import { PredictionModule } from './modules/prediction/prediction.module';
import { RagModule } from './modules/rag/rag.module';
import { TeachModule } from './modules/teach/teach.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { BackupModule } from './modules/backup/backup.module';
import { AuditModule } from './modules/audit/audit.module';

/**
 * Variante do AppModule usada pelo sidecar do desktop Tauri.
 *
 * O produto é o mesmo do wsi-invest-ai: carteira, mercado, análise, rotina,
 * mesa de previsões e aprendizado. A única diferença é não carregar o
 * AuthModule: no desktop o uso é pessoal e local (AUTH_ENABLED=false), então
 * o JwtAuthGuard libera a requisição e o TenantGuard resolve o usuário/tenant
 * `local` via LocalModeService, ambos do CommonModule.
 *
 * O restante da infra global é idêntico ao AppModule: env via ConfigModule,
 * cron (rotina diária, mesa de previsões, auto-melhoria), rate limit e
 * Prisma/Common como módulos globais.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    CommonModule,
    HealthModule,
    TenantsModule,
    AssetsModule,
    PortfoliosModule,
    TransactionsModule,
    FixedIncomeModule,
    MarketModule,
    AlertsModule,
    ImportModule,
    ReportsModule,
    DocumentsModule,
    MemoriesModule,
    AnalysisModule,
    SchedulerModule,
    AdminModule,
    AiProviderModule,
    AiModule,
    InsightsModule,
    BankingModule,
    FinanceModule,
    DailyModule,
    OpportunitiesModule,
    BusinessModule,
    LearningModule,
    DiscoveryModule,
    PromptsModule,
    PaperModule,
    PredictionModule,
    ProfileModule,
    CurrencyModule,
    TeachModule,
    NotificationsModule,
    BackupModule,
    AuditModule,
    RagModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppLiteModule {}
