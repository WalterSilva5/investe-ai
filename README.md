# wsi-invest-ai

Assistente pessoal de investimentos com **agente de IA**: organiza carteira, compara renda fixa, acompanha macro (Selic, IPCA, CDI), projeta patrimônio, emite alertas e explica decisões — **sem executar ordens**.

> **Aviso:** ferramenta educacional e analítica. Não é recomendação de investimento, não substitui contador/consultor e não executa operações.

## Demo

**Mesa de previsões (PAPER)** — mercados Up/Down de cripto da Polymarket com livro real, modelo
HAR σ + Student-t ν=5, inventário/hedge, payoff bowtie e **auto-melhoria** dos limites de entrada
com base nos resultados (Brier, gap de calibração e edge realizado vs modelado):

![Mesa de previsões](docs/prints/20-mesa-previsoes.jpeg)

**App nativo (Tauri)** — a mesma mesa rodando na janela nativa do wsi-invest-ai, com backend
lite próprio (porta 9780, banco local) e sem Electron:

![App nativo wsi-invest-ai](docs/prints/25-wsi-nativo.jpeg)

**Laboratório de estratégias (SIMULADO)** — 9 estratégias de regras e IA com prompt, saldo e regras próprias;
ranking por ROI/Brier/drawdown e gate de “candidato a real” (sem ordens reais):

![Laboratório de estratégias](docs/prints/26-torneio-agentes.jpeg)

**Rotina diária** — o desk do dia: panorama, oportunidades pela régua do app, riscos da carteira,
caixa e plano de ação priorizado (cron dias úteis 8h10 gera e notifica):

| Rotina diária | Chat do agente (37 ferramentas) |
|---|---|
| ![Rotina diária](docs/prints/21-rotina-diaria.jpeg) | ![Chat](docs/prints/22-chat.jpeg) |

![Learning — 57 aulas em 11 trilhas](docs/prints/23-ensino.jpeg)

> Todos os prints são do app rodando de verdade (dados de mercado ao vivo; operações em paper).

## Funcionalidades

### Plataforma

- **Multi-tenant** com papéis (`OWNER/ADMIN/MEMBER/VIEWER`) e isolamento testado.
- **Empresas (PJ):** crie e vincule empresas à mesma conta; gerencie PF e PJ trocando de workspace (cada um com carteira e extratos próprios).
- **Auth:** e-mail/senha (Argon2), Google OAuth, JWT + refresh rotativo, **2FA (TOTP)**, troca e reset de senha, **verificação de e-mail (aviso suave)** e **aceite de Termos/Privacidade (v1.0)** no registro.
- **Beta fechado:** convites por e-mail com papel (`/invites`, telas em `/app/settings`), aceite vinculado ao e-mail convidado, isolamento por tenant.
- **Admin** (`ADMIN_EMAILS`): visão geral, usuários, uso de IA, backups (listar/baixar/restaurar) e auditoria.
- **Hardening:** Helmet, rate limit global e no login/registro, CORS configurável, chaves criptografadas.

### Investimentos

- **Carteira:** ativos, contas, transações, posições, alocação e resumo.
- **Renda fixa:** simulação e comparação CDB/LCI/LCA/Tesouro com IR/isenção.
- **Macro:** Selic, IPCA e CDI via BCB (cache).
- **Cotações:** B3 (brapi) e cripto (CoinGecko), atualização manual e agendada.
- **Câmbio e ouro:** USD/BRL, EUR/BRL, GBP/BRL (AwesomeAPI) e ouro (gold-api) com conversão para BRL.
- **Análise:** runway, projeção de patrimônio e rebalanceamento.
- **Tracking de ações:** gráfico único (preço, MM20/MM50, suportes/resistências), RSI, volatilidade, resumo com perspectiva e ganho/risco.
- **Analista de dicas:** análise geral — varre o universo, identifica o padrão atual de cada papel e ranqueia pelo histórico desse padrão (acerto e retorno em 10/20 pregões), com comparação entre padrões.
- **Aprendizado:** registra os sinais que o app gera, mede o acerto depois de ~14 dias e calibra o score pelas regras que mais acertam.
- **Descobertas:** varre um universo curado (B3, EUA e cripto), pontua técnica + ganho/risco + histórico do padrão e mantém a watchlist (cron semanal + manual).
- **Alertas** de alocação e macro.
- **Extratos bancários:** importação de **OFX/CSV/PDF** (upload ou colar) com categorização automática, entradas, saídas, saldo, resumo por categoria e **conciliação com a carteira**.
- **Importação CSV** e **relatórios CSV/PDF**.

### Agente de IA

- **Multi-provedor** (OpenCode padrão, OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Together, Gemini, LM Studio, Ollama).
- **Tools determinísticas** (carteira, macro, renda fixa, notas, memória, análise) com **citação de fonte e data**.
- **Streaming (SSE)** token a token, com fallback.
- **Perfis de agente** (geral, renda fixa, planejador, macro, cripto, day trade) — cada um com prompt e ferramentas próprios.
- **Memória do agente** (`remember`/`search_memory`) e **notas** (`search_documents`).
- **Insights periódicos**: dicas geradas por IA a partir de **notícias (RSS, com tier de confiabilidade e ceticismo de mídia)** + **indicadores (Selic/IPCA/CDI)** + **carteira**, com painel dedicado, **filtro por categoria**, **badge de não lidos** e **digest por e-mail**.
- **Radar de oportunidades**: analisa narrativas (IA, cripto, metaverso, NFTs, chips, energia…) com **atenção, hype risk, estágio do ciclo, riscos, sinais de confirmação/invalidação e regras de saída** — sem recomendar compra/venda.
- **Radar contrário**: varre o universo + carteira atrás do que **caiu e dá sinal de virada** (RSI em sobrevenda, suporte próximo, ganho/risco e repique), com nota de reversão — e **simulação "seguindo o agente"** em cada item (backtest mensal de 24 meses com a mesma régua: agente × compra-e-segura × CDI, cache 12h).
- **Ciclo do halving (BTC/ETH)**: dias até o próximo halving (estimado), fase do ciclo e referência histórica dos ciclos anteriores (dias do halving ao topo, drawdown seguinte).
- **Oportunidades de negócio**: usa seu perfil (skills, experiência, formação) para gerar caminhos de negócio com **fit, primeiros passos e validação barata**.
- **Chat global**: widget flutuante em qualquer tela (com atalho para a tela cheia), markdown, parar e raciocínio visível; o agente consulta a leitura técnica de qualquer ticker e **cadastra papéis na watchlist de Descobertas**.
- **Prompts versionados** com avaliação automática (conjunto dourado) e ativação com rollback — o chat usa a versão ativa.
- **Auto-ajuste de prompt (autonomia L5)**: ciclos diários que redigem candidato corrigindo falhas medidas, avaliam e promovem só com margem sobre o baseline; o resultado fica no feed de Insights.
- **Swarm**: segunda-feira roda o ciclo para **todos os perfis em paralelo** (cada agente cuidando do próprio prompt), com relatório único.
- **Análise de imagens no chat**: anexo/paste de imagem; modelo com visão nativa enxerga direto, sem visão usa duas etapas (`AI_VISION_MODEL`) ou OCR local (tesseract) — degrada com elegância.
- **Assistente financeiro**: página **Finanças** cadastra caixa pessoal e da empresa (saldo, reserva, receitas/despesas). O contexto de caixa entra no system prompt de TODA conversa e a ferramenta `get_cash_position` dá detalhes — dicas de aporte passam a respeitar o que existe de caixa (nunca acima do disponível, reserva antes de risco, capital de giro da empresa preservado).
- **Rotina diária** (`/app/daily`): o desk do dia em uma tela — panorama (índices/cripto com variação), oportunidades pela régua do app (Analista + Radar contrário, com ganho/risco), riscos da carteira (concentração, estresse −30%, correlação dominante), caixa e **plano do dia acionável** (checklist com prioridade e destino no app). Cron dias úteis 8h10 gera sozinho, salva como documento e notifica.
- **Ferramentas de análise combinada no chat**: `compare_assets` (X ou Y, mesma régua), `correlation` (diversificação real), `portfolio_backtest` ("e se eu tivesse investido X%…"), e escritura financeira pelo chat (`add_finance_entry`, `update_cash`).
- **Simulações de prompt por classe**: backtest (`/prompts/sim/*`) mede qual instrução prevê melhor a direção futura por classe de ativo (banco, commodity, tech…) e a vencedora entra no chat automaticamente.
- **Módulo de ensino**: 57 aulas em 11 trilhas (fundamentos, renda fixa, ações, FIIs/fundos, análise técnica avançada, macro e cenário, risco, psicologia, cripto, internacional, **day trade & viver de trading**) — cada aula com nível, tempo estimado, objetivos, 5–6 seções de teoria densa, exemplo ao vivo com dados reais, exercício corrigido na hora, takeaways e navegação anterior/próxima; progresso por trilha, barra de % e botão "continuar de onde parou".
- **Notificações de oportunidades quentes**: sino no app com badge + painel e **notificações do navegador** quando surgir veredito `Oportunidade` ou `Reversão forte` (cron diário de varredura, dedupe por dia).
- **Mesa de previsões (PAPER)**: mercados Up/Down 5m/15m da Polymarket (BTC/ETH/SOL/XRP) com livro real (CLOB), modelo **HAR σ + Student-t ν=5**, edge vs fees, enter-and-hold até liquidação, inventário/hedge, payoff bowtie, carteira com Brier e **auto-melhoria** dos limites de entrada baseada nos resultados (amostra ≥20, passos limitados, 1×/h).
- **Laboratório de estratégias (SIMULADO)**: estratégias de **regras** e **IA** com prompts, saldo (US$ 1.000) e configurações próprias rodando em paralelo; **teste automático com duração** (1/3/5/15/30/60/120 min) que para ao encontrar uma boa candidata, **auto-loop com otimização dirigida**, ranking por retorno/calibração/queda e holdout recente, página `/app/prediction/agents`. O runner limita vantagem extrema, mostra “—” para estratégia sem amostra e o teste para ao encontrar uma boa candidata (≥15 operações encerradas). Nenhuma ordem real é executada.
- **Tema desk**: dark navy + verde, títulos com marcador, números em mono, cards/painéis densos e tabelas escuras; o tema claro continua no toggle do menu.
- **Paper trading (L2)**: propostas com justificativa executadas em carteira simulada, comparadas com CDI; sem dinheiro real.
- Quota mensal, histórico de conversas, passos visíveis e auditoria.

## Stack

- **Back:** NestJS 11 · Prisma 6 · SQLite · Swagger.
- **Front:** Angular 20 · PrimeNG 20 (Aura) · ECharts (ngx-echarts) · primeicons.
- **IA:** OpenAI SDK (adaptador compatible), SSE.
- **Infra:** local-first, sem Docker (SQLite em arquivo).

## Início rápido

```bash
git clone https://github.com/WalterSilva5/investe-ai.git && cd investe-ai
./scripts/install.sh    # instala dependências, cria .env, banco e usuários demo
./scripts/up.sh         # sobe API (3000) e front (4200)
```

Pré-requisito: **Node 20+**. Sem Docker — SQLite em arquivo.

Abra **http://localhost:4200** e entre com um dos usuários do seed:

| E-mail | Senha | Perfil |
|---|---|---|
| `admin@wsi.local` | `admin123` | admin (acesso a `/admin`) |
| `demo@wsi.local` | `demo123` | carteira de exemplo (ações, FIIs, ETF, cripto e renda fixa) |

- **API:** http://localhost:3000/api · **Swagger:** http://localhost:3000/api/docs
- O chat precisa de uma chave de IA: configure `OPENCODE_API_KEY` (ou outro provedor) em `back/.env`. Sem chave, o resto do app funciona normalmente.
- `AUTH_ENABLED=false` (padrão no modo local) abre o app sem login; defina `=true` para exigir.

Manualmente, se preferir:

```bash
cd back && cp .env.example .env   # edite segredos e OPENCODE_API_KEY
cd back && npm install && npx prisma db push && npm run seed && npm run build
cd back && nohup node dist/main > /tmp/wsi-api.log 2>&1 &
cd ../front && npm install && npm start -- --host 0.0.0.0
```

## App nativo (Tauri)

O mesmo produto roda como aplicativo nativo leve (Tauri v2 + WebView do sistema), com a UI
Angular servida pelo backend NestJS **lite** na mesma origem — sem Electron e sem `ng serve`.

```bash
./scripts/build-tauri.sh                 # Angular + backend lite + template.db + CLI
cd desktop-tauri && npm run dev          # abre a janela nativa
# ou, para gerar o binário:
cd desktop-tauri && npx tauri build --no-bundle
```

- Janela em **http://127.0.0.1:9780** (API + UI na mesma porta), banco em
  `~/.config/wsi-invest-ai/wsi-invest-ai.db` e log do sidecar em
  `~/.config/wsi-invest-ai/tauri-sidecar.log`.
- O backend lite carrega os módulos do app **sem o AuthModule** (`AUTH_ENABLED=false`, tenant
  `local`): carteira, mercado, análise, rotina, ensino, paper e a **mesa de previsões**.
- A mesa opera em paper pelo cron do próprio sidecar (`*/1` para a estratégia e `*/10` para a
  auto-melhoria), mesmo com a janela fechada.
- Atalho KDE: `scripts/wsi-invest-ai-desktop.sh` (o `.desktop` instalado aponta para ele).

## Instalar com um agente de IA

Clone o repositório, abra o agente (OpenCode, Claude Code, Cursor, Copilot…) na pasta e cole:

```text
Instale e rode o projeto wsi-invest-ai que está nesta pasta:
1. Leia o README.md (seção "Início rápido") e docs/10-api.md para entender a estrutura.
2. Execute ./scripts/install.sh. Se algum passo falhar, diagnostique e corrija antes de seguir.
3. Configure a chave de IA: preencha OPENCODE_API_KEY em back/.env (me pergunte o valor se não tiver).
4. Suba com ./scripts/up.sh e valide: curl http://localhost:3000/api/health deve responder {"status":"ok"}.
5. Me devolva os links do app (4200), da API (3000) e as credenciais de demo.
Regras: não edite código-fonte, não faça commit/push, não exponha chaves. Se algo exigir
decisão minha, pare e pergunte.
```

O agente também é útil depois da instalação: os docs `docs/*.md` descrevem cada módulo e o
`scripts/self-maintenance.sh` roda testes/builds e corrige falhas de forma isolada (worktree,
sem push automático).

## Prints

| Visão geral | Carteira |
|---|---|
| ![Visão geral](docs/prints/01-visao-geral.jpeg) | ![Carteira](docs/prints/02-carteira.jpeg) |

| Análise (aporte do dia) | Chat do agente |
|---|---|
| ![Análise](docs/prints/03-analise.jpeg) | ![Chat](docs/prints/04-chat.jpeg) |

| Diário | Radar de oportunidades |
|---|---|
| ![Diário](docs/prints/05-diario.jpeg) | ![Radar](docs/prints/06-radar.jpeg) |

| Tracking de ações | Analista de dicas |
|---|---|
| ![Tracking](docs/prints/07-tracking.jpeg) | ![Analista](docs/prints/08-vidente.jpeg) |

| Resumo e perspectiva (tracking) | Descobertas |
|---|---|
| ![Resumo](docs/prints/09-tracking-resumo.jpeg) | ![Descobertas](docs/prints/10-descobertas.jpeg) |

| Chat flutuante (global) | Radar — oportunidades em queda |
|---|---|
| ![Chat flutuante](docs/prints/11-chat-flutuante.jpeg) | ![Reversão](docs/prints/12-reversao.jpeg) |

| Ciclo do halving (BTC) | Prompts do agente |
|---|---|
| ![Halving](docs/prints/13-halving.jpeg) | ![Prompts](docs/prints/14-prompts.jpeg) |

| Módulo de ensino (Aprender) | Finanças (caixa PF + PJ) |
|---|---|
| ![Ensino](docs/prints/15-ensino.jpeg) | ![Finanças](docs/prints/16-financas.jpeg) |

| Simulador | Paper trading |
|---|---|
| ![Simulador](docs/prints/17-simulador.jpeg) | ![Paper](docs/prints/18-paper.jpeg) |

| Notificações de oportunidades |
|---|
| ![Notificações](docs/prints/19-notificacoes.jpeg) |

| Mesa de previsões (PAPER) | Rotina diária |
|---|---|
| ![Mesa de previsões](docs/prints/20-mesa-previsoes.jpeg) | ![Rotina diária](docs/prints/21-rotina-diaria.jpeg) |

| Chat / análise | Learning (57 aulas) |
|---|---|
| ![Chat](docs/prints/22-chat.jpeg) | ![Ensino](docs/prints/23-ensino.jpeg) |

| Simulador de investimentos |
|---|
| ![Simulador](docs/prints/24-simulador.jpeg) |

| App nativo (Tauri) | Laboratório de estratégias (PAPER) |
|---|---|
| ![App nativo](docs/prints/25-wsi-nativo.jpeg) | ![Torneio](docs/prints/26-torneio-agentes.jpeg) |

## Estrutura

```
wsi-invest-ai/
├── back/          # API NestJS + Prisma (SQLite em prisma/dev.db)
├── front/         # SPA Angular
├── docs/          # documentação
└── scripts/       # up.sh, backup.sh, restore.sh
```

## Documentação

| Documento | Conteúdo |
|---|---|
| [Visão geral](docs/00-visao-geral.md) | problema, escopo, princípios, métricas |
| [Arquitetura](docs/01-arquitetura.md) | camadas, multi-tenant, IA, fluxo |
| [Plano de desenvolvimento](docs/02-plano-desenvolvimento.md) | fases, tarefas, critérios de aceite |
| [Módulos](docs/03-modulos.md) | catálogo back/front + status |
| [Modelo de dados](docs/04-modelo-dados.md) | entidades, relações, regras |
| [IA e provedores](docs/05-ia-provedores.md) | registry, roteamento, tools, guardrails |
| [Segurança e LGPD](docs/06-seguranca-lgpd.md) | ameaças, isolamento, privacidade |
| [ADRs](docs/07-adr.md) | decisões arquiteturais |
| [Roadmap](docs/08-roadmap.md) | MVP, beta, pós-MVP |
| [Ambiente local](docs/09-ambiente-local.md) | como rodar, backup |
| [API](docs/10-api.md) | referência de endpoints |
| [Agente de IA](docs/11-agente-de-ia.md) | arquitetura, tools, memória, streaming |
| [Radar de oportunidades](docs/12-oportunidades.md) | narrativas, ciclo de hype, risco e ética |
| [Oportunidades de negócio](docs/13-negocios.md) | perfil profissional, tipos de negócio e geração de ideias |
| [App nativo (Tauri)](docs/16-desktop-tauri.md) | shell Tauri, sidecar lite, banco local e build |
| [Laboratório de estratégias](docs/17-torneio-agentes.md) | estratégias de regras/IA, saldo, ranking, otimização e critérios |

## Scripts

| Script | O que faz |
|---|---|
| `scripts/up.sh` | Sobe API + front (SQLite, sem Docker) |
| `scripts/backup.sh` | Backup do SQLite `dev.db` (retém 7 dias; também roda no cron diário 2h da API) |
| `scripts/restore.sh` | Restaura a partir de um `.db` (mesma operação do `POST /backup/restore` na tela Admin) |
| `scripts/build-tauri.sh` | Prepara o app nativo (Angular + lite + template + CLI) |
| `scripts/wsi-invest-ai-desktop.sh` | Abre a janela nativa Tauri |

## Variáveis principais (`back/.env`)

```env
DATABASE_URL=file:./dev.db
JWT_ACCESS_SECRET=...        JWT_REFRESH_SECRET=...
GOOGLE_CLIENT_ID=...         GOOGLE_CLIENT_SECRET=...
OPENCODE_API_KEY=...         OPENCODE_MODEL=deepseek-v4-pro
AI_ENCRYPTION_KEY=...        AI_MONTHLY_TOKEN_QUOTA=200000
ADMIN_EMAILS=...             CORS_ORIGINS=...
BRAPI_TOKEN=                 ENABLE_CRON=true
```

## Testes

```bash
cd back && npm test   # 10 testes: renda fixa, isolamento multi-tenant, projeção
```

## Próximo

- Perfis de agente (prompts/tools por papel).
- RAG com embeddings (hoje é busca textual).
- Moedas múltiplas e cotações internacionais.
- Exposição a usuários externos (túnel/TLS, backup agendado, termos/privacidade).
