import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

export type InviteRole = 'ADMIN' | 'MEMBER' | 'VIEWER';

const MANAGER_ROLES = new Set(['OWNER', 'ADMIN']);

/** Convites do beta fechado: só OWNER/ADMIN convidam, sempre isolado por tenant. */
@Injectable()
export class InvitesService {
  private readonly logger = new Logger(InvitesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  assertCanManage(role?: string) {
    if (!role || !MANAGER_ROLES.has(role)) {
      throw new ForbiddenException('Apenas OWNER ou ADMIN podem gerenciar convites.');
    }
  }

  assertCanAssign(callerRole: string | undefined, targetRole: InviteRole) {
    // OWNER pode atribuir qualquer papel (exceto OWNER via convite); ADMIN não promove a ADMIN.
    if (callerRole === 'OWNER') return;
    if (callerRole === 'ADMIN' && (targetRole === 'MEMBER' || targetRole === 'VIEWER')) return;
    throw new ForbiddenException('Sem permissão para atribuir este papel.');
  }

  async create(
    tenantId: string,
    callerRole: string | undefined,
    invitedById: string,
    email: string,
    role: InviteRole = 'MEMBER',
  ) {
    this.assertCanManage(callerRole);
    this.assertCanAssign(callerRole, role);

    const normalized = email.toLowerCase().trim();
    const existingMember = await this.prisma.membership.findFirst({
      where: { tenantId, user: { email: normalized } },
      include: { user: { select: { id: true } } },
    });
    if (existingMember) {
      throw new BadRequestException('Este e-mail já participa do workspace.');
    }
    const pending = await this.prisma.invite.findFirst({
      where: { tenantId, email: normalized, revokedAt: null, acceptedAt: null },
    });
    if (pending && pending.expiresAt > new Date()) {
      throw new BadRequestException('Já existe um convite pendente para este e-mail.');
    }

    const raw = randomBytes(32).toString('hex');
    const invite = await this.prisma.invite.create({
      data: {
        tenantId,
        email: normalized,
        role,
        tokenHash: this.hash(raw),
        expiresAt: new Date(Date.now() + 7 * 24 * 3_600_000),
        invitedById,
      },
    });

    const link = `${this.config.get('FRONTEND_URL') || 'http://localhost:4200'}/verify-invite?token=${raw}`;
    const result = await this.mail.send({
      to: normalized,
      subject: 'Convite para o wsi-invest-ai (beta fechado)',
      text: `Você foi convidado para o workspace. Acesse ${link} (expira em 7 dias).`,
    });
    // Dev/sem SMTP: loga o link em vez de enviar — nunca bloqueia o fluxo.
    if (!result.sent || process.env.NODE_ENV !== 'production') {
      this.logger.log(`Convite (${normalized}): ${link}`);
    }

    return { invite: this.publicInvite(invite), devToken: this.exposeRawToken() ? raw : undefined };
  }

  async list(tenantId: string, callerRole: string | undefined) {
    this.assertCanManage(callerRole);
    const invites = await this.prisma.invite.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return invites.map((i) => this.publicInvite(i));
  }

  async revoke(tenantId: string, callerRole: string | undefined, id: string) {
    this.assertCanManage(callerRole);
    const invite = await this.prisma.invite.findFirst({ where: { id, tenantId } });
    if (!invite) throw new NotFoundException('Convite não encontrado.');
    if (invite.acceptedAt) throw new BadRequestException('Convite já utilizado.');
    const updated = await this.prisma.invite.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    return this.publicInvite(updated);
  }

  /** Aceite: usuário logado cujo e-mail confere com o convidado ganha membership. */
  async accept(userId: string, userEmail: string, rawToken: string) {
    const stored = await this.prisma.invite.findUnique({
      where: { tokenHash: this.hash(rawToken.trim()) },
    });
    if (!stored || stored.revokedAt || stored.acceptedAt || stored.expiresAt < new Date()) {
      throw new BadRequestException('Convite inválido ou expirado.');
    }
    if (stored.email !== userEmail.toLowerCase().trim()) {
      throw new ForbiddenException('Este convite foi emitido para outro e-mail.');
    }
    const already = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId, tenantId: stored.tenantId } },
    });
    await this.prisma.$transaction([
      this.prisma.invite.update({ where: { id: stored.id }, data: { acceptedAt: new Date() } }),
      ...(already
        ? []
        : [
            this.prisma.membership.create({
              data: { userId, tenantId: stored.tenantId, role: stored.role },
            }),
          ]),
    ]);
    return { tenantId: stored.tenantId, role: stored.role };
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  /** Expõe o token bruto na resposta apenas fora de produção (dev/teste sem SMTP). */
  private exposeRawToken(): boolean {
    return process.env.NODE_ENV !== 'production' || !this.mail.enabled;
  }

  private publicInvite(invite: {
    id: string;
    tenantId: string;
    email: string;
    role: unknown;
    expiresAt: Date;
    acceptedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: invite.id,
      tenantId: invite.tenantId,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      acceptedAt: invite.acceptedAt,
      revokedAt: invite.revokedAt,
      createdAt: invite.createdAt,
      status: invite.acceptedAt
        ? 'accepted'
        : invite.revokedAt
          ? 'revoked'
          : invite.expiresAt < new Date()
            ? 'expired'
            : 'pending',
    };
  }
}
