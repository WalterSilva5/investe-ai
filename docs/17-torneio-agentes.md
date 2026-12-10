# Laboratório de estratégias (SIMULADO)

> **Nomenclatura:** na interface, cada participante é uma **estratégia**; no código, o modelo
> Prisma continua `PredictionAgent` (nome técnico legado). "Paper" na interface virou **Simulado**.

A mesa de previsões evoluiu de uma estratégia única para um **laboratório de estratégias simuladas**:
cada estratégia tem tese/prompt, saldo e configuração próprios, todas observam o mesmo snapshot
de mercado e competem por resultado. O objetivo é descobrir, com dados, qual combinação de
regras/prompt merece uma avaliação manual para uso real — **sem executar ordem real**.

## Famílias de estratégias

| Família | Como decide | Custo | Para que serve |
|---|---|---|---|
| `quant` | Regras determinísticas (`strategy.ts`): edge líquido, faixa de preço, risco, atraso de entrada, contrário | zero tokens | baseline rápido e comparável |
| `llm` | Prompt da estratégia + números do mercado; resposta JSON `BUY_UP`/`BUY_DOWN`/`HOLD` | tokens do provedor | testa tese, seletividade e calibração do prompt |

Presets iniciais (9): `edge-hunter`, `conservative`, `aggressive`, `contrarian`, `late-window`,
`price-band` (quant) e `macro-skeptic`, `momentum-scout`, `contrarian-analyst` (LLM).

Cada estratégia começa com **US$ 1.000 simulados**. O risco por entrada (`riskPct`) limita o custo ao
percentual do equity; `maxShares` e o caixa disponível são tetos adicionais.

## Modelo de dados

- `PredictionAgent`: identidade, prompt, config, geração, pai, banca, caixa/equity e contadores.
- `PredictionAgentTrade`: BUY/SETTLE com custo, proceeds, PnL, fairP de entrada e resolução.
- `PredictionAgentSnapshot`: retrato periódico do equity para a curva e o drawdown.
- `PredictionAgentDecision`: decisão auditável do agente LLM (uma por slug), com confiança,
  tamanho, motivo, resposta crua e tokens.
- `PredictionEvolution`: trilha de cada rodada (ranking, aposentados, filhos, campeão).

A contabilidade é derivada das trades por `agent.ledger.ts` (`computeLedger`), não de campos
cacheados: caixa, equity, PnL realizado, Brier, win rate, drawdown e posições abertas.

## Runner

A busca automática é uma **sessão com duração** (`PredictionTournamentRun`), iniciada pela página
ou por `POST /prediction/tournament/start` com `durationMin` (1–240). Enquanto a sessão está
`RUNNING`, o `AgentTournamentService` roda um ciclo por minuto:

1. Busca **uma vez** os mercados de cada par ativo/janela e compartilha com todos os agentes.
2. Liquida mercados vencidos (SETTLE com custo/proceeds/PnL e resolução).
3. Para cada agente, decide e executa no máximo uma entrada por slug (ou `maxTradesPerWindow`).
4. Quant: `decideActions` com a config do agente; contrário inverte o lado do edge.
5. LLM: `AgentLlmService` chama o provedor, registra a decisão (inclusive HOLD) e só executa
   `BUY_*` com confiança ≥ `minConfidence`.
6. Atualiza estatísticas e snapshot (no máximo a cada 5 min).

Fora de uma sessão o runner **não roda sozinho**; o botão "Rodar ciclo" continua para um teste
pontual. A sessão termina quando:

- encontra um agente **promissor** (amostra ≥ 15, ROI > 0, Brier ≤ 0,25, drawdown ≤ 20% e
  win rate ≥ 52%) ou **candidato a real** (readiness completo, 50 liquidações);
- o tempo acaba (`EXPIRED`);
- o usuário clica em **Parar teste** (`STOPPED`).

O resumo guarda ciclos, trades, liquidações, campeão, agente encontrado, motivo da parada e o
último ciclo (com `skipReasons`). O clique manual durante o cron entra na mesma rodada em
andamento, sem duplicar trades.

### Auto-loop com evolução

Ao iniciar pela página, marque **Repetir com evolução** e escolha **gerações** (2/3/5). Ao expirar
uma sessão sem encontrado, o `AgentTournamentService`:

1. roda a evolução dirigida (`AgentEvolutionService.run(..., 'auto')`);
2. abre automaticamente a próxima sessão com a mesma duração (`loopGeneration + 1`);
3. repete até achar um promissor/candidato, até `maxGenerations` ou até você clicar em
   **Parar loop**.

A evolução usa o **pior bucket** (lado, edge, preço ou ativo) para escolher a mutação e registra
o motivo em `PredictionEvolution.summary.changes`. O gate **promissor** usa a janela recente de
até 20 liquidações e o limite inferior de Wilson; o **campeão** só é escolhido entre agentes com
amostra recente ≥ 15 (se nenhum chegar lá, cai no melhor score ativo). O gate **candidato a real**
continua em 50 liquidações + checklist completo.

A antiga auto-melhoria da mesa (`TuningService`) fica desligada quando `PREDICTION_TOURNAMENT=true`;
o card da mesa aponta para o laboratório.

Agentes são processados com concorrência limitada (3) para não estourar CLOB/LLM.

O resumo de cada ciclo devolve `skipReasons` (por exemplo `posicionado`, `llm_decidiu`,
`sem_edge`, `fora_da_faixa`, `sem_tamanho`, `sem_livro`, `janela_nova`) para a UI explicar
por que um ciclo pode terminar com 0 trades: a posição é mantida até a liquidação e cada slug
entra no máximo `maxTradesPerWindow` vezes. Um clique manual durante o cron **entra na rodada
em andamento** e devolve o mesmo resultado, em vez de abrir uma segunda rodada.

O cron só roda tenants com carteira e a página espera o workspace ser resolvido antes de
consultar a API — isso evita semear agentes em um tenant “fantasma” (ex.: Local sem portfólio).

## Calibração e overconfidence

O diagnóstico de 220 liquidações mostrou que o modelo acertava **72,5%** na faixa de edge
**0,02–0,05**, mas caía para **32%** quando o edge passava de 0,10 — sinal de fair value
overconfident nos extremos. Por isso:

- `maxEdge` (padrão **0,06**) ignora entradas em que o edge do modelo é grande demais;
- `probShrink` (padrão **0,8**) encolhe o fair value em direção ao preço de mercado; o
  **Contrário** é preservado em 1 (a tese dele é o edge negativo);
- o preset **Calibrado** usa `probShrink=0,55`, edge 0,01–0,06, faixa 55–80¢, ETH/SOL e 5m,
  mirando exatamente a faixa em que o modelo acerta mais;
- agentes sem liquidação mostram **“—”** no win rate (não 0,00%);
- o **campeão** é o melhor score ativo com amostra recente ≥15; se nenhum chegou lá, cai no
  melhor score ativo e o checklist mostra a amostra, sem esconder um promissor atrás de um
  veterano pior.

O gate **promissor** da busca usa **15 liquidações**; o gate **candidato a real** continua
exigindo 50 liquidações e todos os critérios.

## Ranking e prontidão

`score = ROI − 0,5·drawdown − penalidade de Brier + amostra + ajuste de win rate`.

O gate de **candidato a real** exige:

| Critério | Alvo |
|---|---|
| Amostra liquidada | ≥ 50 |
| ROI | > 0% |
| Brier | ≤ 0,250 |
| Drawdown | ≤ 20% |
| Win rate | ≥ 52% |

Enquanto não passa em tudo, a estratégia fica **em testes** e o painel mostra uma faixa âmbar com o
que falta. Ao passar, o selo vira **pronta para avaliação real** e a faixa fica verde, com o próximo
passo para uso real. O selo é educacional: não é
recomendação e não dispara ordem.

## Evolução

`AgentEvolutionService` roda pelo botão **Gerar variações** (e, se `AGENT_EVOLUTION_AUTO=true`,
também de hora em hora), com no mínimo 20 liquidações por agente elegível. No desktop o padrão
é manual, para a coorte só mudar quando você pedir:

- Mantém os melhores; aposenta o terço pior.
- Cria até 2 filhos dos melhores com `mutateConfig` (passos pequenos e limites rígidos) e,
  para LLM, `buildPromptLesson` (lição de calibração/ROI anexada ao prompt).
- Limita a 10 agentes ativos no tenant.
- **Congela** o campeão se ele já estiver `ready` (não gera filhos nem aposenta).
- Registra tudo em `PredictionEvolution`.

## API

| Método | Rota | Uso |
|---|---|---|
| GET | `/prediction/agents` | overview, ranking, campeão, última evolução |
| GET | `/prediction/agents/:id` | detalhe, trades, snapshots, decisões, posições |
| POST | `/prediction/agents` | cria agente (preset ou config/prompt) |
| PATCH | `/prediction/agents/:id` | nome, status, prompt, config |
| DELETE | `/prediction/agents/:id` | aposenta |
| POST | `/prediction/agents/run` | roda um ciclo (opcional `agentId`) |
| POST | `/prediction/agents/evolve` | roda a evolução agora |
| POST | `/prediction/agents/:id/export` | exporta a estratégia como perfil em `/app/prompts` |
| GET | `/prediction/agents/export/ranking?format=csv\|json` | baixa o ranking (CSV abre no Excel; JSON traz tese/config) |
| GET | `/prediction/agents/:id/export-data?section=all&format=json` | baixa a estratégia com os dados de análise |
| GET | `/prediction/tournament/session` | busca ativa e última busca |
| POST | `/prediction/tournament/start` | inicia busca (`durationMin` 1–240, `autoLoop`, `maxGenerations`) |
| POST | `/prediction/tournament/stop` | para a busca ativa |

## UI

`/app/prediction/agents` (“Laboratório de estratégias” no menu). A tela foi reescrita sem jargão:

- **Duas telhas de ajuda no final da página**: *Como funciona* (teste simulado, decisão,
  resultado, duração) e *Como usar de verdade* (esperar o selo, começar pequeno, execução manual,
  risco). O passo a passo tem âncora (`#como-usar`) para os avisos de prontidão.
- **Teste automático**: duração (1/3/5/15/30/60/120 min), tempo restante, rodadas/operações/
  encerradas, “Repetir e otimizar”, tentativas e botão **Parar teste**. Quando a melhor estratégia
  já atendia aos critérios antes do teste, a tela explica que nenhuma operação nova foi necessária.
- **Melhor estratégia**: nome, tipo (**Regras** ou **IA**), versão, situação, KPIs (Pontuação,
  Saldo, Retorno, Calibração, Queda máxima, Encerradas) e **Critérios para avançar** com meta.
  Ao atingir todos, aparece o selo **Pronta para avaliação real** e a faixa verde
  **PRONTA PARA AVALIAÇÃO COM DINHEIRO REAL**, com o próximo passo e link para o passo a passo.
  Enquanto falta algo, uma faixa âmbar mostra exatamente o que falta (ex.: “Faltam 28 operações
  encerradas”) e leva ao mesmo passo a passo.
- **Ranking**: estratégia, saldo, retorno, acertos, calibração, queda, operações, pontos e situação;
  aposentadas ficam ocultas por padrão e há o filtro **Mostrar aposentadas**.
- **Detalhe**: como a estratégia decide, evolução do saldo, resumo, posições, operações recentes e
  decisões da IA.

## Exportar como perfil (laboratório → agente)

O botão **Exportar como perfil** (na melhor estratégia e no detalhe) chama
`POST /prediction/agents/:id/export` e cria/atualiza um perfil `lab-*` em
`/app/prompts` com a tese (prompt), a config e o resultado simulado da estratégia
(pontuação, ROI, calibração, encerradas). A exportação entra como **candidato** —
nunca ativa sozinho: avaliação e ativação continuam manuais na tela de prompts
(`?profile=lab-*` abre o perfil direto). Reexportar a mesma estratégia atualiza o
mesmo candidato em vez de duplicar. Links cruzados: lab → prompts (botão e faixa
"Como usar de verdade") e prompts → lab (cabeçalho da página).

## Exportar dados (CSV/JSON)

Além do perfil, o laboratório exporta os dados brutos de análise:

- **Ranking** (cabeçalho da tabela): **CSV** baixa todas as estratégias com métricas
  (saldo, lucro, retorno, acertos, calibração, queda, pontos, prontidão); **JSON**
  inclui ainda tese, config e critérios de cada uma.
- **Detalhe da estratégia**: **Operações CSV** baixa o histórico de trades;
  **JSON completo** traz resumo + operações + evolução do saldo + decisões da IA.
- Rotas: `GET /prediction/agents/export/ranking?format=csv|json` e
  `GET /prediction/agents/:id/export-data?section=summary|trades|snapshots|decisions|all&format=csv|json`
  (CSV exige uma seção; `all` só em JSON). CSV usa `;` e BOM para abrir direto no Excel.

Tudo rotulado **SIMULADO**; nenhuma ordem real é enviada.

## Flags

```env
PREDICTION_TOURNAMENT=true   # desliga o cron da mesa antiga
PREDICTION_AGENTS_AUTO=true  # tick da sessão ativa a cada minuto
AGENT_EVOLUTION_AUTO=false   # evolução manual pelo botão (o desktop usa false)
```

No desktop Tauri, `main-lite.ts` liga o laboratório por padrão; a mesa antiga fica como inspetor
manual (“Rodar uma rodada”).
