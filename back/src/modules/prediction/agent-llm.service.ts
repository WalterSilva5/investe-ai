import { Injectable, Logger } from '@nestjs/common';
import type { PredictionAgent } from '@prisma/client';
import { AiProviderRegistry } from '../ai-provider/ai-provider.registry';
import type { ChatMessage } from '../ai-provider/openai-compatible.provider';
import { normalizeConfig } from './agent.config';
import type { AgentConfig, AgentDecisionResult, AgentKind } from './agent.types';
import type { MarketRow } from './polymarket.service';

/**
 * Decisão de um agente LLM do torneio PAPER.
 *
 * O agente nunca envia ordem real: recebe um snapshot do mercado Up/Down e o
 * estado da própria carteira, e devolve uma intenção (BUY_UP/BUY_DOWN/HOLD)
 * com confiança e tamanho. O runner é quem aplica limites, preço e
 * contabilidade — aqui só interpretamos a resposta do modelo.
 */

/** Regras fixas anexadas à tese do agente em toda chamada. */
const SYSTEM_RULES =
  'Você opera uma carteira PAPER; nada de conselho financeiro real. ' +
  'Responda SOMENTE um JSON válido, sem markdown: ' +
  '{"action":"BUY_UP"|"BUY_DOWN"|"HOLD","confidence":0..1,"sizePct":0..1,"reason":"..."}. ' +
  'Use apenas os números fornecidos. Se a assimetria não for clara, HOLD.';

/** Faixa executável por contrato: fora dela o risco/retorno distorce. */
const MIN_EXECUTABLE_PRICE = 0.02;
const MAX_EXECUTABLE_PRICE = 0.98;

const MAX_REASON_CHARS = 600;
const MAX_ERROR_CHARS = 180;

export interface AgentDecisionContext {
  cash: number;
  equity: number;
  openPositions: Array<{ outcome: string; shares: number; avgPrice: number }>;
}

interface ParsedDecision {
  action: AgentDecisionResult['action'];
  confidence: number;
  sizePct: number;
  reason: string;
}

@Injectable()
export class AgentLlmService {
  private readonly logger = new Logger(AgentLlmService.name);

  constructor(private readonly registry: AiProviderRegistry) {}

  /**
   * Consulta o modelo do agente e devolve a decisão já saneada.
   *
   * Falha de provedor/chave/modelo nunca vira exceção: o runner recebe HOLD
   * com o motivo, para a rodada continuar nos demais agentes e mercados.
   */
  async decide(
    agent: PredictionAgent,
    market: MarketRow,
    context: AgentDecisionContext,
  ): Promise<AgentDecisionResult> {
    const promptVersion = promptVersionOf(agent.prompt);
    const config = normalizeConfig(
      agent.kind as AgentKind,
      (agent.config ?? {}) as unknown as Partial<AgentConfig>,
    );

    try {
      const resolved = await this.registry.resolve(agent.tenantId, config.providerId, config.model);
      const messages = this.messages(agent, market, context, config);
      const first = await resolved.provider.chat(messages, {
        model: resolved.model,
        temperature: config.temperature,
        maxTokens: config.maxDecisionTokens,
      });

      let content = typeof first.content === 'string' ? first.content : '';
      let tokensIn = nonNegative(first.tokensIn);
      let tokensOut = nonNegative(first.tokensOut);
      let parsed = parseDecision(content);

      // Modelos de raciocínio às vezes gastam o orçamento antes do JSON e
      // devolvem texto truncado/vazio. Uma segunda chamada curta, com a
      // resposta anterior como contexto, costuma fechar o objeto.
      if (!parsed) {
        const retry = await resolved.provider.chat(
          [
            ...messages,
            { role: 'assistant', content: content.slice(-2000) || '(resposta vazia)' },
            {
              role: 'user',
              content:
                'Sua resposta anterior foi truncada ou inválida. Responda AGORA somente o JSON ' +
                'compacto, com reason de no máximo 160 caracteres, sem raciocínio e sem markdown.',
            },
          ],
          {
            model: resolved.model,
            temperature: 0.1,
            maxTokens: Math.max(6000, config.maxDecisionTokens),
          },
        );
        content = typeof retry.content === 'string' ? retry.content : content;
        tokensIn += nonNegative(retry.tokensIn);
        tokensOut += nonNegative(retry.tokensOut);
        parsed = parseDecision(content);
      }

      if (!parsed) {
        this.logger.warn(
          `Agente ${agent.id} (${market.slug}): resposta inválida do modelo; HOLD.`,
        );
        return {
          action: 'HOLD',
          confidence: 0,
          sizePct: 0,
          reason: 'resposta inválida do modelo',
          raw: content,
          promptVersion,
          tokensIn,
          tokensOut,
        };
      }

      const forced = this.forceHold(parsed, market, config);
      return {
        action: forced.action,
        confidence: forced.confidence,
        sizePct: forced.sizePct,
        reason: forced.reason,
        raw: content,
        promptVersion,
        tokensIn,
        tokensOut,
      };
    } catch (error) {
      const detail = errorMessage(error).slice(0, MAX_ERROR_CHARS);
      this.logger.warn(`Agente ${agent.id}: provedor indisponível (${detail}); HOLD.`);
      return {
        action: 'HOLD',
        confidence: 0,
        sizePct: 0,
        reason: `provedor indisponível: ${detail}`.slice(0, MAX_ERROR_CHARS + 40),
        raw: '',
        promptVersion,
        tokensIn: 0,
        tokensOut: 0,
      };
    }
  }

  /** Mensagens: tese do agente + regras fixas; snapshot numérico no turno do usuário. */
  private messages(
    agent: PredictionAgent,
    market: MarketRow,
    context: AgentDecisionContext,
    config: AgentConfig,
  ): ChatMessage[] {
    const prompt = String(agent.prompt ?? '').trim();
    const payload = {
      asset: market.asset,
      window: market.window,
      secondsLeft: market.secondsLeft,
      spot: finiteOrNull(market.spot),
      strike: finiteOrNull(market.strike),
      fairP: { up: round4(market.up.fairP), down: round4(market.down.fairP) },
      price: {
        up: finiteOrNull(market.up.price),
        down: finiteOrNull(market.down.price),
      },
      edge: { up: round4(market.up.edge), down: round4(market.down.edge) },
      zScore: { up: round4(market.up.zScore), down: round4(market.down.zScore) },
      bookStatus: market.bookStatus,
      volume: finiteOrNull(market.volume),
      liquidity: finiteOrNull(market.liquidity),
      cash: round2(context.cash),
      equity: round2(context.equity),
      openPositions: (context.openPositions ?? []).map((position) => ({
        outcome: String(position.outcome ?? ''),
        shares: Math.max(0, Math.round(nonNegative(position.shares))),
        avgPrice: round4(nonNegative(position.avgPrice)),
      })),
      contrarian: config.contrarian,
      minConfidence: config.minConfidence,
    };

    const system = prompt ? `${prompt}\n\n${SYSTEM_RULES}` : SYSTEM_RULES;
    return [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify(payload) },
    ];
  }

  /**
   * Aplica os limites que o serviço garante independentemente do modelo:
   * confiança mínima e preço executável do lado escolhido. A confiança
   * original é preservada para auditoria/calibração; quem decide executar
   * (ou não) é o runner.
   */
  private forceHold(
    parsed: ParsedDecision,
    market: MarketRow,
    config: AgentConfig,
  ): ParsedDecision {
    if (parsed.action === 'HOLD') return parsed;

    const side = parsed.action === 'BUY_UP' ? market.up : market.down;
    const price = num(side.price);
    if (price == null || price < MIN_EXECUTABLE_PRICE || price > MAX_EXECUTABLE_PRICE) {
      const label = parsed.action === 'BUY_UP' ? 'UP' : 'DOWN';
      const shown = price == null ? 'sem preço executável' : price.toFixed(3);
      return {
        action: 'HOLD',
        confidence: parsed.confidence,
        sizePct: 0,
        reason: trimReason(
          `HOLD forçado: preço ${label} ${shown} fora da faixa ` +
            `${MIN_EXECUTABLE_PRICE.toFixed(2)}–${MAX_EXECUTABLE_PRICE.toFixed(2)}; ` +
            `modelo: ${parsed.reason}`,
        ),
      };
    }

    if (parsed.confidence < config.minConfidence) {
      return {
        action: 'HOLD',
        confidence: parsed.confidence,
        sizePct: 0,
        reason: trimReason(
          `HOLD forçado: confiança ${parsed.confidence.toFixed(2)} abaixo do mínimo ` +
            `${config.minConfidence.toFixed(2)}; modelo: ${parsed.reason}`,
        ),
      };
    }

    return parsed;
  }
}

/** Extrai e valida o JSON de decisão (aceita cerca markdown e texto ao redor). */
export function parseDecision(content: string): ParsedDecision | null {
  const objectText = extractFirstObject(stripFences(content ?? ''));
  if (!objectText) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(objectText) as unknown;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const record = raw as Record<string, unknown>;
  const action = normalizeAction(record.action);
  const confidence = unitInterval(record.confidence);
  const sizePct = unitInterval(record.sizePct);
  const reason = typeof record.reason === 'string' ? record.reason.trim() : '';

  if (!action || confidence == null || sizePct == null || !reason) return null;
  return { action, confidence, sizePct, reason: trimReason(reason) };
}

/** `1 +` uma lição "Aprendizado da geração" por linha no prompt (auditoria). */
function promptVersionOf(prompt: string): number {
  const lessons = String(prompt ?? '')
    .split(/\r?\n/)
    .filter((line) => /aprendizado da geração/i.test(line)).length;
  return 1 + lessons;
}

function normalizeAction(value: unknown): AgentDecisionResult['action'] | null {
  if (typeof value !== 'string') return null;
  const action = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (action === 'BUY_UP' || action === 'BUY_DOWN' || action === 'HOLD') return action;
  return null;
}

/** Número em [0,1] (aceita string numérica, como alguns modelos devolvem). */
function unitInterval(value: unknown): number | null {
  const parsed = num(value);
  if (parsed == null || parsed < 0 || parsed > 1) return null;
  return round4(parsed);
}

function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return null;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function stripFences(text: string): string {
  return text.replace(/```(?:json)?/gi, '').trim();
}

/** Primeiro objeto `{...}` balanceado, respeitando strings e escapes. */
function extractFirstObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  const text = String(error ?? '');
  return text || 'erro desconhecido';
}

function nonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function round2(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe * 100) / 100;
}

function round4(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe * 10000) / 10000;
}

function trimReason(reason: string): string {
  const text = String(reason ?? '').trim();
  return text.length > MAX_REASON_CHARS ? `${text.slice(0, MAX_REASON_CHARS - 1)}…` : text;
}
