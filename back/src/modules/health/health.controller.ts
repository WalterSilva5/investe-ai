import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LocalModeService } from '../../common/local-mode.service';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly localMode: LocalModeService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async check() {
    const open = this.localMode.isEnabled();

    const dbStarted = Date.now();
    let dbStatus = 'up';
    try {
      await this.prisma.$queryRawUnsafe('SELECT 1');
    } catch {
      dbStatus = 'down';
    }
    const dbLatencyMs = Date.now() - dbStarted;

    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    let aiUsageToday = { tokensIn: 0, tokensOut: 0, chats: 0 };
    try {
      const [aggregate, chats] = await Promise.all([
        this.prisma.aiUsage.aggregate({
          where: { createdAt: { gte: dayStart } },
          _sum: { tokensIn: true, tokensOut: true },
        }),
        this.prisma.auditEvent.count({
          where: { action: 'ai.chat', createdAt: { gte: dayStart } },
        }),
      ]);
      aiUsageToday = {
        tokensIn: aggregate._sum.tokensIn ?? 0,
        tokensOut: aggregate._sum.tokensOut ?? 0,
        chats,
      };
    } catch {
      // Banco indisponível: mantém zeros, sem mascarar o status do db.
    }

    return {
      status: dbStatus === 'up' ? 'ok' : 'degraded',
      service: 'wsi-invest-ai',
      timestamp: new Date().toISOString(),
      authEnabled: !open,
      localMode: open,
      uptimeSeconds: Math.floor(process.uptime()),
      db: { status: dbStatus, latencyMs: dbLatencyMs },
      cron: { enabled: process.env.ENABLE_CRON !== 'false' },
      aiUsageToday,
    };
  }
}
