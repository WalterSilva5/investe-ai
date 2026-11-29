/**
 * Motor de estratégia da mesa de previsões Up or Down (PAPER).
 *
 * Regras puras, sem I/O: recebem o mercado (preço real + fair probability do
 * modelo HAR/Student-t), o inventário atual e a configuração, e devolvem a
 * lista de ações do ciclo. O DeskService executa apenas as ações marcadas
 * como `execute: true` (entradas direcionais); hedge, flip e edge-gone são
 * sugestões informativas no feed.
 *
 * A posição principal é mantida até o settlement do mercado. Não há saída
 * automática por perda de edge: o payoff do par casado só fecha no vencimento.
 *
 * Vocabulário:
 * - edge = fairP - price (probabilidade justa menos o preço pedido no livro).
 * - edge líquido = edge - feeBuffer (fees/spread aproximados por contrato).
 * - lado dominante = lado com mais cotas no inventário.
 * - par casado (matched) = min(upShares, downShares): a parte que recebe
 *   $1 em qualquer resolução, independentemente do vencedor.
 */

export type Outcome = 'UP' | 'DOWN';
export type TradeSide = 'BUY' | 'SELL' | 'SETTLE';
export type BookStatus = 'live' | 'empty' | 'indicative';

export type StrategyActionKind =
  | 'EDGE_BUY_UP'
  | 'EDGE_BUY_DOWN'
  | 'HEDGE_UP'
  | 'HEDGE_DOWN'
  | 'FLIP_TO_OPPOSITE'
  | 'EDGE_GONE'
  | 'VOL_HARVEST'
  | 'HOLD';

export interface StrategyConfig {
  /** Edge líquido mínimo para entrar (após fees). */
  edgeThreshold: number;
  /** Colchão por contrato para fees/spread (1¢). */
  feeBuffer: number;
  /** Piso de cotas por ordem de entrada. */
  minShares: number;
  /** Teto de cotas por lado no inventário. */
  maxShares: number;
  /** Incremento de tamanho: 1 passo por múltiplo do threshold. */
  sizeStep: number;
  /** Fração do lado dominante que deve ficar coberta pelo lado oposto. */
  hedgeRatio: number;
  /** Edge de referência para o aviso informativo EDGE_GONE. */
  stopEdge: number;
}

export const DEFAULT_STRATEGY_CONFIG: Readonly<StrategyConfig> = Object.freeze({
  edgeThreshold: 0.02,
  feeBuffer: 0.01,
  minShares: 10,
  maxShares: 100,
  sizeStep: 10,
  hedgeRatio: 0.8,
  stopEdge: -0.01,
});

export default DEFAULT_STRATEGY_CONFIG;

export interface StrategySideInput {
  /** Melhor preço executável (ask para compra); null = sem livro real. */
  price: number | null;
  /** Probabilidade justa estimada pelo modelo (0..1). */
  fairP: number;
  /** Edge informado pelo serviço de mercado (recalculado aqui como fairP - price). */
  edge?: number;
  zScore?: number;
}

export interface StrategyMarketInput {
  up: StrategySideInput;
  down: StrategySideInput;
  secondsLeft: number;
  bookStatus: BookStatus;
}

export interface InventoryTrade {
  outcome: Outcome;
  side: TradeSide;
  shares: number;
  price: number;
  createdAt?: Date | string | number;
}

export interface StrategyInventory {
  upShares: number;
  downShares: number;
  /** min(upShares, downShares): cotas que pagam $1 em qualquer cenário. */
  matchedShares: number;
  /** Parcela casada sobre o total de cotas abertas (matched / (up + down)). */
  matchedPct: number;
  /** Exposição direcional em $, com sinal: + longo UP, - longo DOWN. */
  netDirectionalUsd: number;
  /** Lado menor / lado maior (0..100). */
  sideRatioPct: number;
  /** $ do residual direcional (valor absoluto). */
  maxResidualUsd: number;
  /** Residual direcional sobre o total de cotas abertas (%). */
  directionalRemainderPct: number;
  /** Custo médio de um par casado (média UP + média DOWN); null sem par. */
  cheapSetPrice: number | null;
  /** Custo médio das cotas UP ainda abertas. */
  upAvgPrice: number;
  /** Custo médio das cotas DOWN ainda abertas. */
  downAvgPrice: number;
  upCostUsd: number;
  downCostUsd: number;
  totalCostUsd: number;
  /** PnL já realizado em vendas/liquidações (informativo). */
  realizedPnlUsd: number;
}

export interface StrategyAction {
  action: StrategyActionKind;
  /** Lado alvo da ação (null em HOLD/VOL_HARVEST). */
  outcome: Outcome | null;
  /** Lado a ser zerado numa sugestão de FLIP_TO_OPPOSITE. */
  closeOutcome?: Outcome | null;
  side: TradeSide | null;
  shares: number;
  /** Cotas a vender na sugestão de FLIP (pode ser maior que a compra). */
  closeShares?: number;
  /** Edge bruto do modelo (fairP - price). */
  edge: number | null;
  /** Edge após feeBuffer; é o que decide a entrada. */
  netEdge?: number | null;
  /** Só EDGE_BUY_* executa sozinho; o resto é sugestão/estado. */
  execute: boolean;
  reason: string;
}

export interface StrategyDecision {
  actions: StrategyAction[];
  primary: StrategyAction;
  edges: { up: number | null; down: number | null };
  netEdges: { up: number | null; down: number | null };
  inventory: StrategyInventory;
}

export interface SettlementPosition {
  outcome: Outcome;
  shares: number;
  /** Preço de liquidação: $1 no lado vencedor, $0 no perdedor. */
  price: number;
  /** shares * price - custo médio das cotas abertas. */
  pnlUsd: number;
  /** Tempo médio (FIFO) das cotas ainda abertas até o settlement. */
  holdSeconds: number;
  entryAt: string | null;
}

const OUTCOMES: Outcome[] = ['UP', 'DOWN'];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const signed = (value: number): string => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;

const prob = (value: number): string => value.toFixed(2);

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Converte qualquer data aceita em milissegundos; null quando inválida. */
function timestampOf(value: Date | string | number | undefined): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

interface TimedTrade {
  trade: InventoryTrade;
  index: number;
  ts: number;
}

function chronological(trades: InventoryTrade[]): TimedTrade[] {
  return trades
    .map((trade, index) => ({ trade, index, ts: timestampOf(trade.createdAt) ?? 0 }))
    .sort((a, b) => a.ts - b.ts || a.index - b.index);
}

/**
 * Reconstrói o inventário a partir do histórico de trades (ordem cronológica).
 *
 * Compras somam cotas e custo; vendas e liquidações reduzem cotas pelo custo
 * médio. Tudo em memória — o resultado é reconstruível do Prisma.
 */
export function computeInventory(trades: InventoryTrade[]): StrategyInventory {
  const state: Record<Outcome, { shares: number; cost: number }> = {
    UP: { shares: 0, cost: 0 },
    DOWN: { shares: 0, cost: 0 },
  };
  let realizedPnlUsd = 0;

  for (const { trade } of chronological(trades)) {
    const outcome = trade.outcome;
    if (outcome !== 'UP' && outcome !== 'DOWN') continue;
    const shares = Math.max(0, Number(trade.shares) || 0);
    const price = Number(trade.price);
    if (!shares || !Number.isFinite(price)) continue;

    const side = state[outcome];
    if (trade.side === 'SELL' || trade.side === 'SETTLE') {
      const sold = Math.min(shares, side.shares);
      if (sold <= 0) continue;
      const avg = side.cost / side.shares;
      realizedPnlUsd += sold * (price - avg);
      side.shares -= sold;
      side.cost = Math.max(0, side.cost - avg * sold);
      if (side.shares <= 1e-9) {
        side.shares = 0;
        side.cost = 0;
      }
    } else {
      side.shares += shares;
      side.cost += shares * price;
    }
  }

  const upShares = round(state.UP.shares, 6);
  const downShares = round(state.DOWN.shares, 6);
  const upCostUsd = state.UP.cost;
  const downCostUsd = state.DOWN.cost;
  const upAvgPrice = upShares > 0 ? upCostUsd / upShares : 0;
  const downAvgPrice = downShares > 0 ? downCostUsd / downShares : 0;

  const matchedShares = Math.min(upShares, downShares);
  const totalShares = upShares + downShares;
  const largerSide = Math.max(upShares, downShares);
  const residual = Math.abs(upShares - downShares);

  // Residual direcional valorizado pelo custo médio do lado dominante.
  const netDirectionalUsd =
    upShares > downShares
      ? residual * upAvgPrice
      : downShares > upShares
        ? -residual * downAvgPrice
        : 0;

  return {
    upShares,
    downShares,
    matchedShares,
    matchedPct: totalShares > 0 ? (matchedShares / totalShares) * 100 : 0,
    netDirectionalUsd,
    sideRatioPct: largerSide > 0 ? (matchedShares / largerSide) * 100 : 0,
    maxResidualUsd: Math.abs(netDirectionalUsd),
    directionalRemainderPct: totalShares > 0 ? (residual / totalShares) * 100 : 0,
    // Custo médio de um conjunto casado: paga $1 em qualquer resolução.
    cheapSetPrice: matchedShares > 0 ? upAvgPrice + downAvgPrice : null,
    upAvgPrice,
    downAvgPrice,
    upCostUsd,
    downCostUsd,
    totalCostUsd: upCostUsd + downCostUsd,
    realizedPnlUsd,
  };
}

/**
 * Tempo médio de entrada (FIFO) das cotas ainda abertas de um outcome.
 * Cada venda/liquidação consome primeiro os lotes mais antigos.
 */
export function averageEntryMs(trades: InventoryTrade[], outcome: Outcome): number | null {
  const lots: Array<{ shares: number; ts: number | null }> = [];

  for (const { trade, ts } of chronological(trades)) {
    if (trade.outcome !== outcome) continue;
    const shares = Math.max(0, Number(trade.shares) || 0);
    if (!shares) continue;

    if (trade.side === 'BUY') {
      lots.push({ shares, ts: timestampOf(trade.createdAt) ?? null });
      continue;
    }

    let remaining = shares;
    while (remaining > 0 && lots.length > 0) {
      const lot = lots[0];
      const used = Math.min(remaining, lot.shares);
      lot.shares -= used;
      remaining -= used;
      if (lot.shares <= 1e-9) lots.shift();
    }
  }

  const open = lots.filter((lot) => lot.shares > 0 && lot.ts !== null);
  const total = open.reduce((sum, lot) => sum + lot.shares, 0);
  if (total <= 0) return null;
  return open.reduce((sum, lot) => sum + lot.shares * (lot.ts as number), 0) / total;
}

/**
 * Liquidação sintética das posições abertas de um mercado vencido.
 *
 * Gera uma "trade" por outcome comprado: price = $1 se venceu, $0 se perdeu;
 * pnlUsd = shares * price - custo médio; holdSeconds desde a entrada média.
 * A aproximação do vencedor fica a cargo do DeskService (sem strike no schema).
 */
export function settlementPositions(
  trades: InventoryTrade[],
  winner: Outcome,
  at: Date | string | number = new Date(),
): SettlementPosition[] {
  const inventory = computeInventory(trades);
  const now = timestampOf(at) ?? Date.now();
  const positions: SettlementPosition[] = [];

  for (const outcome of OUTCOMES) {
    const shares = outcome === 'UP' ? inventory.upShares : inventory.downShares;
    if (shares <= 0) continue;
    const avg = outcome === 'UP' ? inventory.upAvgPrice : inventory.downAvgPrice;
    const price = outcome === winner ? 1 : 0;
    const entryMs = averageEntryMs(trades, outcome);
    positions.push({
      outcome,
      shares,
      price,
      pnlUsd: round(shares * price - shares * avg),
      holdSeconds: entryMs == null ? 0 : Math.max(0, Math.round((now - entryMs) / 1000)),
      entryAt: entryMs == null ? null : new Date(entryMs).toISOString(),
    });
  }

  return positions;
}

export interface PayoffResult {
  /** PnL na resolução se UP vencer (cotas UP pagam $1; DOWN pagam $0). */
  ifUpUsd: number;
  /** PnL na resolução se DOWN vencer. */
  ifDownUsd: number;
  /** Marcação a mercado opcional quando os dois preços atuais são informados. */
  markToMarketUsd?: number;
}

/**
 * Payoff de resolução ("bowtie") das posições compradas.
 *
 * O custo total já pago é subtraído dos dois cenários; só o lado vencedor
 * recebe $1 por cota. O resultado independe do preço da cota perdedora.
 */
export function payoffAtResolution(
  inventory: StrategyInventory,
  upPrice?: number | null,
  downPrice?: number | null,
): PayoffResult {
  const cost =
    finite(inventory.totalCostUsd) && inventory.totalCostUsd > 0
      ? inventory.totalCostUsd
      : inventory.upCostUsd + inventory.downCostUsd;

  const result: PayoffResult = {
    ifUpUsd: round(inventory.upShares - cost),
    ifDownUsd: round(inventory.downShares - cost),
  };

  if (finite(upPrice) && finite(downPrice)) {
    result.markToMarketUsd = round(
      inventory.upShares * upPrice + inventory.downShares * downPrice - cost,
    );
  }

  return result;
}

/** Normaliza inventário parcial (testes/manual) para os campos derivados. */
function normalizeInventory(input: StrategyInventory): StrategyInventory {
  const upShares = Math.max(0, Number(input.upShares) || 0);
  const downShares = Math.max(0, Number(input.downShares) || 0);
  // O par casado é, por definição, o menor dos dois lados.
  const matchedShares = Math.min(upShares, downShares);
  const total = upShares + downShares;
  const larger = Math.max(upShares, downShares);
  const residual = Math.abs(upShares - downShares);
  const upAvgPrice = finite(input.upAvgPrice) ? input.upAvgPrice : 0;
  const downAvgPrice = finite(input.downAvgPrice) ? input.downAvgPrice : 0;
  const net =
    input.netDirectionalUsd !== undefined && finite(input.netDirectionalUsd)
      ? input.netDirectionalUsd
      : upShares > downShares
        ? residual * upAvgPrice
        : downShares > upShares
          ? -residual * downAvgPrice
          : 0;
  const upCostUsd = input.upCostUsd ?? upShares * upAvgPrice;
  const downCostUsd = input.downCostUsd ?? downShares * downAvgPrice;

  return {
    ...input,
    upShares,
    downShares,
    matchedShares,
    matchedPct: total > 0 ? (matchedShares / total) * 100 : 0,
    netDirectionalUsd: net,
    sideRatioPct: larger > 0 ? (matchedShares / larger) * 100 : 0,
    maxResidualUsd: Math.abs(net),
    directionalRemainderPct: total > 0 ? (residual / total) * 100 : 0,
    cheapSetPrice:
      input.cheapSetPrice !== undefined && input.cheapSetPrice !== null
        ? input.cheapSetPrice
        : matchedShares > 0
          ? upAvgPrice + downAvgPrice
          : null,
    upAvgPrice,
    downAvgPrice,
    upCostUsd,
    downCostUsd,
    totalCostUsd: input.totalCostUsd ?? upCostUsd + downCostUsd,
    realizedPnlUsd: input.realizedPnlUsd ?? 0,
  };
}

/**
 * Tamanho da entrada: um passo por múltiplo do threshold de edge líquido.
 * netEdge 0.02 (threshold) => sizeStep; 0.04 => 2 * sizeStep; teto maxShares.
 */
export function sizeForEdge(edge: number, config: StrategyConfig = DEFAULT_STRATEGY_CONFIG): number {
  if (!finite(edge) || edge <= 0) return 0;
  const steps = Math.ceil(edge / Math.max(config.edgeThreshold, 1e-9));
  return clamp(steps * config.sizeStep, config.minShares, config.maxShares);
}

function hold(
  reason: string,
  inventory: StrategyInventory,
  edges: { up: number | null; down: number | null },
  netEdges: { up: number | null; down: number | null },
): StrategyDecision {
  const action: StrategyAction = {
    action: 'HOLD',
    outcome: null,
    side: null,
    shares: 0,
    reason,
    edge: null,
    netEdge: null,
    execute: false,
  };
  return { actions: [action], primary: action, edges, netEdges, inventory };
}

function single(
  action: StrategyAction,
  inventory: StrategyInventory,
  edges: { up: number | null; down: number | null },
  netEdges: { up: number | null; down: number | null },
): StrategyDecision {
  return { actions: [action], primary: action, edges, netEdges, inventory };
}

/**
 * Avalia um ciclo e devolve as ações do feed, com o motivo em texto curto.
 *
 * Ordem de prioridade (a primeira regra que dispara fecha o ciclo):
 * 1. livro não-live / preço ausente => HOLD;
 * 2. sinal invertido contra posição existente => FLIP_TO_OPPOSITE (sugestão);
 * 3. edge do lado comprado abaixo do stop => EDGE_GONE (informativo);
 * 4. melhor edge líquido >= threshold => EDGE_BUY_* (única ação executável);
 * 5. lado dominante descoberto e lado oposto com edge > 0 => HEDGE_* (sugestão);
 * 6. |edge| dos dois lados < threshold/2 => VOL_HARVEST;
 * 7. caso contrário => HOLD (posição mantida até o settlement).
 */
export function decideActions(
  market: StrategyMarketInput,
  inventoryInput: StrategyInventory,
  configInput: Partial<StrategyConfig> = DEFAULT_STRATEGY_CONFIG,
): StrategyDecision {
  const config: StrategyConfig = { ...DEFAULT_STRATEGY_CONFIG, ...configInput };
  const inventory = normalizeInventory(inventoryInput);

  const upEdge = finite(market.up.price) && finite(market.up.fairP)
    ? market.up.fairP - market.up.price
    : null;
  const downEdge = finite(market.down.price) && finite(market.down.fairP)
    ? market.down.fairP - market.down.price
    : null;
  const edges = { up: upEdge, down: downEdge };
  const netEdges = {
    up: upEdge === null ? null : upEdge - config.feeBuffer,
    down: downEdge === null ? null : downEdge - config.feeBuffer,
  };

  if (market.bookStatus !== 'live') {
    return hold(
      `BOOK ${market.bookStatus.toUpperCase()} · HOLD sem preço executável`,
      inventory,
      edges,
      netEdges,
    );
  }

  if (upEdge === null || downEdge === null) {
    return hold('SEM PREÇO REAL · HOLD até o livro voltar', inventory, edges, netEdges);
  }

  const upPrice = market.up.price as number;
  const downPrice = market.down.price as number;
  const priceOf: Record<Outcome, number> = { UP: upPrice, DOWN: downPrice };
  const fairOf: Record<Outcome, number> = { UP: market.up.fairP, DOWN: market.down.fairP };
  const edgeOf: Record<Outcome, number> = { UP: upEdge, DOWN: downEdge };
  const netOf: Record<Outcome, number> = { UP: netEdges.up as number, DOWN: netEdges.down as number };

  const dominant: Outcome | null =
    inventory.upShares > inventory.downShares
      ? 'UP'
      : inventory.downShares > inventory.upShares
        ? 'DOWN'
        : null;
  const residual = Math.abs(inventory.upShares - inventory.downShares);
  const dominantShares =
    dominant === 'UP' ? inventory.upShares : dominant === 'DOWN' ? inventory.downShares : 0;
  const opposite: Outcome | null = dominant === 'UP' ? 'DOWN' : dominant === 'DOWN' ? 'UP' : null;
  const hasPosition = inventory.upShares + inventory.downShares > 0;

  // 2. Sinal invertido: sugestão de flip, sem venda automática.
  if (dominant && opposite && residual > 0) {
    const currentEdge = edgeOf[dominant];
    const oppositeEdge = edgeOf[opposite];
    if (currentEdge < 0 && oppositeEdge > config.edgeThreshold * 2) {
      return single(
        {
          action: 'FLIP_TO_OPPOSITE',
          outcome: opposite,
          closeOutcome: dominant,
          side: 'BUY',
          shares: Math.min(residual, config.maxShares),
          closeShares: residual,
          edge: edgeOf[opposite],
          netEdge: netOf[opposite],
          execute: false,
          reason:
            `FLIP · ${opposite} ${prob(priceOf[opposite])} vs fair ${prob(fairOf[opposite])} ` +
            `(net ${signed(oppositeEdge)}) · sugere zerar ${dominant} ${residual} (mantido até settlement)`,
        },
        inventory,
        edges,
        netEdges,
      );
    }
  }

  // 3. Edge do lado comprado desapareceu: aviso no feed, posição fica.
  if (dominant && residual > 0 && edgeOf[dominant] <= config.stopEdge) {
    return single(
      {
        action: 'EDGE_GONE',
        outcome: dominant,
        side: null,
        shares: 0,
        edge: edgeOf[dominant],
        netEdge: netOf[dominant],
        execute: false,
        reason:
          `EDGE GONE · ${dominant} ${prob(priceOf[dominant])} vs fair ${prob(fairOf[dominant])} ` +
          `(${signed(edgeOf[dominant])}) <= stop ${config.stopEdge.toFixed(2)} · ` +
          `informativo, mantém até settlement`,
      },
      inventory,
      edges,
      netEdges,
    );
  }

  // 4. Entrada direcional: única ação que executa sozinha.
  const bestSide: Outcome = (netEdges.up as number) >= (netEdges.down as number) ? 'UP' : 'DOWN';
  const bestNet = netOf[bestSide];
  const held = bestSide === 'UP' ? inventory.upShares : inventory.downShares;
  if (bestNet >= config.edgeThreshold) {
    if (held >= config.maxShares) {
      return hold(
        `POSITION CAP · ${bestSide} ${held}/${config.maxShares} cotas · sem espaço para nova entrada`,
        inventory,
        edges,
        netEdges,
      );
    }
    const desired = sizeForEdge(bestNet, config);
    const shares = Math.min(desired, config.maxShares - held);
    if (shares > 0) {
      return single(
        {
          action: bestSide === 'UP' ? 'EDGE_BUY_UP' : 'EDGE_BUY_DOWN',
          outcome: bestSide,
          side: 'BUY',
          shares,
          edge: edgeOf[bestSide],
          netEdge: bestNet,
          execute: true,
          reason:
            `EDGE BUY · ${bestSide} ${prob(priceOf[bestSide])} vs fair ${prob(fairOf[bestSide])} ` +
            `(${signed(edgeOf[bestSide])}, net ${signed(bestNet)} após fee ${config.feeBuffer.toFixed(2)})`,
        },
        inventory,
        edges,
        netEdges,
      );
    }
    return hold(
      `POSITION CAP · ${bestSide} ${held}/${config.maxShares} cotas · sem espaço para nova entrada`,
      inventory,
      edges,
      netEdges,
    );
  }

  // 5. Hedge dinâmico: sugestão para completar o par até hedgeRatio do dominante.
  if (dominant && opposite && residual > 0 && edgeOf[opposite] > 0) {
    const targetMatched = Math.round(dominantShares * config.hedgeRatio);
    const need = targetMatched - inventory.matchedShares;
    if (need > 0) {
      const shares = Math.min(need, config.maxShares);
      return single(
        {
          action: opposite === 'UP' ? 'HEDGE_UP' : 'HEDGE_DOWN',
          outcome: opposite,
          side: 'BUY',
          shares,
          edge: edgeOf[opposite],
          netEdge: netOf[opposite],
          execute: false,
          reason:
            `HEDGE · ${opposite} ${prob(priceOf[opposite])} vs fair ${prob(fairOf[opposite])} ` +
            `(${signed(edgeOf[opposite])}) · sugere cobrir ${inventory.matchedShares}/${dominantShares} ` +
            `(alvo ${Math.round(config.hedgeRatio * 100)}%)`,
        },
        inventory,
        edges,
        netEdges,
      );
    }
  }

  // 6. Mercado sem edge dos dois lados: não há o que colher.
  const flat =
    Math.abs(upEdge) < config.edgeThreshold / 2 &&
    Math.abs(downEdge) < config.edgeThreshold / 2;
  if (flat) {
    return single(
      {
        action: 'VOL_HARVEST',
        outcome: null,
        side: null,
        shares: 0,
        edge: null,
        netEdge: null,
        execute: false,
        reason:
          `VOL HARVEST · edges ~0 (UP ${signed(upEdge)} / DOWN ${signed(downEdge)}) · ` +
          `sem operar${hasPosition ? `, posição ${inventory.upShares} UP / ${inventory.downShares} DOWN mantida` : ''}`,
      },
      inventory,
      edges,
      netEdges,
    );
  }

  // 7. Sem sinal novo: posição principal fica até o settlement.
  return hold(
    hasPosition
      ? `HOLD · posição ${inventory.upShares} UP / ${inventory.downShares} DOWN mantida até settlement · ` +
          `UP ${signed(upEdge)} / DOWN ${signed(downEdge)}`
      : `HOLD · sem edge · UP ${signed(upEdge)} / DOWN ${signed(downEdge)}`,
    inventory,
    edges,
    netEdges,
  );
}

/** Mantém a lista de outcomes explícita para consumidores do módulo. */
export { OUTCOMES };
