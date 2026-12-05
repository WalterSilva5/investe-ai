import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditQueryDto } from './dto/audit-query.dto';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, query: AuditQueryDto) {
    const take = Math.min(query.take ?? 50, 200);
    const skip = query.skip ?? 0;
    const where: {
      tenantId: string;
      action?: { contains: string };
      createdAt?: { gte?: Date; lte?: Date };
    } = { tenantId };
    if (query.action) where.action = { contains: query.action };
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }

    const [total, events] = await Promise.all([
      this.prisma.auditEvent.count({ where }),
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        include: { user: { select: { email: true } } },
      }),
    ]);

    return {
      items: events.map((event) => ({
        id: event.id,
        action: event.action,
        entity: event.entity,
        entityId: event.entityId,
        userEmail: event.user?.email ?? null,
        createdAt: event.createdAt,
      })),
      total,
      take,
      skip,
    };
  }
}
