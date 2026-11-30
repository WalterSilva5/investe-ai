import type { PredictionAgent } from '@prisma/client';
import type { AiProviderRegistry } from '../ai-provider/ai-provider.registry';
import type { ChatMessage, ChatOptions, ChatResult } from '../ai-provider/openai-compatible.provider';
import { AgentLlmService, parseDecision } from './agent-llm.service';
import type { AgentDecisionContext } from './agent-llm.service';
import type { MarketRow } from './polymarket.service';

type ChatFn = jest.Mock<Promise<ChatResult>, [ChatMessage[], ChatOptions?]>;

function agent(overrides: Partial<PredictionAgent> = {}): PredictionAgent {
  return {
    id: 'agent-1',
    tenantId: 'tenant-1',
    name: 'Cético',
    kind: 'llm',
    status: 'ACTIVE',
    prompt: 'Tese base do agente.',
    config: {},
    generation: 1,
    parentId: null,
    initialBankroll: 1000,
    cash: 1000,
    equity: 1000,
    peakEquity: 1000,
    realizedPnl: 0,
    tradesCount: 0,
    settledCount: 0,
    wins: 0,
    losses: 0,
    brierSum: 0,
    brierCount: 0,
    lastRunAt: null,
    lastDecisionAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function market(overrides: Partial<MarketRow> = {}): MarketRow {
  return {
    id: 'market-1',
    slug: 'btc-up-or-down-5m-123',
    eventTitle: 'BTC Up or Down 5m',
    asset: 'BTC',
    window: '5m',
    endDate: '2026-01-01T12:05:00.000Z',
    secondsLeft: 120,
    up: { tokenId: 'token-up', price: 0.55, fairP: 0.6, edge: 0.05, zScore: -0.4 },
    down: { tokenId: 'token-down', price: 0.45, fairP: 0.4, edge: -0.05, zScore: 0.4 },
    bookStatus: 'live',
    volume: 125000,
    liquidity: 8000,
    model: 'har',
    strike: 65000,
    strikeSource: 'window',
    spot: 65120,
    volAnnualPct: 60,
    windowStart: '2026-01-01T12:00:00.000Z',
    ...overrides,
  };
}

function context(overrides: Partial<AgentDecisionContext> = {}): AgentDecisionContext {
  return {
    cash: 840.25,
    equity: 1012.4,
    openPositions: [{ outcome: 'UP', shares: 20, avgPrice: 0.52 }],
    ...overrides,
  };
}

function chatResult(content: string, tokensIn = 120, tokensOut = 42): ChatResult {
  return { content, model: 'mock-model', tokensIn, tokensOut, toolCalls: [] };
}

function setup(result: ChatResult | Error) {
  const chat: ChatFn = jest.fn();
  if (result instanceof Error) chat.mockRejectedValue(result);
  else chat.mockResolvedValue(result);

  const resolve = jest.fn().mockResolvedValue({
    providerId: 'opencode',
    model: 'mock-model',
    provider: { chat },
  });
  const service = new AgentLlmService({ resolve } as unknown as AiProviderRegistry);
  return { service, chat, resolve };
}

describe('AgentLlmService.decide', () => {
  it('aceita JSON puro válido e devolve a decisão com tokens e promptVersion', async () => {
    const content =
      '{"action":"BUY_UP","confidence":0.72,"sizePct":0.25,"reason":"spot acima do strike e preço abaixo do fair"}';
    const { service, chat, resolve } = setup(chatResult(content));

    const result = await service.decide(agent(), market(), context());

    expect(result).toEqual({
      action: 'BUY_UP',
      confidence: 0.72,
      sizePct: 0.25,
      reason: 'spot acima do strike e preço abaixo do fair',
      raw: content,
      promptVersion: 1,
      tokensIn: 120,
      tokensOut: 42,
    });
    expect(resolve).toHaveBeenCalledWith('tenant-1', 'opencode', undefined);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(chat.mock.calls[0][1]).toEqual({
      model: 'mock-model',
      temperature: 0.2,
      maxTokens: 6000,
    });
  });

  it('remove cerca markdown e texto ao redor antes de parsear', async () => {
    const { service } = setup(
      chatResult(
        'Claro, segue a decisão:\n```json\n{"action":"BUY_DOWN","confidence":0.66,' +
          '"sizePct":0.1,"reason":"mercado atrasado na queda"}\n```\nfim',
      ),
    );

    const result = await service.decide(agent(), market(), context());

    expect(result.action).toBe('BUY_DOWN');
    expect(result.confidence).toBe(0.66);
    expect(result.sizePct).toBe(0.1);
    expect(result.reason).toBe('mercado atrasado na queda');
  });

  it('JSON inválido vira HOLD sem perder o raw nem os tokens', async () => {
    const content = 'não vou responder em JSON';
    const { service } = setup(chatResult(content));

    const result = await service.decide(agent(), market(), context());

    expect(result).toEqual({
      action: 'HOLD',
      confidence: 0,
      sizePct: 0,
      reason: 'resposta inválida do modelo',
      raw: content,
      promptVersion: 1,
      tokensIn: 240,
      tokensOut: 84,
    });
  });

  it('ação desconhecida também vira HOLD', async () => {
    const { service } = setup(
      chatResult('{"action":"COMPRAR","confidence":0.9,"sizePct":0.3,"reason":"sinal"}'),
    );

    const result = await service.decide(agent(), market(), context());

    expect(result.action).toBe('HOLD');
    expect(result.reason).toBe('resposta inválida do modelo');
  });

  it('confiança abaixo do mínimo força HOLD e preserva a confiança original', async () => {
    const { service } = setup(
      chatResult(
        '{"action":"BUY_UP","confidence":0.55,"sizePct":0.3,"reason":"assimetria leve"}',
      ),
    );

    const result = await service.decide(
      agent({ config: { minConfidence: 0.8 } }),
      market(),
      context(),
    );

    expect(result.action).toBe('HOLD');
    expect(result.confidence).toBe(0.55);
    expect(result.sizePct).toBe(0);
    expect(result.reason).toContain('confiança 0.55 abaixo do mínimo 0.80');
    expect(result.reason).toContain('assimetria leve');
  });

  it('erro do provedor vira HOLD e nunca é lançado para o runner', async () => {
    const { service } = setup(new Error('401 invalid api key'));

    const result = await service.decide(agent(), market(), context());

    expect(result.action).toBe('HOLD');
    expect(result.confidence).toBe(0);
    expect(result.sizePct).toBe(0);
    expect(result.reason).toContain('provedor indisponível');
    expect(result.reason).toContain('401 invalid api key');
    expect(result.raw).toBe('');
    expect(result.tokensIn).toBe(0);
    expect(result.tokensOut).toBe(0);
  });

  it('falha ao resolver a chave do provedor vira HOLD', async () => {
    const resolve = jest.fn().mockRejectedValue(new Error('Configure a chave do provedor "OpenCode".'));
    const service = new AgentLlmService({ resolve } as unknown as AiProviderRegistry);

    const result = await service.decide(agent(), market(), context());

    expect(result.action).toBe('HOLD');
    expect(result.reason).toContain('provedor indisponível');
    expect(result.reason).toContain('Configure a chave');
    expect(result.raw).toBe('');
  });

  it('BUY com preço extremo (1¢) força HOLD', async () => {
    const { service } = setup(
      chatResult('{"action":"BUY_UP","confidence":0.9,"sizePct":0.2,"reason":"edge enorme"}'),
    );

    const result = await service.decide(
      agent(),
      market({
        up: { tokenId: 'token-up', price: 0.01, fairP: 0.2, edge: 0.19, zScore: -1.2 },
      }),
      context(),
    );

    expect(result.action).toBe('HOLD');
    expect(result.confidence).toBe(0.9);
    expect(result.sizePct).toBe(0);
    expect(result.reason).toContain('preço UP 0.010 fora da faixa 0.02–0.98');
  });

  it('BUY sem preço executável do lado força HOLD', async () => {
    const { service } = setup(
      chatResult('{"action":"BUY_DOWN","confidence":0.8,"sizePct":0.2,"reason":"sinal"}'),
    );

    const result = await service.decide(
      agent(),
      market({
        down: { tokenId: 'token-down', price: null, fairP: 0.4, edge: 0, zScore: 0.4 },
      }),
      context(),
    );

    expect(result.action).toBe('HOLD');
    expect(result.reason).toContain('preço DOWN sem preço executável');
  });

  it('monta system com a tese + regras e user com o snapshot da carteira', async () => {
    const { service, chat } = setup(
      chatResult('{"action":"HOLD","confidence":0.4,"sizePct":0,"reason":"sem assimetria"}'),
    );

    await service.decide(
      agent({ prompt: 'Tese personalizada.' }),
      market(),
      context({ cash: 500.5, equity: 900.25 }),
    );

    const [messages] = chat.mock.calls[0];
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('system');
    const system = messages[0].content as string;
    expect(system).toContain('Tese personalizada.');
    expect(system).toContain('Você opera uma carteira PAPER');
    expect(system).toContain('Responda SOMENTE um JSON válido');
    expect(system).toContain('Se a assimetria não for clara, HOLD.');

    expect(messages[1].role).toBe('user');
    const payload = JSON.parse(messages[1].content as string);
    expect(payload).toMatchObject({
      asset: 'BTC',
      window: '5m',
      secondsLeft: 120,
      spot: 65120,
      strike: 65000,
      fairP: { up: 0.6, down: 0.4 },
      price: { up: 0.55, down: 0.45 },
      edge: { up: 0.05, down: -0.05 },
      zScore: { up: -0.4, down: 0.4 },
      bookStatus: 'live',
      volume: 125000,
      liquidity: 8000,
      cash: 500.5,
      equity: 900.25,
      openPositions: [{ outcome: 'UP', shares: 20, avgPrice: 0.52 }],
      contrarian: false,
      minConfidence: 0.6,
    });
  });

  it('usa provedor/modelo/temperatura da config do agente', async () => {
    const { service, chat, resolve } = setup(
      chatResult('{"action":"HOLD","confidence":0.5,"sizePct":0,"reason":"neutro"}'),
    );

    await service.decide(
      agent({
        config: {
          providerId: 'custom-provider',
          model: 'custom-model',
          temperature: 0.7,
          maxDecisionTokens: 333,
          contrarian: true,
          minConfidence: 0.4,
        },
      }),
      market(),
      context(),
    );

    expect(resolve).toHaveBeenCalledWith('tenant-1', 'custom-provider', 'custom-model');
    expect(chat.mock.calls[0][1]).toEqual({
      model: 'mock-model',
      temperature: 0.7,
      maxTokens: 500,
    });
    const payload = JSON.parse(chat.mock.calls[0][0][1].content as string);
    expect(payload.contrarian).toBe(true);
    expect(payload.minConfidence).toBe(0.4);
  });

  it('promptVersion conta as linhas de aprendizado acumuladas no prompt', async () => {
    const prompt = [
      'Tese base.',
      'Aprendizado da geração 2: seja mais seletivo.',
      'Aprendizado da geração 3: reduza o tamanho.',
    ].join('\n');
    const { service } = setup(
      chatResult('{"action":"HOLD","confidence":0.5,"sizePct":0,"reason":"neutro"}'),
    );

    const result = await service.decide(agent({ prompt }), market(), context());

    expect(result.promptVersion).toBe(3);
  });
});

describe('parseDecision', () => {
  it('rejeita confiança/tamanho fora de [0,1] e razão vazia', () => {
    expect(
      parseDecision('{"action":"BUY_UP","confidence":1.2,"sizePct":0.2,"reason":"x"}'),
    ).toBeNull();
    expect(
      parseDecision('{"action":"BUY_UP","confidence":0.8,"sizePct":-0.1,"reason":"x"}'),
    ).toBeNull();
    expect(
      parseDecision('{"action":"BUY_UP","confidence":0.8,"sizePct":0.2,"reason":"  "}'),
    ).toBeNull();
  });

  it('aceita números como string e normaliza a ação', () => {
    expect(
      parseDecision('{"action":" buy_up ","confidence":"0.75","sizePct":"0.2","reason":" ok "}'),
    ).toEqual({ action: 'BUY_UP', confidence: 0.75, sizePct: 0.2, reason: 'ok' });
  });

  it('ignora chaves dentro de strings ao balancear o objeto', () => {
    expect(
      parseDecision(
        'texto {"action":"HOLD","confidence":0.5,"sizePct":0,"reason":"contém } e { na razão"} fim',
      ),
    ).toEqual({ action: 'HOLD', confidence: 0.5, sizePct: 0, reason: 'contém } e { na razão' });
  });
});
