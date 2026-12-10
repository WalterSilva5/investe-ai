import { buildDailyPlan } from './daily-plan';

describe('buildDailyPlan (plano do dia)', () => {
  const baseCash = { investable: 5000, monthlySurplus: 1500, runwayMonths: 8, hasPortfolio: true };
  const baseMacro = { selic: 13, ipcaAnnual: 4 };

  it('sem carteira: única prioridade alta é cadastrar', () => {
    const items = buildDailyPlan({
      opportunities: [],
      risks: null,
      cash: { ...baseCash, hasPortfolio: false },
      macro: baseMacro,
    });
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('carteira');
    expect(items[0].priority).toBe('alta');
  });

  it('oportunidade com ratio >= 1,5 vira item de observação (alta)', () => {
    const items = buildDailyPlan({
      opportunities: [{ symbol: 'PETR4', ratio: 2.1, winRate10: 62, source: 'Analista (padrão teste de suporte)' }],
      risks: null,
      cash: baseCash,
      macro: baseMacro,
    });
    const opportunity = items.find((i) => i.kind === 'oportunidade');
    expect(opportunity).toBeDefined();
    expect(opportunity!.priority).toBe('alta');
    expect(opportunity!.title).toContain('PETR4');
    expect(opportunity!.url).toContain('tracking');
  });

  it('oportunidade com ratio ruim NÃO entra no plano', () => {
    const items = buildDailyPlan({
      opportunities: [{ symbol: 'VALE3', ratio: 0.4, source: 'Analista' }],
      risks: null,
      cash: baseCash,
      macro: baseMacro,
    });
    expect(items.some((i) => i.kind === 'oportunidade')).toBe(false);
  });

  it('concentração >= 25% vira risco; >= 35% é alta', () => {
    const risks = {
      topSymbol: 'ITUB4',
      topWeightPct: 38,
      stressLossBrl: 12000,
      stressLossPct: 30,
      correlatedPair: null,
    };
    const items = buildDailyPlan({ opportunities: [], risks, cash: baseCash, macro: baseMacro });
    const concentration = items.find((i) => i.kind === 'concentracao');
    expect(concentration!.priority).toBe('alta');
    expect(concentration!.title).toContain('38');
  });

  it('par correlacionado >= 0,7 vira item de diversificação', () => {
    const risks = {
      topSymbol: 'ITUB4',
      topWeightPct: 10,
      stressLossBrl: 3000,
      stressLossPct: 30,
      correlatedPair: { a: 'PETR4', b: 'PRIO3', r: 0.82 },
    };
    const items = buildDailyPlan({ opportunities: [], risks, cash: baseCash, macro: baseMacro });
    expect(items.some((i) => i.kind === 'correlacao' && i.title.includes('r=0.82'))).toBe(true);
  });

  it('caixa com sobra gera aporte do dia; sem sobra vira gestão', () => {
    const withCash = buildDailyPlan({ opportunities: [], risks: null, cash: baseCash, macro: baseMacro });
    expect(withCash.some((i) => i.kind === 'aporte' && i.title.includes('1.500'))).toBe(true);

    const noCash = buildDailyPlan({
      opportunities: [],
      risks: null,
      cash: { investable: 0, monthlySurplus: 0, runwayMonths: 8, hasPortfolio: true },
      macro: baseMacro,
    });
    expect(noCash.some((i) => i.kind === 'reserva' && i.title.includes('Sem caixa'))).toBe(true);
  });

  it('runway < 6 meses vira prioridade alta de reserva', () => {
    const items = buildDailyPlan({
      opportunities: [],
      risks: null,
      cash: { ...baseCash, runwayMonths: 2.5 },
      macro: baseMacro,
    });
    const reserve = items.find((i) => i.kind === 'reserva');
    expect(reserve!.priority).toBe('alta');
    expect(reserve!.title).toContain('2.5');
  });

  it('juro real alto marca vento contra risco', () => {
    const items = buildDailyPlan({
      opportunities: [],
      risks: null,
      cash: baseCash,
      macro: { selic: 14, ipcaAnnual: 4 },
    });
    const macro = items.find((i) => i.kind === 'macro');
    expect(macro!.detail).toContain('Vento contra');
  });

  it('sem sobra nem risco: dia de gestão (sem caixa investível)', () => {
    const items = buildDailyPlan({
      opportunities: [],
      risks: null,
      cash: { investable: 0, monthlySurplus: 0, runwayMonths: 10, hasPortfolio: true },
      macro: baseMacro,
    });
    expect(items.some((i) => i.kind === 'reserva' && i.title.includes('Sem caixa'))).toBe(true);
  });

  it('caixa parado sem excedente e sem riscos nem macro: item de estudo (não lista vazia)', () => {
    const items = buildDailyPlan({
      opportunities: [],
      risks: null,
      cash: { investable: 900, monthlySurplus: 0, runwayMonths: 10, hasPortfolio: true },
      macro: { selic: null, ipcaAnnual: null },
    });
    expect(items.some((i) => i.title.includes('Nada urgente'))).toBe(true);
  });

  it('prioridades ordenam: alta antes de média antes de baixa', () => {
    const items = buildDailyPlan({
      opportunities: [{ symbol: 'PETR4', ratio: 2, source: 'Analista' }],
      risks: { topSymbol: 'X', topWeightPct: 28, stressLossBrl: 1, stressLossPct: 30, correlatedPair: null },
      cash: { ...baseCash, runwayMonths: 3 },
      macro: baseMacro,
    });
    const priorities = items.map((i) => i.priority);
    const rank = priorities.map((p) => ({ alta: 0, media: 1, baixa: 2 })[p]);
    expect([...rank].sort((a, b) => a - b)).toEqual(rank);
  });
});
