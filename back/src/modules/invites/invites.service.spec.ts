import { ConfigService } from '@nestjs/config';
import { InvitesService } from './invites.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';

/** Regras do beta fechado: papéis, isolamento por tenant e aceite por e-mail. */
describe('InvitesService (beta fechado)', () => {
  const prisma = {
    membership: { findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
    invite: { findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    $transaction: jest.fn((ops: unknown[]) => Promise.resolve(ops)),
  } as unknown as PrismaService;
  const mail = { enabled: false, send: jest.fn(async () => ({ sent: false })) } as unknown as MailService;
  const config = { get: jest.fn(() => 'http://localhost:4200') } as unknown as ConfigService;
  const service = new InvitesService(prisma, mail, config);

  beforeEach(() => jest.clearAllMocks());

  it('VIEWER/MEMBER não gerenciam convites', async () => {
    await expect(service.list('t1', 'MEMBER')).rejects.toThrow('Apenas OWNER ou ADMIN');
    await expect(service.list('t1', 'VIEWER')).rejects.toThrow('Apenas OWNER ou ADMIN');
    await expect(service.list('t1', undefined)).rejects.toThrow('Apenas OWNER ou ADMIN');
  });

  it('ADMIN não promove a ADMIN (só OWNER convida ADMIN)', async () => {
    (prisma.membership.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.invite.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.invite.create as jest.Mock).mockImplementation(async (args: any) => ({
      id: 'inv1',
      ...args.data,
      acceptedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    }));
    await expect(
      service.create('t1', 'ADMIN', 'u1', 'novo@x.com', 'ADMIN'),
    ).rejects.toThrow('Sem permissão');
  });

  it('OWNER cria convite MEMBER isolado no tenant', async () => {
    (prisma.membership.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.invite.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.invite.create as jest.Mock).mockImplementation(async (args: any) => ({
      id: 'inv1',
      ...args.data,
      acceptedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    }));
    const { invite } = await service.create('tenant-A', 'OWNER', 'u1', 'Novo@X.com', 'MEMBER');
    expect(invite.tenantId).toBe('tenant-A');
    expect(invite.email).toBe('novo@x.com');
    expect(invite.role).toBe('MEMBER');
    expect(invite.status).toBe('pending');
    expect(prisma.invite.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tenantId: 'tenant-A', email: 'novo@x.com' }),
      }),
    );
  });

  it('aceite exige o mesmo e-mail do convite', async () => {
    (prisma.invite.findUnique as jest.Mock).mockResolvedValue({
      id: 'inv1',
      tenantId: 't1',
      email: 'convidado@x.com',
      role: 'MEMBER',
      acceptedAt: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    await expect(service.accept('u2', 'outro@x.com', 'tok')).rejects.toThrow('outro e-mail');
  });

  it('convite expirado/revogado não é aceito', async () => {
    (prisma.invite.findUnique as jest.Mock).mockResolvedValue({
      id: 'inv1',
      tenantId: 't1',
      email: 'a@x.com',
      role: 'MEMBER',
      acceptedAt: null,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
    });
    await expect(service.accept('u1', 'a@x.com', 'tok')).rejects.toThrow('inválido ou expirado');
  });
});
