import { BadRequestException } from '@nestjs/common';
import { BankingService } from './banking.service';
import { brokerRowsToCashLegs, parseBrokerageText } from './brokerage-parse';

describe('BankingService', () => {
  const prisma = {
    bankStatement: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    bankTransaction: {
      createMany: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    transaction: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  let service: BankingService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BankingService(prisma as never);
    prisma.bankStatement.create.mockResolvedValue({
      id: 'stmt1',
      name: 'x',
      source: 'OFX',
      periodStart: null,
      periodEnd: null,
    });
    prisma.bankTransaction.createMany.mockResolvedValue({ count: 3 });
  });

  it('parseia OFX (SGML) com valores, datas e vírgula decimal', async () => {
    const ofx =
      '<OFX><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261005<TRNAMT>5000.00<MEMO>SALARIO</STMTTRN>' +
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261006<TRNAMT>-342,90<MEMO>MERCADO</STMTTRN></OFX>';

    const result = await service.import('tenant1', { name: 'nubank', format: 'OFX', content: ofx });

    expect(result.imported).toBe(2);
    const data = prisma.bankTransaction.createMany.mock.calls[0][0].data;
    expect(data[0]).toMatchObject({ description: 'SALARIO', amount: 5000, type: 'INCOME' });
    expect(data[1]).toMatchObject({ description: 'MERCADO', amount: -342.9, type: 'EXPENSE' });
  });

  it('parseia CSV com cabeçalho', async () => {
    const csv = 'data,descricao,valor\n2026-10-01,Salário,5000\n2026-10-02,Aluguel,-1200.50';

    const result = await service.import('tenant1', { name: 'conta', format: 'CSV', content: csv });

    expect(result.imported).toBe(2);
    const data = prisma.bankTransaction.createMany.mock.calls[0][0].data;
    expect(data[0]).toMatchObject({ description: 'Salário', amount: 5000, type: 'INCOME' });
    expect(data[1]).toMatchObject({ description: 'Aluguel', amount: -1200.5, type: 'EXPENSE' });
  });

  it('rejeita conteúdo sem transações', async () => {
    await expect(
      service.import('tenant1', { name: 'x', format: 'OFX', content: 'sem transacoes' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('concilia extrato com transação da carteira por valor e data', async () => {
    prisma.transaction.findMany.mockResolvedValue([
      { id: 't1', type: 'BUY', quantity: 100, price: 38.5, fees: 0, date: new Date('2026-10-01') },
    ]);
    prisma.bankTransaction.findMany.mockResolvedValue([
      { id: 'b1', amount: -3850, date: new Date('2026-10-02') },
    ]);
    prisma.bankTransaction.update.mockResolvedValue({ id: 'b1' });

    const result = await service.reconcile('tenant1');

    expect(result).toEqual({ matched: 1, unmatched: 0, total: 1 });
    expect(prisma.bankTransaction.update).toHaveBeenCalledWith({
      where: { id: 'b1' },
      data: expect.objectContaining({ portfolioTransactionId: 't1' }),
    });
  });

  it('não concilia automaticamente quando há ambiguidade (dois candidatos)', async () => {
    prisma.transaction.findMany.mockResolvedValue([
      { id: 't1', type: 'BUY', quantity: 100, price: 38.5, fees: 0, date: new Date('2026-10-01') },
      { id: 't2', type: 'BUY', quantity: 100, price: 38.5, fees: 0, date: new Date('2026-10-01') },
    ]);
    prisma.bankTransaction.findMany.mockResolvedValue([
      { id: 'b1', amount: -3850, date: new Date('2026-10-02'), description: 'COMPRA PETR4' },
    ]);

    const result = await service.reconcile('tenant1');

    expect(result).toEqual({ matched: 0, unmatched: 1, total: 1 });
    expect(prisma.bankTransaction.update).not.toHaveBeenCalled();
  });

  it('sugere candidato com status suggested e confirma vínculo manual', async () => {
    prisma.transaction.findMany.mockResolvedValue([
      {
        id: 't1',
        type: 'BUY',
        quantity: 100,
        price: 38.5,
        fees: 0,
        date: new Date('2026-10-01'),
        asset: { symbol: 'PETR4', name: 'Petrobras PN' },
      },
    ]);
    prisma.bankTransaction.findMany.mockResolvedValue([
      {
        id: 'b1',
        amount: -3850,
        date: new Date('2026-10-02'),
        description: 'COMPRA PETR4 100x',
        category: 'Investimentos',
      },
    ]);

    const suggestions = await service.suggestions('tenant1');

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].status).toBe('suggested');
    expect(suggestions[0].candidates[0]).toMatchObject({ transactionId: 't1', symbol: 'PETR4' });

    prisma.bankTransaction.findFirst.mockResolvedValue({ id: 'b1' });
    prisma.transaction.findFirst.mockResolvedValue({ id: 't1' });
    prisma.bankTransaction.update.mockResolvedValue({ id: 'b1' });

    await service.confirm('tenant1', 'b1', 't1');
    expect(prisma.bankTransaction.update).toHaveBeenCalledWith({
      where: { id: 'b1' },
      data: expect.objectContaining({ portfolioTransactionId: 't1' }),
    });
  });

  it('relata divergências: extrato sem vínculo x carteira sem contrapartida', async () => {
    prisma.bankTransaction.findMany.mockResolvedValue([
      { id: 'b1', date: new Date('2026-10-02'), description: 'PIX', amount: -100, category: 'Outros' },
    ]);
    prisma.transaction.findMany.mockResolvedValue([
      {
        id: 't1',
        type: 'BUY',
        quantity: 10,
        price: 30,
        fees: 0,
        date: new Date('2026-10-01'),
        asset: { symbol: 'PETR4', name: 'Petrobras' },
        bankTransactions: [],
      },
    ]);

    const report = await service.divergences('tenant1', 90);

    expect(report.bankUnmatched).toHaveLength(1);
    expect(report.portfolioOrphans).toHaveLength(1);
    expect(report.totals).toMatchObject({ bankUnmatchedCount: 1, portfolioOrphansCount: 1 });
  });
});

describe('parseBrokerageText (CEI/B3)', () => {
  it('parseia CEI com ponto-e-vírgula e cabeçalho em PT', () => {
    const csv = [
      'Data do Negócio;Tipo de Movimentação;Ativo;Quantidade;Preço;Valor Total',
      '05/10/2026;Compra;PETR4;100;38,50;3850,00',
      '06/10/2026;Venda;VALE3;50;72,10;3605,00',
      'Total;;;150;;7455,00',
    ].join('\n');

    const result = parseBrokerageText(csv);

    expect(result.kind).toBe('CEI');
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ symbol: 'PETR4', side: 'BUY', quantity: 100, price: 38.5 });
    expect(result.rows[1]).toMatchObject({ symbol: 'VALE3', side: 'SELL', quantity: 50, price: 72.1 });
  });

  it('parseia B3 com vírgula e infere preço pelo valor total', () => {
    const csv = [
      'Data,Entrada/Saída,Produto,Quantidade,Valor da Operação',
      '2026-10-05,Entrada,PETR4,100,3850.00',
      '2026-10-06,Saída,VALE3,50,3605.00',
    ].join('\n');

    const result = parseBrokerageText(csv);

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ symbol: 'PETR4', side: 'BUY', price: 38.5 });
    expect(result.rows[1]).toMatchObject({ symbol: 'VALE3', side: 'SELL', price: 72.1 });
  });

  it('gera pernas de caixa com sinal correto (compra negativa, venda positiva)', () => {
    const { rows } = parseBrokerageText(
      'Data;Tipo;Ativo;Quantidade;Preço\n05/10/2026;Compra;PETR4;100;38,50',
    );
    const legs = brokerRowsToCashLegs(rows);
    expect(legs[0]).toMatchObject({ amount: -3850, type: 'EXPENSE' });
  });

  it('importa CEI como extrato via BankingService', async () => {
    const csv = 'Data do Negócio;Tipo de Movimentação;Ativo;Quantidade;Preço\n05/10/2026;Compra;PETR4;100;38,50';
    const localPrisma = {
      bankStatement: { create: jest.fn().mockResolvedValue({ id: 's1' }) },
      bankTransaction: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const local = new BankingService(localPrisma as never);
    const result = await local.import('tenant1', { name: 'Corretora X', format: 'CEI', content: csv });
    expect(result.imported).toBe(1);
    const data = localPrisma.bankTransaction.createMany.mock.calls[0][0].data;
    expect(data[0]).toMatchObject({ amount: -3850, type: 'EXPENSE' });
  });
});
