/**
 * Currículo do módulo de ensino: lições com teoria, exemplo com DADOS REAIS do
 * app e exercício validado ao vivo. O conteúdo é autoral (didática própria);
 * fontes externas (ex.: ebook) podem ser anexadas por lição via `sources`.
 */

export type ExerciseType = 'trend' | 'support' | 'resistance' | 'rsi-zone' | 'ratio' | 'quiz' | 'halving-days';

export interface LessonSection {
  title: string;
  text: string;
}

export type LessonLevel = 'iniciante' | 'intermediário' | 'avançado';

export interface Lesson {
  id: string;
  emoji: string;
  title: string;
  summary: string;
  /** Trilha de formação; quando ausente, deriva do prefixo do id (cripto/ ou fundamentos). */
  track?: string;
  /** Nível da aula (para ordenar o caminho de estudo). */
  level?: LessonLevel;
  /** Tempo estimado de leitura em minutos. */
  minutes?: number;
  /** O que o aluno vai conseguir fazer depois da aula. */
  objectives?: string[];
  /** Pontos para levar da aula (resumo acionável). */
  takeaways?: string[];
  sections: LessonSection[];
  /** Símbolo real usado no exemplo e no exercício (dados do app). */
  symbol: string;
  exercise: {
    type: ExerciseType;
    question: string;
    hint: string;
    /** Opções quando o tipo é de múltipla escolha. */
    choices?: string[];
    /** Resposta fixa para quizzes conceituais (sem dados de mercado). */
    answer?: string;
    /** Explicação do gabarito (quiz). */
    explanation?: string;
  };
  sources: string[];
}

export const LESSONS: Lesson[] = [
  {
    id: 'leitura-grafico',
    emoji: '📈',
    title: 'Como ler um gráfico de preço',
    summary: 'Eixos, janela de tempo e o que o preço está contando.',
    level: 'iniciante',
    minutes: 8,
    objectives: [
      'Escolher a janela certa antes de concluir tendência',
      'Diferenciar linha de candles e saber quando usar cada um',
      'Listar o que o gráfico NÃO diz (fundamento e cenário)',
    ],
    takeaways: [
      'Janela muda a leitura: 1 mês ≠ 1 ano',
      'Candle = conflito do dia; linha = direção',
      'Preço é 1 das 3 pernas (gráfico+fundamento+cenário)',
    ],
    sections: [
      {
        title: 'Os dois eixos',
        text: 'No eixo horizontal está o TEMPO (dias, semanas) e no vertical o PREÇO. Cada ponto é o fechamento de um pregão. Antes de qualquer análise, escolha a janela: 30 dias mostra o curtíssimo prazo, 1 ano mostra o ciclo. A mesma ação parece "em queda" em 1 mês e "em alta" em 5 anos — a janela é parte da análise.',
      },
      {
        title: 'Linha vs candles',
        text: 'A linha de fechamento é o suficiente para começar. Candlesticks mostram abertura, máxima, mínima e fechamento de cada dia: o corpo é a abertura→fechamento e as pavias são as extremidades. Corpo verde/azul = dia de alta; vermelho = dia de baixa. Candles servem para ver CONFLITO do dia; a linha serve para ver DIREÇÃO.',
      },
      {
        title: 'O que o gráfico não diz',
        text: 'Gráfico mostra o que JÁ aconteceu. Ele não sabe se a empresa vai bater lucro, se o governo vai mudar a regra ou se vem notícia. Por isso preço é uma das três pernas da análise (com fundamentos e cenário) — nunca a única.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'trend',
      question: 'Olhando o gráfico ao lado (e a leitura de tendência do app), qual é a tendência atual deste papel?',
      hint: 'Pense no conjunto: o preço está acima ou abaixo das médias? Os topos e fundos estão subindo ou descendo?',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'suporte-resistencia',
    emoji: '🧱',
    title: 'Suporte e resistência',
    summary: 'As zonas onde o preço costuma parar — e o que acontece quando rompe.',
    level: 'iniciante',
    minutes: 10,
    objectives: [
      'Identificar S1 e R1 no Tracking',
      'Explicar por que rompimento fraco volta para dentro',
      'Calcular ganho/risco com os níveis',
    ],
    takeaways: [
      'Suporte = memória de compradores; resistência = de vendedores',
      'Nível muito testado enfraquece',
      'Ganho/risco ruim = esperar, mesmo com vontade',
    ],
    sections: [
      {
        title: 'O que são',
        text: 'SUPOORTE é uma zona de preço onde historicamente aparecem compradores e a queda desacelera (um "piso"). RESISTÊNCIA é onde aparecem vendedores e a alta desacelera (um "teto"). Eles surgem de topos e fundos anteriores: onde muita gente comprou/vendeu, aquela região fica na memória do mercado.',
      },
      {
        title: 'Por que funcionam (e quando falham)',
        text: 'Eles funcionam porque convergem decisões de muita gente (quem ficou no prejuízo quer sair no empate, quem vendeu quer recomprar). Mas não são leis: NOTÍCIAS E CICLOS rompem níveis. Rompimento com volume forte costuma continuar; rompimento fraco ("falso rompimento") volta para dentro. Regra prática: nível testado várias vezes fica mais fraco, não mais forte.',
      },
      {
        title: 'Como o app calcula',
        text: 'O Tracking marca S1–S3 e R1–R3 com mínimas e máximas locais agrupadas — são REFERÊNCIAS para você observar, não ordens. Se o preço está a 1% de um suporte, o ganho até a resistência é pequeno e o risco até o piso grande: a relação ganho/risco ruim é o sinal para esperar.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'support',
      question: 'Qual é o preço do suporte mais próximo (S1) deste papel agora? (com tolerância de 3%)',
      hint: 'Veja a linha tracejada verde "S1" no gráfico e a linha "Suporte" no card de níveis.',
    },
    sources: ['conteúdo autoral do app', 'método de mínimas/máximas locais do Tracking'],
  },
  {
    id: 'tendencia-medias',
    emoji: '🧭',
    title: 'Tendência e médias móveis',
    summary: 'MM20 e MM50: a direção "oficial" do papel e como ler cada combinação.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Classificar alta/baixa/lateral por MM20/MM50',
      'Evitar operar lateral como se fosse tendência',
      'Separar leitura (o que é) de gatilho (o que muda)',
    ],
    takeaways: [
      'Preço>MM20>MM50 = alta; inverso = baixa',
      'Lateral é a mais perigosa para iniciante',
      'Média diz o momento, não o fundo',
    ],
    sections: [
      {
        title: 'O que é uma média móvel',
        text: 'A MM20 é o preço médio dos últimos 20 pregões — uma linha suavizada que anda junto com o preço. MM50 = 50 pregões. Serve para responder uma pergunta simples: o preço médio recente está SUBINDO ou DESCENDO?',
      },
      {
        title: 'As três tendências',
        text: 'ALTA: preço acima da MM20 e MM20 acima da MM50 (escalera subindo). BAIXA: preço abaixo da MM20 e MM20 abaixo da MM50. LATERAL: médias cruzadas ou preço no meio — sem direção definida. Tendência lateral é a mais perigosa para iniciante: parece oportunidade dos dois lados e não é nenhum.',
      },
      {
        title: 'Erro clássico',
        text: '"Está barato" não significa tendência de alta. Papel 40% abaixo da MM50 pode continuar caindo — médias não criam piso. Elas dizem QUAL É O MOMENTO, não qual é o fundo. Por isso o app separa "leitura" (o que é) de "gatilho" (o que faria mudar).',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em VALE3: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'trend',
      question: 'Qual é a tendência atual de VALE3 segundo a leitura de médias do app?',
      hint: 'Preço acima/abaixo da MM20 e da MM50 — a resposta é alta, baixa ou lateral.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'momentum-rsi',
    emoji: '🌡️',
    title: 'Momentum e RSI',
    summary: 'O termômetro 0–100 e por que sobrevenda não é "sinal de compra".',
    level: 'iniciante',
    minutes: 10,
    objectives: [
      'Ler a zona do RSI (70/30)',
      'Explicar por que sobrevenda não é compra',
      'Combinar RSI+suporte+tese antes de observar',
    ],
    takeaways: [
      'RSI = velocidade, não fundo',
      'RSI pregado <30 acontece em queda estrutural',
      'Use o Radar contrário como treino',
    ],
    sections: [
      {
        title: 'O que o RSI mede',
        text: 'RSI (14) compara a força das altas contra as baixas dos últimos 14 pregões, numa escala 0–100. Acima de 70 = SOBRECOMPRA (subiu rápido demais, pode esfriar). Abaixo de 30 = SOBREVENDA (caiu rápido demais, pode repicar). 45–65 é zona neutra.',
      },
      {
        title: 'O erro que quebra iniciante',
        text: 'Sobrevenda NÃO é sinal de compra. Em papel com notícia ruim ou queda estrutural, o RSI pode ficar "pregado" abaixo de 30 por semanas — e continua caindo. Sobrevenda diz VELOCIDADE, não fundo. O app usa RSI como CONTEXTO (junto de suporte e tendência), nunca sozinho.',
      },
      {
        title: 'Como usar bem',
        text: 'Combinação útil: RSI baixo + preço ENCOSTADO em suporte + papel que você já conhece = cenário a observar. RSI alto + preço esticado acima das médias = momento de NÃO aumentar posição. O Radar contrário do app cruza exatamente esses sinais (RSI, suporte, ganho/risco) — use-o como treino.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'rsi-zone',
      question: 'Em que zona está o RSI(14) do BTC agora?',
      hint: 'O app mostra o RSI no card de indicadores; a resposta é sobrecompra, neutro ou sobrevenda.',
      choices: ['sobrecompra', 'neutro', 'sobrevenda'],
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'ganho-risco',
    emoji: '⚖️',
    title: 'Ganho/risco: a conta antes da decisão',
    summary: 'Alvo × piso, a relação N:1 e por que ela filtra 80% das entradas ruins.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Calcular ganho ÷ risco com níveis reais',
      'Filtrar entradas com régua 1,5:1',
      'Reconhecer o que a conta não cobre (notícia)',
    ],
    takeaways: [
      'Abaixo de 1:1 = arrisca mais do que ganha',
      'Relação boa ≠ certeza',
      'Tamanho de posição > acertar',
    ],
    sections: [
      {
        title: 'A conta',
        text: 'GANHO = distância até a resistência mais próxima (onde faria sentido realizar). RISCO = distância até o suporte (onde a leitura falha). RELAÇÃO = ganho ÷ risco. Ex.: ganho +5%, risco −2% → 2,5:1. Ganho +1%, risco −4% → 0,25:1 (você arrisca 4 para ganhar 1).',
      },
      {
        title: 'Como filtrar',
        text: 'Antes de qualquer decisão, a conta precisa justificar. Relação abaixo de 1:1 significa "arrisco mais do que ganho" — em geral só vale se você tiver uma tese FORA do gráfico (fundamento forte, catalisador claro) e aceitar o risco consciente. O card de Resumo do Tracking mostra essa conta automaticamente com os níveis atuais.',
      },
      {
        title: 'O que a relação não cobre',
        text: 'Ela assume que os níveis vão se segurar. Papel com notícia quebrando suporte não respeita a conta. Por isso tamanho de posição importa mais que acertar: errar pequeno é sobreviver; acertar grande é bônus. Nunca confunda relação boa com certeza.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ABEV3: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ABEV3',
    exercise: {
      type: 'ratio',
      question: 'Qual é a relação ganho/risco atual (até a resistência ÷ até o suporte)? (tolerância 0,2)',
      hint: 'Card "Suporte / resistência" no Tracking, ou a linha "Relação ganho/risco" no resumo.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'ciclos-diversificacao',
    emoji: '🔄',
    title: 'Ciclos e diversificação',
    summary: 'Tudo gira: halving, juros, narrativas. E por que nunca tudo em uma aposta.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Descrever halving, juros e narrativas como ciclos',
      'Diferenciar diversificação de causas vs nomes',
      'Aplicar regra do tamanho antes de certezas',
    ],
    takeaways: [
      'Tudo gira: posicione tamanho pelo ciclo',
      '2 bancos ≠ diversificação',
      'Paper trading treina a mão sem custo',
    ],
    sections: [
      {
        title: 'Ciclos existem em todo mercado',
        text: 'Bitcoin tem o ciclo do halving (~4 anos; os fundos históricos ocorreram ~500 dias ANTES do halving e os topos 380–550 dias depois). Ações seguem o ciclo de juros: Selic alta empurra dinheiro para renda fixa e pune bolsas; a queda de juros faz o contrário. Narrativas (IA, cripto, agro) também giram: emergente → hype → desilusão → maturação — o Radar do app marca em qual estágio cada tema está.',
      },
      {
        title: 'Diversificação não é "10 ações"',
        text: 'Diversificar é evitar risco QUE NÃO PAGA: setores diferentes, classes diferentes (ações, FIIs, renda fixa, cripto em doses homeopáticas) e tamanhos de posição que não doem. Duas ações de banco não são diversificação. O próprio app é multi-workspace: separe PF de PJ e objetivos diferentes.',
      },
      {
        title: 'A regra que sobrevive a tudo',
        text: 'Tamanho de posição antes de certezas: nunca uma posição que, se falhar, te tire do jogo. Aprenda primeiro com tamanhos pequenos — o paper trading do app existe exatamente para treinar a MÃO sem arriscar dinheiro.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'ratio',
      question: 'Contexto final: olhe o ganho/risco de BTC agora. Está acima de 1,5:1 (a favor) ou abaixo (contra)?',
      hint: 'Compare os percentuais até a resistência e até o suporte no card do Tracking.',
      choices: ['favorável (≥ 1,5:1)', 'contra (< 1,5:1)'],
    },
    sources: ['conteúdo autoral do app', 'ciclo do halving (módulo market/halving)'],
  },
  // ── Trilha de cripto ──────────────────────────────────────────────────────
  {
    id: 'cripto-101',
    emoji: '🪙',
    title: 'Cripto 101: por onde começar',
    summary: 'O que é, por que BTC é o principal e como lidar com a volatilidade real.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar cripto 101: por onde começar com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que é (sem hype)',
        text: 'Cripto é dinheiro digital sem banco central: o Bitcoin é uma rede que registra quem tem o quê em um livro público (blockchain) verificado por milhares de computadores. Ninguém "emite" mais BTC do que o código permite — isso é diferente do real, onde o Banco Central controla a oferta.',
      },
      {
        title: 'Comece pelo Bitcoin',
        text: 'BTC é o ativo mais líquido e com o histórico mais longo (2009+). ETH vem depois (poderia "acompanhar o ciclo" — no app, o card de halving cobre os dois). Altcoins são o risco multiplicado: a maioria delas MORRE (desvaloriza até quase zero em poucos anos). Se está começando, o raciocínio é: BTC primeiro, tamanhos pequenos, e altcoin só com sobra de capital e pesquisa própria.',
      },
      {
        title: 'A volatilidade é o preço de entrada',
        text: 'Quedas de 70–85% aconteceram em TODOS os ciclos do BTC (veja a tabela do card de halving). Quem entrou com tudo perto do topo não sobreviveu psicologicamente. Volatilidade anual do BTC gira em torno de 40–60% — o card do Tracking mostra a de hoje. Comece com valor que não faz falta; aportes pequenos e regulares (DCA) são o caminho clássico.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'trend',
      question: 'Qual é a tendência atual do BTC segundo a leitura de médias do app?',
      hint: 'O mesmo exercício da aula de tendência, agora com o BTC: preço vs MM20 vs MM50.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'cripto-custodia',
    emoji: '🔐',
    title: 'Custódia: quem guarda suas chaves',
    summary: 'Exchange × carteira própria — "not your keys, not your coins".',
    level: 'iniciante',
    minutes: 10,
    objectives: [
      'Explicar custódia: quem guarda suas chaves com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'As três formas',
        text: 'EXCHANGE (Binance, Mercado Bitcoin…): cômodo para comprar e vender, mas as chaves são DA exchange — se ela quebrar (FTX, Mt. Gox), seu saldo entra na fila dos credores. HOT WALLET (carteira no celular/PC): você tem as chaves, conecta à internet — para valores do dia a dia. COLD WALLET (hardware wallet, tipo Ledger/Trezor): as chaves ficam OFFLINE — o padrão para guardar de longo prazo.',
      },
      {
        title: 'Seed phrase (frase de recuperação)',
        text: 'São 12–24 palavras que REGENERAM sua carteira em qualquer lugar. Quem tem as palavras, tem o dinheiro — não existe "esqueci minha senha" nem suporte que recupera. Regra absoluta: NUNCA digite a seed em site/aplicativo, NUNCA envie por foto/mensagem/nuvem. Anote em papel/aço e guarde em local físico seguro.',
      },
      {
        title: 'A regra prática',
        text: '"Not your keys, not your coins". Balanço comum: valores pequenos de trade ficam na exchange; o núcleo da posição migra para cold wallet. Teste sempre: envie um valor PEQUENO primeiro, confirme a chegada, só depois envie o resto. Erro de endereço em cripto é irreversível — não existe estorno.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'quiz',
      question: 'Para guardar o núcleo de uma posição de BTC por vários anos, qual é a forma de custódia mais adequada?',
      hint: 'Pense em quem controla as chaves e se a chave fica offline.',
      choices: ['exchange', 'hot wallet', 'cold wallet'],
      answer: 'cold wallet',
      explanation:
        'Cold wallet: as chaves ficam offline, fora do alcance de hack de exchange ou congelamento. Exchange é para negociar; hot wallet, para o dia a dia. E a seed phrase nunca sai do papel.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'cripto-seguranca',
    emoji: '🛡️',
    title: 'Segurança: golpes e higiene',
    summary: 'Em cripto o estorno não existe — a deficiência mais barata é a prevenção.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar segurança: golpes e higiene com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Os golpes clássicos',
        text: 'PHISHING: site/idêntico do seu wallet que rouba a seed (sempre confira o domínio letra a letra e use favorito). "SUPPORT": alguém chama no Telegram/WhatsApp fingindo suporte da exchange — NUNCA pedem seed, quem pede é golpista. RUG PULL: token de "oportunidade única" cujo criador some com a liquidez. FALSO RENDER: "invista aqui que dobro seu BTC" — esquema Ponzi.',
      },
      {
        title: 'Higiene mínima',
        text: '2FA por APP (Google Authenticator) — NUNCA por SMS (clonagem de chip é real). Senha única por serviço, gerenciador de senhas. Endereço de contrato: teste com valor pequeno. Seed: papel/aço, nunca foto/nuvem/nuvem de senha. Update de firmware da cold wallet só pelo site oficial.',
      },
      {
        title: 'O teste da dúvida',
        text: 'Se a oferta pressiona urgência ("só hoje"), promete retorno garantido ou pede sua seed/chave — é golpe, sem exceção. Retorno garantido em cripto não existe: até o BTC cai 80%. Desconfiança barata vale mais que prejuízo caro.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ETH: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ETH',
    exercise: {
      type: 'quiz',
      question: 'Um "suporte oficial" chama você no Telegram dizendo que precisa validar sua seed phrase para "migrar a carteira". O que fazer?',
      hint: 'Quem é legítimo NUNCA pede a seed phrase.',
      choices: ['enviar a seed para validar', 'nunca compartilhar e denunciar como golpe', 'digitar a seed no site que ele enviou'],
      answer: 'nunca compartilhar e denunciar como golpe',
      explanation:
        'Nenhum serviço legítimo pede seed phrase — 100% dos casos são golpe. A seed é a chave do cofre: quem a tem, retira tudo e não há estorno.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'cripto-tributacao',
    emoji: '💸',
    title: 'Tributação de cripto no Brasil',
    summary: 'Isenção mensal, alíquotas e declaração — o básico para não se surpreender.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Explicar tributação de cripto no brasil com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A regra geral (educacional, confira com contador)',
        text: 'Venda de cripto com ganho: tributável em DARF. Vendas totais até R$ 35 MIL no MÊS (soma de TODAS as criptos) em exchanges NACIONAIS costumavam ser isentas; operações em exchanges estrangeiras eself-custody passaram a ter tributação desde a IN 1888 (2023) mesmo abaixo da faixa. Alíquota histórica: 15% sobre o ganho (até R$ 5 mi de ganho), 22,5% para ganhos curtos em regras antigas — as faixas mudam, CONFIRME no site da Receita.',
      },
      {
        title: 'O que a Receita enxerga',
        text: 'Desde 2023 exchanges brasileiras reportam operações à Receita (IN 1888). Transferência ENTRE carteiras próprias não é venda (não gera imposto), mas compra com cripto, pagamento e swap são eventos taxáveis. Guardar histórico de TODAS as operações é obrigação sua — o app guarda transações, use-o.',
      },
      {
        title: 'O aviso importante',
        text: 'Tributação muda todo ano e depende do seu caso (carteira total, exchange, mês). Este módulo é EDUCACIONAL: use como mapa, não como orientação fiscal final. Na dúvida real de valores, contador ou o site da Receita.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ETH: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ETH',
    exercise: {
      type: 'quiz',
      question: 'Você vendeu R$ 20 mil em cripto no mês (exchange nacional). De forma geral, essa operação é tributável?',
      hint: 'Existe um limite mensal de vendas somadas abaixo do qual era isento (nas exchanges nacionais).',
      choices: [
        'sim, toda venda é tributável',
        'não, abaixo do limite mensal de R$ 35 mil (exchanges nacionais) era isento',
        'só é tributável se o ganho passar de R$ 1 milhão',
      ],
      answer: 'não, abaixo do limite mensal de R$ 35 mil (exchanges nacionais) era isento',
      explanation:
        'A isenção histórica cobria vendas totais de até R$ 35 mil no mês em exchanges nacionais — a soma de TODAS as criptos conta. Em exchanges estrangeiras/custódia própria, a IN 1888 tributa mesmo abaixo. Regras mudam: confirme na Receita/contador.',
    },
    sources: ['conteúdo autoral do app', 'IN RFB 1888/2023 (educacional)'],
  },
  {
    id: 'cripto-ciclo-halving',
    emoji: '🔁',
    title: 'O ciclo do halving',
    summary: 'O relógio de ~4 anos do BTC e onde estamos agora — com dados ao vivo.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar o ciclo do halving com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que é o halving',
        text: 'A cada ~210 mil blocos (≈4 anos), a recompensa dos mineradores CAI PELA METADE: entra menos BTC novo no mercado. 2012, 2016, 2020, 2024… próximo estimado: veja o card ao vivo com a contagem real de dias.',
      },
      {
        title: 'O padrão histórico (observado, não garantido)',
        text: 'Nos últimos 3 ciclos: FUNDO ~500 dias ANTES do halving; TOPO entre 380 e 550 dias DEPOIS; queda de 77–85% após o topo. A leitura sensata: o halving é um RELÓGIO de contexto, não um interruptor de preço. Em nov/2026 estamos na zona pré-halving — veja a contagem no card.',
      },
      {
        title: 'Como usar sem cair no conto',
        text: 'Ciclo serve para calibrar EXPECTATIVA e tamanho de posição, não para "comprar porque o halving vem aí". Combinar com o Radar contrário (queda + sinal de virada) é o jeito educado de usar o relógio: comprar o pânico cedo demais é o erro clássico do ciclista iniciante.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'halving-days',
      question: 'Quantos dias faltam (aprox.) para o próximo halving do BTC? (tolerância ±25 dias)',
      hint: 'O card "Ciclo do halving" na aula mostra a contagem exata de dias.',
    },
    sources: ['conteúdo autoral do app', 'módulo market/halving'],
  },
  {
    id: 'cripto-altcoins-risco',
    emoji: '🎲',
    title: 'Altcoins: risco, liquidez e stablecoins',
    summary: 'Por que a maioria morre e como sobreviver ao mercado de milhares de moedas.',
    level: 'intermediário',
    minutes: 9,
    objectives: [
      'Explicar altcoins: risco, liquidez e stablecoins com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A matemática brutal',
        text: 'Existem milhares de altcoins; a maioria desvaloriza até quase zero dentro de poucos ciclos. O índice de altcoins vs BTC mostra que segurar altcoin no long term COSTUMA perder para simplesmente segurar BTC. Altcoin é trade de ciclo, não "investimento para aposentadoria".',
      },
      {
        title: 'Liquidez é sobrevivência',
        text: 'Altcoin pequena tem livro raso: vender R$ 5 mil pode derrubar o preço 10% (slippage). Antes de comprar, verifique volume diário real e onde está listada. O Tracking do app aceita qualquer par do CoinGecko — teste a liquidez antes de tamanho grande.',
      },
      {
        title: 'Stablecoins (USDT/USDC)',
        text: 'São criptos ancoradas no dólar — servem para SAIR da volatilidade sem voltar para o real. Risco: a emissora de fato ter as reservas (USDC passou por isso em 2023 e desancorou por dias). Não é renda, é abrigo temporário — e tem risco de emissora.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ETH: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ETH',
    exercise: {
      type: 'trend',
      question: 'ETH é a altcoin mais líquida e ainda assim segue o ciclo. Qual é a tendência atual dela?',
      hint: 'Preço vs MM20 vs MM50 no card de indicadores.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: Renda fixa ────────────────────────────────────────────────────
  {
    id: 'rf-juros',
    emoji: '🏦',
    title: 'Juros: Selic, CDI e juro real',
    track: 'renda-fixa',
    summary: 'O juro básico governa todos os preços — e o juro real é o que realmente importa.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar juros: selic, cdi e juro real com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A cadeia das taxas',
        text: 'SELIC é a taxa básica definida pelo Copom: o preço do dinheiro entre bancos e o gatilho de TODAS as outras taxas. CDI acompanha a Selic de perto e é a régua dos CDBs e fundos. Tudo no mercado é comparado a essas taxas: bolsa cai quando Selic sobe porque renda fixa passa a competir mais forte pelo capital.',
      },
      {
        title: 'Nominal vs juro real',
        text: 'Se o CDI paga 13,6% e a inflação (IPCA) é 4%, o juro REAL é ~9% — é esse que faz seu dinheiro crescer de verdade. Juro nominal alto com inflação alta é ilusão. A fórmula exata: (1+nominal)/(1+inflação)−1; a aproximação nominal−inflação funciona para decisões rápidas.',
      },
      {
        title: 'Por que isso muda decisões',
        text: 'Juro real alto: renda fixa fica imbatível para reserva e curtíssimo prazo; ações e FIIs sofrem. Juro real baixo: o risco passa a ser recompensado. O card de mercado mostra Selic e IPCA — use para contextualizar. E o ceticismo do app vale aqui: juro alto demais costuma indicar risco fiscal, não força.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'CDI nominal de 13% ao ano com IPCA de 4% ao ano. Qual é o juro real aproximado?',
      hint: 'Aproximação: nominal − inflação.',
      choices: ['9% ao ano', '17% ao ano', '4% ao ano'],
      answer: '9% ao ano',
      explanation: 'Juro real ≈ nominal − inflação = 13% − 4% = 9%. A conta exata dá ~8,65%, mas a aproximação serve para decisões rápidas. É o juro REAL que cresce patrimônio.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'rf-tesouro',
    emoji: '🇧🇷',
    title: 'Tesouro Direto: os três tipos',
    track: 'renda-fixa',
    summary: 'Selic (flutuante), Prefixado (aposta) e IPCA+ (proteção contra inflação).',
    level: 'iniciante',
    minutes: 10,
    objectives: [
      'Explicar tesouro direto: os três tipos com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Tesouro Selic',
        text: 'Acompanha o CDI diário, liquidez D+1, risco mínimo. É o padrão para RESERVA DE EMERGÊNCIA: quando precisar do dinheiro, ele estará lá (pequena marcação a mercado, mas estável).',
      },
      {
        title: 'Tesouro Prefixado',
        text: 'Você trava a taxa HOJE para o vencimento. Vantagem: se os juros caírem, você ganha mais que o mercado. Risco: se a Selic SUBIR, o preço do título CAI (marcação a mercado) — vender no meio dá prejuízo. É aposta de direção dos juros: use só para prazos que você consegue levar até o fim.',
      },
      {
        title: 'Tesouro IPCA+',
        text: 'Paga IPCA + taxa fixa (ex.: IPCA + 6%): protege o PODER DE COMPRA no longo prazo — o único que garante crescimento real contratado. Ideal para metas de longo prazo. O risco é o mesmo do prefixado: preço oscila no meio do caminho.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em TESOURO_SELIC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'TESOURO_SELIC',
    exercise: {
      type: 'quiz',
      question: 'Você quer garantir o PODER DE COMPRA do dinheiro em 15 anos, sem apostar em juro nominal. Qual título?',
      hint: 'Qual dos três indexa a inflação e ainda paga uma taxa fixa acima dela?',
      choices: ['Tesouro Selic', 'Tesouro Prefixado', 'Tesouro IPCA+'],
      answer: 'Tesouro IPCA+',
      explanation: 'Tesouro IPCA+ paga a inflação medida (IPCA) MAIS uma taxa fixa contratada — protege o poder de compra. Selic protege contra líquidez; prefixado é aposta de direção.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'rf-cdb-lci',
    emoji: '🏛️',
    title: 'CDB, LCI/LCA e o FGC',
    track: 'renda-fixa',
    summary: 'O banco paga mais que o Tesouro porque toma risco — e o FGC cobre até R$ 250 mil.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar cdb, lci/lca e o fgc com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'CDB',
        text: 'Empréstimo para o banco, que paga % do CDI. Pode ser pós-fixado (CDB 100% CDI), prefixado ou IPCA+. Geralmente paga mais que o Tesouro porque tem risco do banco — mitigado pelo FGC (até R$ 250 mil por CPF por instituição).',
      },
      {
        title: 'LCI/LCA',
        text: 'Letras de crédito imobiliário/agro: ISENTAS de IR para pessoa física. A taxa anunciada (ex.: 93% do CDI) é LÍQUIDA. Compare sempre LÍQUIDO: CDB 100% CDI com 15% de IR ≈ 85% CDI líquido; LCI 93% CDI isenta vence.',
      },
      {
        title: 'FGC e os limites',
        text: 'O Fundo Garantidor cobre até R$ 250 mil por CPF por instituição (CDB, LCI/LCA contam no mesmo teto por banco). Tática: valores acima disso se distribuem entre instituições diferentes. O FGC cobre o principal, não os juros acima do limite — leia as regras.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em TESOURO_SELIC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'TESOURO_SELIC',
    exercise: {
      type: 'quiz',
      question: 'LCI paga 93% do CDI isenta; CDB paga 100% do CDI com IR de 15%. Qual rende mais LÍQUIDO em 1 ano?',
      hint: 'Compare líquido: 93% × 1 (isenta) contra 100% × (1 − 0,15).',
      choices: ['LCI 93% CDI', 'CDB 100% CDI líquido ≈ 85% CDI', 'Empatam'],
      answer: 'LCI 93% CDI',
      explanation: 'CDB 100% líquido = 85% do CDI. LCI isenta = 93% do CDI. A LCI vence SEM depender de FGC. Sempre compare líquido, nunca nominal.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'rf-debentures',
    emoji: '📜',
    title: 'Debêntures e crédito privado',
    track: 'renda-fixa',
    summary: 'Você vira credor de EMPRESAS — mais rendimento, mais risco, e isenção nas incentivadas.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Explicar debêntures e crédito privado com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que são',
        text: 'Dívida de empresa: você empresta à companhia em troca de juros (IPCA+, CDI+ ou prefixado). SEM FGC: o risco é da empresa quebrar. Leia o RATING (AAA→CCC) e o setor — crédito privado exige mais análise que banco.',
      },
      {
        title: 'Debêntures incentivadas',
        text: 'Emitidas para infraestrutura (saneamento, energia, logística) com lei de incentivo: ISENTAS de IR para pessoa física. Rendimento líquido excelente em IPCA+ — por isso dominam carteiras de longo prazo. Não são isentas de risco: empresa falida não paga.',
      },
      {
        title: 'Liquidez e preço',
        text: 'Mercado secundário raso: vender no meio pode dar desconto. Trate como comprar-e-capturar (levar até vencimento) e diversifique emissor/segmento. Cuidado com "IPCA+ 12%" de empresa frágil: o extra é pagamento de RISCO, não presente.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em TESOURO_SELIC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'TESOURO_SELIC',
    exercise: {
      type: 'quiz',
      question: 'Debênture incentivada de saneamento paga IPCA + 7% isenta. O que a difere do Tesouro IPCA+ 6%?',
      hint: 'Duas diferenças: isenção fiscal e QUEM deve o dinheiro.',
      choices: [
        'nada, é igual ao Tesouro',
        'isenta de IR e crédito de empresa (sem FGC, mais risco)',
        'tem garantia do FGC',
      ],
      answer: 'isenta de IR e crédito de empresa (sem FGC, mais risco)',
      explanation: 'A isenção fiscal é o atrativo; o custo é assumir risco de CRÉDITO da empresa (sem FGC). O IPCA+ extra é o prêmio por esse risco. Diversifique emissores.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'rf-escada',
    emoji: '🪜',
    title: 'Escada de vencimentos e liquidez',
    track: 'renda-fixa',
    summary: 'Distribuir vencimentos dá previsibilidade e evita vender no prejuízo.',
    level: 'intermediário',
    minutes: 9,
    objectives: [
      'Explicar escada de vencimentos e liquidez com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que é a escada',
        text: 'Em vez de vencimento único, você distribui: vencimento em 2027, 2028, 2029... Cada ano "sobe um degrau" um título vencendo. Aumenta a previsibilidade do fluxo e reduz o risco de marcação a mercado concentrada.',
      },
      {
        title: 'Liquidez ANTES de retorno',
        text: 'Reserva de emergência = liquidez D+1 (Tesouro Selic). Depois vem a escada de médio/longo prazo. Erro clássico: colocar reserva em prefixado 5 anos e precisar vender no meio → prejuízo de marcação. Ordem: liquidez primeiro, retorno depois.',
      },
      {
        title: 'Regra da divisão',
        text: 'Prática: 6–12 meses de despesa em Selic; o resto em escada de IPCA+ e debêntures com vencimentos escalonados. Cada aporte reforça um degrau. O módulo Análise calcula o runway — use-o para calibrar os primeiros degraus.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em TESOURO_SELIC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'TESOURO_SELIC',
    exercise: {
      type: 'quiz',
      question: 'Onde fica a RESERVA DE EMERGÊNCIA?',
      hint: 'Liquidez D+1 e risco mínimo vencem retorno alto aqui.',
      choices: ['Tesouro Prefixado 5 anos', 'Tesouro Selic', 'Ação de banco sólido'],
      answer: 'Tesouro Selic',
      explanation: 'Reserva precisa de LIQUIDEZ D+1 e estabilidade — Tesouro Selic. Prefixado oscila com marcação; ação oscila muito mais. Retorno é a última prioridade da reserva.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: Ações & fundamentalista ───────────────────────────────────────
  {
    id: 'acoes-fundamentais',
    emoji: '📊',
    title: 'O que é uma ação e por que ela sobe',
    track: 'acoes',
    summary: 'Você é sócio de um negócio — e o preço segue o lucro (no longo prazo).',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar o que é uma ação e por que ela sobe com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Sócio, não apostador',
        text: 'Uma ação é uma FATIA da empresa: sua receita, seu lucro, suas dívidas. No curto prazo o preço é um leilão de humor; no longo prazo segue o LUCRO. Se os lucros dobram em 10 anos, o preço tende a acompanhar.',
      },
      {
        title: 'Os dois motores do preço',
        text: 'Preço ≈ lucro por ação × múltiplo que o mercado paga. O preço sobe quando (a) o lucro cresce, (b) o múltiplo expande (otimismo, juros caindo), ou ambos. Só o (a) é sólido; o (b) é humor — e humor desanda.',
      },
      {
        title: 'A pergunta certa',
        text: 'Não pergunte "vai subir?". Pergunte: "a empresa vai ganhar mais dinheiro nos próximos 5 anos? E o preço de hoje já embute quanto crescimento?". O app mostra P/L e DY — comece a olhar essas âncoras.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em VALE3: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'quiz',
      question: 'No LONGO prazo, o que puxa o preço de uma ação?',
      hint: 'Humor do mercado é curto prazo; o que sustenta é outro motor.',
      choices: [
        'o humor e as manchetes do dia',
        'o crescimento sustentado do lucro da empresa',
        'o número de pessoas falando do papel',
      ],
      answer: 'o crescimento sustentado do lucro da empresa',
      explanation: 'Curto prazo = leilão de humor. Longo prazo = lucro. Preço ≈ LPA × múltiplo: sem crescimento de lucro, a expansão de múltiplo é inflação de expectativa — e ela estoura.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'acoes-multiplos',
    emoji: '📐',
    title: 'Múltiplos: P/L, P/VP e DY',
    track: 'acoes',
    summary: 'Quanto o mercado paga por cada real de lucro — e por que "baixo" não é "barato".',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Explicar múltiplos: p/l, p/vp e dy com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'P/L (preço/lucro)',
        text: 'P/L 15 = o mercado paga 15 anos de lucro atual pela empresa. Comparável entre empresas SIMILARES e com o histórico do próprio papel. P/L 8 pode ser pechincha — ou armadilha de valor de empresa em queda. P/L negativo = prejuízo.',
      },
      {
        title: 'P/VP e DY',
        text: 'P/VP: preço sobre o PATRIMÔNIO (útil em bancos e seguradoras — negócios de balanço). DY: dividendo anual ÷ preço — DY alto demais pode ser armadilha (preço caindo) ou empresa madura. Nunca um número sozinho: SEMPRE contexto do setor e da trajetória.',
      },
      {
        title: 'A armadilha de valor',
        text: 'P/L 4 numa empresa quebrando é compra ruim disfarçada. P/L 30 numa empresa crescendo 30% ao ano com margem subindo pode ser razoável. Múltiplo só faz sentido comparado com: o setor, o histórico do papel e a QUALIDADE do lucro (recorrente vs pontual).',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ITUB4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'quiz',
      question: 'Ação A tem P/L 5; ação B tem P/L 25. O que você conclui?',
      hint: 'Múltiplo baixo sem contexto é armadilha clássica.',
      choices: [
        'A é sempre melhor que B',
        'B é sempre melhor que A',
        'depende: setor, trajetória de lucro e qualidade — o número sozinho não decide',
      ],
      answer: 'depende: setor, trajetória de lucro e qualidade — o número sozinho não decide',
      explanation: 'P/L 5 pode ser empresa em decadência (armadilha de valor); P/L 25 pode ser crescimento alto de qualidade. Múltiplo é ferramenta de comparação com contexto, não etiqueta de barato/car.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'acoes-roe',
    emoji: '💎',
    title: 'ROE, margens e qualidade',
    track: 'acoes',
    summary: 'Quanto a empresa gera com o capital dos sócios — o motor do longo prazo.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar roe, margens e qualidade com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'ROE',
        text: 'ROE = lucro líquido ÷ patrimônio líquido. ROE 20% sustentado significa que a empresa transforma cada R$ 100 dos sócios em R$ 20 de lucro por ano — motor de crescimento sem emitir ações. Bancos e empresas com "fossa" competitiva sustentam ROE alto.',
      },
      {
        title: 'Margens',
        text: 'M. bruta → EBITDA → líquida: mostra a estrada do dinheiro. Margem líquida ESTÁVEL ou crescente indica poder de precificação. Margem caindo com receita subindo = guerra de preço ou custo fora de controle — investigue antes de comprá-la barata.',
      },
      {
        title: 'A armadilha do endividamento',
        text: 'ROE alto com DÍVIDA LÍQUIDA/PL alto é trapaça aparente: a alavancagem infla o retorno E o risco. Cruzar sempre com Dív. líquida/EBITDA. O app mostra esses indicadores — treine ler o conjunto.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ITUB4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'quiz',
      question: 'ROE de 25% com Dív. líquida/PL de 3,0× vs ROE de 15% com dívida quase nula. Leitura sã?',
      hint: 'Alavancagem infla o ROE — e o risco junto.',
      choices: [
        'o 25% é melhor, ponto',
        'o 15% é melhor, ponto',
        'o 25% vem com risco de alavancagem — cruzar com Dív./EBITDA e qualidade',
      ],
      answer: 'o 25% vem com risco de alavancagem — cruzar com Dív./EBITDA e qualidade',
      explanation: 'Alavancagem infla ROE (lucro sobre PL pequeno por causa da dívida). ROE alto SÓ com dívida controlada e margens estáveis é qualidade real. Sempre o conjunto.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'acoes-dividendos',
    emoji: '💰',
    title: 'Dividendos e payout',
    track: 'acoes',
    summary: 'Renda que vem do lucro real — e a diferença entre DY sustentável e armadilha.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar dividendos e payout com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'De onde vem o dividendo',
        text: 'Dividendo é parte do LUCRO distribuído aos sócios (mínimo 25% do lucro ajustado por lei no Brasil). JCP é a outra forma (tributado na fonte). DY = proventos 12 meses ÷ preço. O que sustenta o DY é o LUCRO — sem lucro, dividendo é temporário.',
      },
      {
        title: 'DY alto ≠ melhor',
        text: 'DY 15% geralmente significa: preço caiu muito (empresa em crise) OU provento pontual (venda de ativo). DY armadilha é o erro nº 1 de quem busca renda. Olhe HISTÓRICO: DY sustentado por 5+ anos com lucro cobrindo o payout é qualidade.',
      },
      {
        title: 'Renda real no app',
        text: 'O app calcula o DY RECEBIDO por você (proventos 12m ÷ valor atual) — diferente do DY "anunciado". Compare o recebido com CDI: se a carteira de dividendos não compete com renda fixa SEM risco de preço, questione a tese.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Ação com DY de 14% hoje. O que fazer ANTES de comemorar?',
      hint: 'DY = proventos ÷ preço. O que fez o DY ficar tão alto?',
      choices: [
        'comprar mais porque é renda garantida',
        'verificar se o preço caiu (crise) ou o provento foi pontual',
        'nada, DY alto sempre é bom',
      ],
      answer: 'verificar se o preço caiu (crise) ou o provento foi pontual',
      explanation: 'DY altíssimo geralmente = preço em queda (armadilha) ou provento não recorrente. DY sustentável = lucro recorrente cobrindo o payout por anos. Verifique a origem antes.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'acoes-balanco',
    emoji: '📋',
    title: 'Lendo um balanço: o essencial',
    track: 'acoes',
    summary: 'Receita, lucro, dívida e caixa — quatro números que contam a história.',
    level: 'intermediário',
    minutes: 12,
    objectives: [
      'Explicar lendo um balanço: o essencial com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A DRE em três linhas',
        text: 'RECEITA LÍQUIDA (o que faturou de verdade) → LUCRO OPERACIONAL (EBIT/EBITDA: o negócio em si) → LUCRO LÍQUIDO (o que sobra para os sócios). Compare com o mesmo período do ano passado: crescer receita com margem caindo é menos bom do que parece.',
      },
      {
        title: 'Balanço: dívida e caixa',
        text: 'DÍVIDA LÍQUIDA = dívida bruta − caixa. Dív. líquida/EBITDA ~2-3× é comum em indústria; acima disso o risco de refinanciamento cresce. CAIXA alto pode ser alavanca consciente — leia as notas para saber o custo.',
      },
      {
        title: 'O que mata empresas',
        text: 'Não é margem caindo: é DÍVIDA curta demais + receita caindo. A trinca mortal: endividamento alto, vencimento curto, receita encolhendo. O app mostra esses indicadores no contexto — treine ler os quatro números antes de olhar o gráfico.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em VALE3: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'quiz',
      question: 'Empresa com receita +20%, margem líquida caindo de 15% para 8% e Dív. líquida/EBITDA subindo de 2× para 3,5×. Leitura?',
      hint: 'Crescimento com margem caindo e alavancagem subindo.',
      choices: [
        'crescendo 20%: compre mais',
        'crescimento veio com margem caindo e dívida subindo — investigar antes',
        'irrelevante, só olhar o gráfico',
      ],
      answer: 'crescimento veio com margem caindo e dívida subindo — investigar antes',
      explanation: 'Crescer COMPRANDO margem e alavancagem é crescer com mais risco. Pode ser estratégia (escala) ou deterioração — os três números juntos contam. "Cresceu 20%" sozinho engana.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: FIIs & fundos ─────────────────────────────────────────────────
  {
    id: 'fundos-fiis',
    emoji: '🏢',
    title: 'FIIs: tijolo vs papel',
    track: 'fundos',
    summary: 'Imóveis fracionados com renda mensal — e o DY como armadilha clássica.',
    level: 'iniciante',
    minutes: 10,
    objectives: [
      'Explicar fiis: tijolo vs papel com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Tijolo vs papel',
        text: 'FIIs de TIJOLO possuem imóveis físicos (galpões, shoppings, lajes): renda de aluguel + possível valorização das cotas. FIIs de PAPEL investem em títulos de crédito imobiliário (CRI, LCI): renda maior, mas depende da inadimplência dos devedores — mais sensível a juros.',
      },
      {
        title: 'Vacância e inadimplência',
        text: 'Nos de tijolo: VACÂNCIA (quanto do imóvel está vazio) e INADIMPLÊNCIA dos inquilinos são as duas métricas de saúde. Galpão com vacância 2% e inquilino âncora forte é outro mundo de um shopping com vacância 20%. O DY alto com vacância subindo é armadilha.',
      },
      {
        title: 'Juros e DY',
        text: 'FIIs competem com renda fixa: juros altos pressionam as cotas para baixo (o DY tem que compensar). Juros caindo = vento a favor. A mesma lógica do ganho/risco: DY alto com vacância subindo = pagar por risco sem perceber.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em HGLG11: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'HGLG11',
    exercise: {
      type: 'quiz',
      question: 'FII de galpões com DY de 13% e vacância subindo de 5% para 18%. Leitura?',
      hint: 'DY alto com saúde caindo = armadilha clássica de FII.',
      choices: [
        'comprar mais pelo DY alto',
        'o DY subiu porque a saúde piorou — investigar vacância, inquilinos e contrato',
        'irrelevante, DY é DY',
      ],
      answer: 'o DY subiu porque a saúde piorou — investigar vacância, inquilinos e contrato',
      explanation: 'DY = renda ÷ COTA. Se a renda caiu menos que a cota, o DY dispara — sinal de crise, não de pechincha. Vacância e inadimplência primeiro; DY depois.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'fundos-etf',
    emoji: '🧺',
    title: 'ETFs: a cesta que acompanha o índice',
    track: 'fundos',
    summary: 'Diversificação instantânea com uma compra — e por que vencer o índice é difícil.',
    level: 'iniciante',
    minutes: 8,
    objectives: [
      'Explicar etfs: a cesta que acompanha o índice com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que é',
        text: 'ETF é um FUNDO listado na bolsa que replica um índice (BOVA11 = Ibovespa, IVVB11 = S&P 500, EWZ = Brasil em NY). Você compra UMA ação e tem a diversificação de dezenas/centenas de empresas. Taxa baixa, transparente, liquidez de bolsa.',
      },
      {
        title: 'Passivo vence ativo (na média)',
        text: 'A maioria dos fundos ATIVOS perde do índice no longo prazo (estudos consistentes). Motivos: taxa + timing errado. ETF é o veículo padrão para expor o mercado inteiro sem tentar vencer. IVVB11 dá acesso a 500 empresas dos EUA em BRL — atenção: inclui risco CÂMBIO.',
      },
      {
        title: 'Onde o ETF entra',
        text: 'Núcleo da carteira (o "motor de mercado") + satélites ativos do que você entende é a estrutura clássica. Ex.: 70% ETF (núcleo) + 30% escolhas suas (satélite). O app mostra a alocação real por tipo — compare com essa arquitetura.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em IVVB11: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'IVVB11',
    exercise: {
      type: 'quiz',
      question: 'IVVB11 replica o S&P 500 em BRL. Qual risco ADICIONAL ele traz além do mercado americano?',
      hint: 'O ETF é em reais, mas as 500 empresas têm receita em dólar.',
      choices: [
        'nenhum risco adicional',
        'risco cambial: o preço em BRL varia com USD/BRL também',
        'risco de a bolsa brasileira cair',
      ],
      answer: 'risco cambial: o preço em BRL varia com USD/BRL também',
      explanation: 'ETF em BRL de ativos em USD carrega câmbio: dólar sobe, IVVB11 sobe mesmo com o índice flat (e vice-versa). É feature e bug ao mesmo tempo — saber que ela existe é o que importa.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'fundos-taxa',
    emoji: '📉',
    title: 'Taxa de administração: o inimigo silencioso',
    track: 'fundos',
    summary: '1% a mais por ano come décadas de retorno composto.',
    level: 'intermediário',
    minutes: 8,
    objectives: [
      'Explicar taxa de administração: o inimigo silencioso com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A matemática cruel',
        text: 'R$ 100 mil a 10% a.a. por 20 anos = R$ 673 mil. Com 2% a.a. a mais de taxa (retorno líquido 8%) = R$ 466 mil. Os 2% custaram R$ 207 MIL — não é "só 2%": é juro composto trabalhando para o gestor.',
      },
      {
        title: 'O que justificar taxa',
        text: 'Fundos ativos podem justificar taxa com retorno CONSISTENTE acima do índice (difícil: a maioria não consegue) ou acesso exclusivo (crédito privado por dentro, ativos ilíquidos). ETFs a 0,1-0,5% são o baseline. Previdência com taxa de carregamento é red flag.',
      },
      {
        title: 'Onde olhar',
        text: 'Lâmina do fundo: taxa de administração + performance fee (20% sobre o que passar do CDI é padrão em multimercados — entenda o benchmark!). Taxa escondida no plano de previdência também conta.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BOVA11: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BOVA11',
    exercise: {
      type: 'quiz',
      question: 'Dois fundos iguais: A cobra 0,3% a.a., B cobra 2,3% a.a. Em 20 anos a diferença é...',
      hint: 'Juro composto por 20 anos sobre 2% de diferença.',
      choices: [
        'pequena, ~2% do total',
        'grande: dezenas de % do patrimônio final',
        'irrelevante se o B rende mais',
      ],
      answer: 'grande: dezenas de % do patrimônio final',
      explanation: '2% a.a. de diferença em 20 anos = ~30% do patrimônio final a menos. Taxa composta como retorno: no curto é pouca coisa, no longo é a diferença entre independência e não.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: Risco & portfólio ─────────────────────────────────────────────
  {
    id: 'risco-position',
    emoji: '🎯',
    title: 'Position sizing: o tamanho salva',
    track: 'risco',
    summary: 'Errar pequeno é sobreviver; acertar grande é bônus — nessa ordem.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar position sizing: o tamanho salva com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A regra 1–2%',
        text: 'Nenhuma operação deve arriscar mais que 1–2% do patrimônio TOTAL (distância até o stop × quantidade). Com R$ 100 mil e risco de 5% por trade, 4 erros seguidos tiram 20%. Com 1%, são 4% — você continua no jogo.',
      },
      {
        title: 'Teto por tema e classe',
        text: 'Além do risco por operação, TETO por tema/ativo (ex.: máx 10% em cripto, 20% em uma ação, 25% num setor). O app mostra a alocação real por tipo — use-o para medir concentração. Concentração no que você ENTENDE MUITO é aceitável para quem já sabe; para quem aprende, é roleta.',
      },
      {
        title: 'Sizing vence timing',
        text: 'Você não precisa acertar o momento perfeito: precisa errar barato. Paper trading do app existe exatamente para treinar o sizing sem custo. Anote no Diário — o erro anotado é aula; o erro não anotado é recorrente.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Patrimônio de R$ 100 mil. Você compra R$ 40 mil de uma ação com stop a −20%. Qual o risco real da operação?',
      hint: 'Risco = valor da posição × distância até o stop ÷ patrimônio total.',
      choices: ['20% do patrimônio', '8% do patrimônio', '1% do patrimônio'],
      answer: '8% do patrimônio',
      explanation: '40 mil × 20% = R$ 8 mil = 8% do patrimônio TOTAL. Acima da regra 1–2%: ou reduz o tamanho, ou o stop. O tamanho da posição é a única variável que você controla 100%.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'risco-correlacao',
    emoji: '🔗',
    title: 'Correlação: 10 ações de banco não são diversificação',
    track: 'risco',
    summary: 'Ativos diferentes que caem juntos são UMA aposta com nomes diferentes.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar correlação: 10 ações de banco não são diversificação com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que é correlação',
        text: 'Correlação mede se dois ativos andam JUNTOS (+1), opostos (−1) ou independentes (0). ITUB4, BBDC4 e BBAS3 caem juntos em crise de crédito: três posições, UMA aposta (banco brasileiro). Diversificar = reduzir a correlação de CAUSAS, não de nomes.',
      },
      {
        title: 'Os eixos de diversificação',
        text: 'Diversifique por: classe (ações/FIIs/renda fixa/cripto/internacional), setor (banco × agro × tecnologia), moeda (real × dólar) e prazos (liquidez D+1 × longo prazo). As classes do app (STOCK, FII, FIXED_INCOME, ETF, CRYPTO, CASH) já mapeiam os eixos principais.',
      },
      {
        title: 'O teste simples',
        text: 'Pergunta: "se a Selic subir 2 pontos, quais posições CAEM juntas?". Se a lista é longa, sua carteira tem correlação escondida. O radar contrário + a alocação por tipo do app ajudam a enxergar o conjunto real.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em ITUB4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'quiz',
      question: 'Carteira com 8 ações: 5 do setor bancário, 1 mineradora, 1 varejo, 1 ETF. Diversificada?',
      hint: '5 das 8 na mesma tese (banco brasileiro) = correlação alta.',
      choices: [
        'sim, 8 ações diferentes',
        'não: 5/8 dependem do mesmo setor — a carteira é dominada por uma tese',
        'só falta adicionar mais um banco',
      ],
      answer: 'não: 5/8 dependem do mesmo setor — a carteira é dominada por uma tese',
      explanation: 'Diversificação é sobre CAUSAS, não nomes: crise de crédito derruba os 5 bancos juntos. O ETF e a mineradora diversificam; os 5 bancos são uma aposta multiplicada.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'risco-drawdown',
    emoji: '🏔️',
    title: 'Drawdown: a queda que dói',
    track: 'risco',
    summary: 'Queda de 50% exige +100% para voltar — o tamanho do prejuízo não é simétrico.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar drawdown: a queda que dói com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O que é',
        text: 'Drawdown é a queda desde o TOPE até o fundo. A matemática é brutal: −50% exige +100% para voltar ao ponto inicial; −80% exige +400%. Por isso preservar capital em queda é mais valioso que acertar na alta — assimetria do prejuízo.',
      },
      {
        title: 'Conheça sua tolerância REAL',
        text: 'Todo mundo diz que aguenta −30% até acontecer. O teste real é quanto dinheiro você NÃO vende no pânico. Paper trading e tamanhos pequenos calibram isso sem custo real. Saiba o seu número antes do próximo bear.',
      },
      {
        title: 'Volatilidade como previsão de dor',
        text: 'Volatilidade anual do papel (o Tracking mostra) é a previsão de "normalidade": vol 50% significa oscilações grandes o tempo todo. Papel vol 20% e papel vol 60% exigem tamanhos de posição diferentes para a mesma dor.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'quiz',
      question: 'Seu ativo caiu 60%. Qual a valorização necessária para voltar ao preço inicial?',
      hint: 'Preço final = preço inicial × (1 − 0,60). Quanto falta multiplicar?',
      choices: ['60%', '100%', '150%'],
      answer: '150%',
      explanation: 'Caiu para 40% do valor inicial: precisa multiplicar por 2,5 = +150%. Assimetria do prejuízo: quanto mais fundo o drawdown, mais desproporcional a volta. Preservar > acertar.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'risco-perfil',
    emoji: '🧬',
    title: 'Perfil de risco e a ordem das coisas',
    track: 'risco',
    summary: 'Reserva antes de oportunidade; horizonte antes de produto.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Explicar perfil de risco e a ordem das coisas com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'A ordem clássica',
        text: '1) RESERVA de emergência (6–12 meses, liquidez D+1). 2) Dívidas caras quitadas (cartão/juros > qualquer retorno). 3) Proteção real (IPCA+, previdência para longo prazo). 4) RISCO (ações, FIIs, cripto, internacional). Pular etapas pula o alicerce — em crise, o alicerce é o que impede de vender tudo no pânico.',
      },
      {
        title: 'Horizonte define produto',
        text: 'Dinheiro que você precisa em 6 meses NÃO vai para ações (volatilidade alta demais para o prazo). Dinheiro de 10+ anos NÃO deveria ficar 100% em CDI (juro real menor que o potencial de ações). Horizonte curto = segurança; horizonte longo = risco remunerado.',
      },
      {
        title: 'Perfil não é formulário',
        text: 'Perfil de risco é o que você FAZ na crise, não o que responde no questionário. O diário do app + o histórico de operações revelam o perfil REAL: se você vendeu tudo no pânico de 2022, seu perfil real é conservador — e a carteira deveria refletir isso até o próximo treino.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em TESOURO_SELIC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'TESOURO_SELIC',
    exercise: {
      type: 'quiz',
      question: 'Dinheiro que você pode precisar em 6 meses. Onde NÃO colocar?',
      hint: 'Horizonte curto + volatilidade alta = desastre.',
      choices: ['Tesouro Selic', 'CDB liquidez diária', 'ações de banco sólido'],
      answer: 'ações de banco sólido',
      explanation: 'Mesmo papel sólido oscila: em 6 meses pode estar −20% no dia que você precisa vender. Horizonte curto pede liquidez e estabilidade (Selic/CDI diário). "Sólido" não protege de volatilidade.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: Psicologia ───────────────────────────────────────────────────
  {
    id: 'psico-vieses',
    emoji: '🧠',
    title: 'Viéses que quebram investidores',
    track: 'psicologia',
    summary: 'Seu cérebro evoluiu para fugir de predadores, não para investir bem.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar viéses que quebram investidores com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Os três campeões',
        text: 'AVERSÃO À PERDA: dói 2× mais perder do que ganhar o mesmo — por isso seguramos prejuízo "até voltar" e vendemos lucro cedo. VIÉS DE CONFIRMAÇÃO: procuramos notícias que confirmam a tese e ignoramos as que contradizem (o ceticismo do app existe por isso). ANCORAGEM: "comprei a 40, saio no empate" — o mercado não sabe seu preço de entrada.',
      },
      {
        title: 'FOMO e manada',
        text: 'FOMO (medo de ficar de fora) é o que compra no topo: cripto em nov, papel em hype. A manada na subida paga o desconto da queda — entrar tarde é pagar o preço dos que saem cedo. O Radar marca HYPE exatamente para esse viés: atenção alta + hype alto = o momento em que o cérebro grita "entra!" e a leitura diz "cuidado".',
      },
      {
        title: 'O antídoto é processo',
        text: 'Viés não se cura, se GERENCIA: regras escritas antes (plano), registro depois (diário), tamanhos pequenos (sobrevivência emocional). O app é seu antídoto estrutural: nota no Diário, conta de ganho/risco antes de comprar, alerta de hype antes do FOMO.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em BTC: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'quiz',
      question: 'Você comprou a R$ 40 e está a R$ 30. O papel piorou na sua análise. O que o viés te empurra a fazer?',
      hint: '"Até voltar ao empate" é o viés, não a decisão.',
      choices: [
        'segurar até voltar aos 40, sem reanalisar',
        'reavaliar a tese com os dados de hoje: se piorou, sair; se melhorou, segurar',
        'dobrar a posição para empatar mais rápido',
      ],
      answer: 'reavaliar a tese com os dados de hoje: se piorou, sair; se melhorou, segurar',
      explanation: 'O mercado não sabe seu preço de entrada (ancoragem). "Voltar ao empate" ignora a tese atual. Dobrar no prejuízo sem tese = média para baixo = viés + alavancagem emocional.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'psico-plano',
    emoji: '📝',
    title: 'Plano, diário e disciplina',
    track: 'psicologia',
    summary: 'O investidor profissional não é quem mais acerta — é quem tem processo.',
    level: 'intermediário',
    minutes: 9,
    objectives: [
      'Explicar plano, diário e disciplina com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'O plano escrito ANTES',
        text: 'Antes de comprar, escreva: POR QUÊ (tese em 2 linhas), ALVO (onde realizaria), INVALIDAÇÃO (onde a tese morre), TAMANHO (% do patrimônio). O card de ganho/risco do app entrega o esqueleto — preencha e anote. Decisão escrita antes = viés fora do caminho no calor.',
      },
      {
        title: 'O diário DEPOIS',
        text: 'Registre o resultado e o que APRENDEU (não só o lucro): "segui o plano? onde errei a leitura? o que faria diferente?". O Diário do app existe para isso — e o Aprendizado mede os sinais: processo que melhora com dados vence talento.',
      },
      {
        title: 'A régua de profissional',
        text: 'Profissional não é quem dobra em uma semana — é quem tem PROCESSO que sobrevive a vários ciclos: plano antes, registro depois, tamanho sempre. O resto (sorte) vem e vai; processo fica.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'O que o diário de investimentos deve registrar?',
      hint: 'O que gera aprendizado medível — não só o resultado financeiro.',
      choices: [
        'só o lucro/prejuízo de cada operação',
        'tese, gatilhos, tamanho, e o que faria diferente — antes e depois',
        'só as operações que deram certo',
      ],
      answer: 'tese, gatilhos, tamanho, e o que faria diferente — antes e depois',
      explanation: 'Diário é ferramenta de PROCESSO: o que você pensava antes vs o que aconteceu revela vieses e padrões. Só o resultado financeiro ensina pouco (sorte se disfarça de habilidade).',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: Internacional ────────────────────────────────────────────────
  {
    id: 'intl-dolar',
    emoji: '💵',
    title: 'Dólar e ativos internacionais',
    track: 'internacional',
    summary: 'Proteção de moeda: BDRs, ETFs em BRL e a conta do câmbio embutida.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar dólar e ativos internacionais com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Por que dólar',
        text: 'Seu custo de vida é em REAL, mas crise fiscal/externa bate no real — ativos em USD funcionam como seguro. O histórico do Brasil mostra o real perdendo valor no longo prazo (inflação estrutural + câmbio). A parte internacional é proteção, não especulação de câmbio.',
      },
      {
        title: 'Os caminhos',
        text: 'BDR (ROXO34, AAPL34...): ação americana em BRL na B3 — fácil, mas carrega risco do custodiante. ETF internacional em BRL (IVVB11, WRLD11): diversificação ampla. Conta no exterior: mais controle, mais burocracia (declaração de bens). No app todos aparecem: BDRs no tracking, IVVB11 como ETF.',
      },
      {
        title: 'A conta do câmbio embutida',
        text: 'ROXO34 em BRL = NU em USD × câmbio. Se a ação sobe 5% e o dólar sobe 10%, o BDR sobe ~15,5% — o câmbio é metade do movimento. E BDR tem regras próprias de imposto. Nunca compre BDR achando que é "a mesma coisa mais fácil".',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em IVVB11: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'IVVB11',
    exercise: {
      type: 'quiz',
      question: 'Ação americana sobe 5% e o dólar sobe 10% no período. Quanto sobe o BDR em BRL (aprox.)?',
      hint: 'BDR = ação × câmbio. Multiplique os fatores.',
      choices: ['~5%', '~15,5%', '~2%'],
      answer: '~15,5%',
      explanation: '(1,05 × 1,10) − 1 ≈ 15,5%. O BDR embute o câmbio: metade do movimento de um BDR pode ser moeda, não empresa. É a proteção que você quer — sabendo de onde ela vem.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'intl-macro-mundo',
    emoji: '🌐',
    title: 'Juros globais e o mundo lá fora',
    track: 'internacional',
    summary: 'Fed, guerra, commodities: o Brasil é um país pequeno em um mundo grande.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Explicar juros globais e o mundo lá fora com exemplos próprios',
      'Aplicar no app com dados reais',
      'Evitar o erro clássico da aula',
    ],
    takeaways: [
      'Conceito central em 1 frase',
      'Quando aplicar e quando ignorar',
      'Próximo passo prático no app',
    ],
    sections: [
      {
        title: 'Fed manda no mundo',
        text: 'Quando o Fed (banco central dos EUA) sobe juros, o dólar forte suga capital dos emergentes — Brasil sofre mesmo sem problema próprio. Juro americano é o piso global do risco. Acompanhar Fed é acompanhar o TETO da sua carteira de risco.',
      },
      {
        title: 'Commodities e o Brasil',
        text: 'Brasil exporta minério, soja, petróleo, açúcar: preço de COMMODITY global move VALE3, PETR4, o agro e o real juntos. Guerra → petróleo sobe → PETR4 e câmbio sobem juntos. Essa correlação é a razão de diversificar setores E moedas (aula de correlação).',
      },
      {
        title: 'Geopolítica sem pânico',
        text: 'Guerras e eleições movem preço no curto prazo; o longo prazo é lucro + juro + câmbio. O ceticismo do app vale para geopolítica também: manchete apocalíptica ≠ previsão. O papel do alerta é te informar, não te mover.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4: 1) anote tendência, RSI e MM20/MM50 do card; 2) localize S1 e R1 no gráfico e calcule ganho/risco na hora; 3) compare com a mesma leitura de 1 mês atrás (mude a janela) e escreva em 2 linhas o que mudou. Repita em 3 papéis diferentes na mesma semana — o padrão de leitura vira hábito quando o gesto é idêntico.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: concluir pela janela errada (zoom de 1 mês para tese de 1 ano). Erro 2: usar um indicador sozinho como gatilho. Erro 3: confundir explicação com previsão ("entendi, então vai subir"). Checklist antes de fechar a aula: consigo explicar em voz alta em 30 segundos? anotei 1 exemplo real? sei qual é o próximo passo no app (Tracking, Radar ou Diário)? Se algum for não, releia só aquela seção.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'O Fed sobe juros fortemente. O que tipicamente acontece com emergentes como o Brasil?',
      hint: 'Dólar forte suga capital de mercados mais arriscados.',
      choices: [
        'nada, o Brasil é independente',
        'entrada de capital e bolsa em alta',
        'saída de capital, pressão no câmbio e queda de ativos de risco',
      ],
      answer: 'saída de capital, pressão no câmbio e queda de ativos de risco',
      explanation: 'Juro global alto = dinheiro migra para o "sem risco" americano. Emergentes sofrem em câmbio e bolsa mesmo sem problema interno — por isso o Fed faz parte do cenário.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: fundamentos ───────────────────────────────────────────────────
  {
    id: 'fundamentos-bolsa',
    emoji: '🏛️',
    title: 'Como funciona a bolsa (sem mistério)',
    track: 'fundamentos',
    summary: 'Pregão, liquidez, lote, ordem a mercado vs limite — o mecanismo por trás do preço.',
    level: 'iniciante',
    minutes: 10,
    objectives: [
      'Explicar o que é liquidez e por que ela define seu custo real',
      'Diferenciar ordem a mercado de ordem limite com exemplo',
      'Evitar operar papel sem liquidez com tamanho grande',
    ],
    takeaways: [
      'Preço que você vê é o do último negócio — o seu pode ser diferente',
      'Liquidez = quanto dá para negociar sem mover o preço',
      'Comece com papéis líquidos e ordens limite',
    ],
    sections: [
      {
        title: 'O que é o pregão',
        text: 'A bolsa (B3 no Brasil) é um leilão contínuo: de um lado uma fila de compradores dizendo quanto pagam, do outro uma fila de vendedores dizendo por quanto vendem. Quando os preços se encontram, sai negócio — e o preço daquele negócio vira o último preço que você vê no app. Não existe preço único fixo: existe o preço do ÚLTIMO negócio, e o seu negócio pode sair um pouco acima ou abaixo dependendo da fila.',
      },
      {
        title: 'Liquidez: o conceito que economiza dinheiro',
        text: 'LIQUIDEZ é quanto dá para comprar ou vender sem mover o preço. PETR4 negocia dezenas de milhões por dia: você entra e sai sem deixar rastro. Uma small cap com R$ 200 mil por dia: sua ordem de R$ 20 mil já é 10% do dia e empurra o preço contra você. Regra prática de iniciante: opere os papéis mais líquidos da sua lista nos primeiros 6 meses. O volume diário aparece no contexto do papel no app — olhe antes do tamanho.',
      },
      {
        title: 'Ordem a mercado vs ordem limite',
        text: 'A MERCADO: executa NA HORA pelo melhor preço da fila — paga o spread e pode escorregar em papel ilíquido. LIMITE: você define o preço máximo (compra) ou mínimo (venda) e espera a fila chegar até você — controla o preço, mas pode não executar. Para aprender, use sempre LIMITE: a pressa de executar a mercado é um dos impostos mais caros do iniciante.',
      },
      {
        title: 'Lote, fracionário e custos',
        text: 'Ação negocia em lote de 100 no mercado integral; no fracionário (letra F, ex. PETR4F) dá para comprar de 1 em 1 com liquidez um pouco menor. Custos: corretagem (muitas corretoras zeraram para pessoa física), emolumentos da B3 (pequenos) e IR sobre lucro na venda. Nenhum deles quebra ninguém sozinho — o que quebra é operar muito, sem plano, pagando spread e imposto a cada giro.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking, abra PETR4 e VALE3 e compare: 1) anote volume e volatilidade de cada um; 2) imagine vender R$ 50 mil de cada — em qual o estrago seria maior? 3) escreva sua regra pessoal: só opero papéis com volume diário acima de X. Guarde essa regra no Diário: ela vale mais que qualquer dica.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: comprar a mercado papel ilíquido e levar 2% de escorregada na entrada. Erro 2: confundir preço da tela com preço garantido. Erro 3: girar demais a carteira pagando custo a cada giro. Checklist: sei a diferença mercado vs limite? verifiquei a liquidez antes do tamanho? minha ordem tem preço limite? Se sim aos três, pode avançar.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Para controlar o preço de execução e não pagar spread à pressa, qual ordem o iniciante deve preferir?',
      hint: 'A que define preço máximo/mínimo e espera a fila.',
      choices: ['ordem a mercado', 'ordem limite', 'tanto faz'],
      answer: 'ordem limite',
      explanation: 'Ordem limite define o preço e espera — controla o custo. A mercado executa na hora pelo melhor preço da fila, pagando spread e escorregada, pior em papel ilíquido.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'fundamentos-ordens',
    emoji: '🧾',
    title: 'Tipos de ordem: limite, stop e validade',
    track: 'fundamentos',
    summary: 'Stop loss, stop gain, validade e como não ser estopado à toa.',
    level: 'iniciante',
    minutes: 9,
    objectives: [
      'Diferenciar stop loss de stop gain e quando usar cada um',
      'Escolher validade da ordem sem deixar ordem esquecida',
      'Posicionar stop por estrutura, não por número redondo',
    ],
    takeaways: [
      'Stop é decisão de risco tomada com cabeça fria',
      'Stop técnico fica atrás de suporte/resistência, com folga do ruído',
      'Ordem sem validade vira bomba-relógio esquecida',
    ],
    sections: [
      {
        title: 'Stop loss: o cinto de segurança',
        text: 'STOP LOSS vende automaticamente se o preço cair até seu nível de invalidação. Ele existe para um motivo: transformar prejuízo potencialmente infinito em prejuízo PLANEJADO e pequeno. Sem stop, uma queda de 10% vira esperança, depois 30%, depois trauma. Com stop, vira estatística do plano: errar pequeno faz parte do jogo.',
      },
      {
        title: 'Stop gain e stop móvel',
        text: 'STOP GAIN realiza automaticamente num alvo (disciplina contra a ganância de nunca vender). STOP MÓVEL acompanha a alta: se o papel sobe 10%, o stop sobe junto, travando parte do lucro sem teto fixo. Profissional usa mais stop móvel que alvo fixo em tendência — deixa o lucro correr com rede embaixo.',
      },
      {
        title: 'Onde colocar (e onde NÃO colocar)',
        text: 'Stop técnico fica ATRÁS de uma estrutura: abaixo do suporte (compra) ou acima da resistência (venda), com folga para o ruído diário (0,5–1 ATR ou 1–2%). Stop em número redondo (R$ 40,00) é o mais caçado pelo mercado — todo mundo põe ali. Stop colado no preço vira estopada por pavio: o preço belisca e volta sem você.',
      },
      {
        title: 'Validade e tipos de pregão',
        text: 'Toda ordem tem VALIDADE: só hoje, até cancelar, até uma data. Regra de higiene: nunca deixe ordem limite/stop aberta sem lembrar — revise a lista de ordens abertas toda semana. Em leilão de abertura/fechamento e após notícias, o preço pula: ordem a mercado nesses momentos é pedir escorregada.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking do papel da aula: 1) anote S1 e R1; 2) se fosse comprar hoje, onde ficaria seu stop (abaixo de S1 com folga)? 3) qual a distância % até ele — cabe na sua regra de 1–2% de risco? Escreva os três números no Diário antes de qualquer decisão real.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: stop sem tamanho de posição calculado (stop de 2% com 50% do capital = risco de 1% do patrimônio? faça a conta). Erro 2: mover o stop para baixo quando chega perto ("só mais um pouco"). Erro 3: operar sem stop porque "dessa vez é certeza". Checklist: stop por estrutura + folga? tamanho respeita 1–2%? validade revisada? Se sim, a operação é profissional mesmo que dê errado.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'quiz',
      question: 'Onde um stop loss técnico bem posicionado deve ficar?',
      hint: 'Pense em estrutura do gráfico + folga do ruído, não em número bonito.',
      choices: ['em número redondo (R$ 40,00)', 'atrás do suporte, com folga para o ruído', 'colado no preço de entrada'],
      answer: 'atrás do suporte, com folga para o ruído',
      explanation: 'Stop atrás de estrutura (suporte/resistência) com folga evita estopada por pavio. Número redondo concentra stops de todo mundo; colado no preço não respira.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: macro e cenário ────────────────────────────────────────────────
  {
    id: 'macro-juros-ipca',
    emoji: '📊',
    title: 'Selic, IPCA e CDI na prática',
    track: 'macro',
    summary: 'Ler o juro nominal, o real e o que cada um manda fazer na carteira.',
    level: 'intermediário',
    minutes: 12,
    objectives: [
      'Calcular juro real exato e aproximado',
      'Explicar o canal Selic → bolsa, FIIs e crédito',
      'Posicionar reserva e risco conforme o juro real',
    ],
    takeaways: [
      'Juro real = (1+nominal)/(1+inflação)−1; aproximação nominal−IPCA serve no dia a dia',
      'Juro real alto = renda fixa imbatível no curto; baixo = risco remunerado',
      'Juro alto demais costuma ser sintoma fiscal, não força',
    ],
    sections: [
      {
        title: 'As três taxas em 2 minutos',
        text: 'SELIC: meta definida pelo Copom, o preço do dinheiro entre bancos e a âncora de tudo. CDI: o que os bancos pagam entre si, colado na Selic — é a régua dos seus CDBs e fundos DI. IPCA: a inflação oficial (cesta do IBGE). Quando alguém diz CDI 13,6% e IPCA 4%, o dinheiro cresce ~9% em poder de compra: esse é o número que importa.',
      },
      {
        title: 'A conta exata e o atalho',
        text: 'Exata: (1+nominal)/(1+inflação)−1. Com 13,6% e 4%: (1,136/1,04)−1 = 9,23%. Atalho nominal−inflação dá 9,6% — erro pequeno, decisão igual. Use o atalho no dia a dia e a exata em planejamento anual. E compare SEMPRE líquido de IR: CDB 100% do CDI com 15% de IR rende 85% do CDI líquido; LCI isenta de 93% vence fácil.',
      },
      {
        title: 'O canal de transmissão para a sua carteira',
        text: 'Selic sobe → renda fixa paga mais → bolsa e FIIs precisam prometer mais para competir → múltiplos comprimem e preço cai. Selic cai → o inverso. Crédito segue junto: juro alto = inadimplência subindo (ruim para bancos no médio prazo) e financiamento caro (ruim para varejo e construção). Por isso a mesma notícia de Copom move Tesouro, banco, varejo e FII em direções diferentes — leia por classe.',
      },
      {
        title: 'Juro real como bússola de alocação',
        text: 'Juro real acima de ~6%: reserva gorda em Selic/CDI, risco só com margem de segurança enorme. Entre 3–6%: equilíbrio clássico (núcleo em renda fixa + satélites de risco). Abaixo de 3%: o risco passa a ser obrigatório para crescer — mas com tamanho pequeno e diversificado. Anote o juro real de hoje no Diário uma vez por mês: em 6 meses você terá seu próprio termômetro de regime.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o card de mercado do app: 1) anote Selic e IPCA atuais e calcule o juro real nas duas fórmulas; 2) liste 3 posições suas e marque quem ganha e quem perde se a Selic subir 1 ponto; 3) escreva se seu caixa de hoje combina com o regime (reserva cheia em juro alto? risco pequeno em juro baixo?).',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: comparar CDI bruto com inflação (compare líquido). Erro 2: achar que juro alto é sempre bom para banco (margem agora, inadimplência depois). Erro 3: ignorar o regime e manter a mesma alocação em juro a 13% e a 7%. Checklist: juro real calculado? cada posição classificada por sensibilidade? caixa coerente com o regime? Se sim, o macro está trabalhando para você.',
      },
    ],
    symbol: 'TESOURO_SELIC',
    exercise: {
      type: 'quiz',
      question: 'CDI 13,6% e IPCA 4%. Qual o juro real exato aproximado e o que ele sugere?',
      hint: '(1,136/1,04)−1. Pense no que juro real alto faz com renda fixa vs bolsa.',
      choices: ['~9,2%: renda fixa muito competitiva no curto prazo', '~17,6%: hora de alavancar em ações', '~4%: indiferente'],
      answer: '~9,2%: renda fixa muito competitiva no curto prazo',
      explanation: '(1,136/1,04)−1 ≈ 9,23%. Juro real nesse patamar torna Selic/CDI imbatível para reserva e curto prazo; risco só com grande margem de segurança.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'macro-ciclos',
    emoji: '🔄',
    title: 'Ciclo econômico: onde estamos e o que fazer',
    track: 'macro',
    summary: 'Expansão, pico, recessão, recuperação — e a carteira certa para cada fase.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Identificar a fase do ciclo por 4 indicadores',
      'Associar cada fase às classes que se beneficiam',
      'Evitar comprar cíclica no pico e defensiva no fundo',
    ],
    takeaways: [
      'Ciclo se lê em juros, desemprego, crédito e lucros — nunca em manchete',
      'Defensiva no pico, cíclica na recuperação, qualidade sempre',
      'O erro caro é extrapolar a fase atual para sempre',
    ],
    sections: [
      {
        title: 'As 4 fases em linguagem simples',
        text: 'EXPANSÃO: juros caindo ou baixos, emprego subindo, crédito crescendo, lucros acelerando — bolsa anda. PICO: economia quente, inflação aparece, BC começa a subir juros — euforia e múltiplos esticados. RECESSÃO: juros altos mordem, desemprego sobe, lucros caem — bolsa apanha e o pânico vende barato. RECUPERAÇÃO: BC corta juros, indicadores param de piorar — quem compra aqui colhe a expansão. O ciclo dura anos; a fase muda devagar e sem sino.',
      },
      {
        title: 'Os 4 termômetros',
        text: '1) JUROS (direção da Selic/Fed): caindo = vento a favor de risco. 2) DESEMPREGO: subindo rápido = recessão batendo. 3) CRÉDITO (concessão e inadimplência): travou = economia freando. 4) LUCROS (resultado das empresas): dois trimestres caindo = ciclo virando. Nenhum deles sozinho decide; os quatro juntos raramente mentem por muito tempo.',
      },
      {
        title: 'Carteira por fase (guia, não regra mecânica)',
        text: 'EXPANSÃO: ações cíclicas e small caps participam bem; mantenha qualidade. PICO: realize parcial, reforce reserva e defensivas (energia, saneamento, renda fixa curta). RECESSÃO: não venda tudo no pânico — é hora de montar lista de compras e aportar aos poucos em qualidade. RECUPERAÇÃO: aumente risco gradualmente (ETF amplo + cíclicas de qualidade). Em dúvida entre fases, posição menor resolve.',
      },
      {
        title: 'Brasil tem um tempero a mais: o fiscal',
        text: 'Aqui o ciclo econômico anda de mãos dadas com o risco fiscal: dívida subindo + juro alto = prêmio de risco permanente, câmbio pressionado e bolsa barata por motivo estrutural. Por isso brasileiro precisa da aula fiscal junto: sem ela, você compra "barato" que continua barato por anos. Veja a próxima aula antes de concluir.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Uma vez por trimestre: 1) anote direção da Selic, desemprego, inadimplência e lucros (2 linhas cada); 2) classifique a fase em 1 palavra; 3) verifique se sua alocação combina (defensiva no pico? caixa para aportar na recessão?). Guarde no Diário: em 1 ano você terá seu próprio mapa de ciclo.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: achar que pico é para sempre (comprar cíclica no topo). Erro 2: achar que recessão é para sempre (zerar tudo no fundo). Erro 3: ler ciclo por manchete em vez de pelos 4 termômetros. Checklist: 4 termômetros anotados? fase nomeada em 1 palavra? alocação coerente ou posição menor? Se sim, você está ciclando como profissional.',
      },
    ],
    symbol: 'BOVA11',
    exercise: {
      type: 'quiz',
      question: 'Desemprego subindo rápido, inadimplência alta, BC começando a cortar juros e lucros parando de cair. Qual fase e postura?',
      hint: 'Piora parando + juros caindo = transição clássica.',
      choices: ['pico: realizar e reforçar defensivas', 'recuperação: aumentar risco gradualmente em qualidade', 'expansão plena: alavancar em cíclicas'],
      answer: 'recuperação: aumentar risco gradualmente em qualidade',
      explanation: 'Piora que para de piorar + corte de juros = recuperação: o momento de aumentar risco aos poucos em qualidade e ETF amplo, não de alavancar nem de zerar.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'macro-fiscal-divida',
    emoji: '🏛️',
    title: 'Fiscal e dívida: o risco brasileiro estrutural',
    track: 'macro',
    summary: 'Por que juro alto, câmbio fraco e bolsa barata andam juntos por aqui.',
    level: 'avançado',
    minutes: 12,
    objectives: [
      'Explicar a cadeia dívida → juro → câmbio → bolsa',
      'Ler resultado primário e trajetória da dívida sem jargão',
      'Aplicar ceticismo fiscal a número oficial',
    ],
    takeaways: [
      'Dívida subindo = prêmio de risco em tudo (juro, câmbio, bolsa)',
      'Superávit primário estabiliza; déficit crônico cobra em juro',
      'Dado oficial é alegação de parte interessada: cruze com mercado',
    ],
    sections: [
      {
        title: 'A cadeia que manda no Brasil',
        text: 'GOVERNO GASTA MAIS DO QUE ARRECADA (déficit) → dívida sobe → mercado cobra mais juro para financiar → juro alto trava crescimento e pune bolsa/FIIs → dólar sobe como proteção → inflação importada sobe → BC segura juro alto. É um circuito: fiscal frágil aparece no SEU bolso via juro, câmbio e múltiplo. Por isso brasileiro que ignora fiscal investe de olhos fechados.',
      },
      {
        title: 'Os dois números que importam',
        text: 'RESULTADO PRIMÁRIO (receita menos gasto, sem juros): superávit empurra a dívida para baixo; déficit empurra para cima. DÍVIDA/PIB e sua TRAJETÓRIA: nível alto com queda = administrável; nível alto subindo = prêmio crescente. Ignore o número de um mês; olhe 12 meses e a direção. O app cita fiscal no ceticismo das análises — agora você sabe o porquê.',
      },
      {
        title: 'Ceticismo fiscal na prática',
        text: 'Governo e BC são parte interessada: têm incentivo a maquiar déficit, adiar ajuste e vender otimismo. Regra: todo número oficial entra como ALEGAÇÃO até o mercado confirmar. Confirmação = juro longo caindo, câmbio comportado, crédito fluindo. Se o discurso é bom e o mercado cobra caro, acredite no preço, não no discurso.',
      },
      {
        title: 'O que fazer com isso na carteira',
        text: 'Fiscal piorando: reforce dólar (proteção), encurte duration da renda fixa, exija mais margem em bolsa, evite alavancagem. Fiscal melhorando de verdade (primário + reformas, confirmado pelo juro longo): alongue duration, aumente risco gradualmente. E nunca aposte tudo numa virada fiscal prometida — posicione por etapas, como em qualquer ciclo.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: '1) Anote o primário de 12 meses e a direção da dívida/PIB (1 linha cada, fonte oficial); 2) anote o juro longo e o câmbio no mesmo período — confirmam ou contradizem? 3) escreva sua conclusão em 2 linhas e se sua alocação muda algo hoje. Ceticismo sem anotação vira birra; com anotação vira método.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: torcer pelo fiscal (torcida não é análise). Erro 2: confundir discurso com dado (anúncio ≠ primário melhorando). Erro 3: ignorar fiscal porque "é política" — é preço, não política. Checklist: primário e trajetória anotados? mercado confirma? posição coerente ou menor? Se sim, o fiscal está precificado no seu plano.',
      },
    ],
    symbol: 'IVVB11',
    exercise: {
      type: 'quiz',
      question: 'Discurso oficial otimista, mas juro longo subindo e câmbio pressionado. Leitura cética correta?',
      hint: 'Preço vs discurso: quem confirma?',
      choices: ['acreditar no discurso e aumentar risco', 'acreditar no preço: fiscal segue frágil, manter proteção e exigir margem', 'ignorar tudo, fiscal não afeta carteira'],
      answer: 'acreditar no preço: fiscal segue frágil, manter proteção e exigir margem',
      explanation: 'Mercado cobrando caro contradiz discurso bom: trate dado oficial como alegação. Proteção (dólar, duration curta) e margem em risco até confirmação real.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: análise técnica avançada ──────────────────────────────────────
  {
    id: 'tecnica-candles',
    emoji: '🕯️',
    title: 'Candles: corpo, pavio e contexto',
    track: 'tecnica',
    summary: 'O que cada vela conta — e por que padrão isolado não é sinal.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Ler corpo, pavios e range de qualquer candle',
      'Explicar por que contexto (tendência + nível) vale mais que o desenho',
      'Evitar operar padrão isolado fora de nível',
    ],
    takeaways: [
      'Pavio longo = rejeição; corpo grande = convicção',
      'Mesmo desenho em topo e em fundo significam coisas opostas',
      'Candle confirma nível, nunca substitui nível',
    ],
    sections: [
      {
        title: 'Anatomia em 30 segundos',
        text: 'Cada candle tem ABERTURA, FECHAMENTO, MÁXIMA e MÍNIMA. CORPO = abertura→fechamento (convicção do dia). PAVIOS (sombras) = máximas e mínimas além do corpo (tentativa rejeitada). Corpo grande com pavio curto = um lado dominou. Corpo pequeno com pavios longos (doji) = indecisão. No gráfico do app em modo candle, verde = fechou acima da abertura; vermelho = abaixo.',
      },
      {
        title: 'Os 4 recados que importam',
        text: 'MARTELO (pavio inferior longo após queda): compradores rejeitaram o fundo — possível respiro, não compra automática. ENGOLFO (corpo grande cobre o anterior): virada de convicção no curtíssimo prazo. DOJI em topo/fundo: indecisão após pernada — alerta, não gatilho. PAVIO SUPERIOR LONGO em resistência: vendedores defendendo o teto. Todos exigem confirmação no dia seguinte.',
      },
      {
        title: 'Contexto manda no desenho',
        text: 'O mesmo martelo no meio do nada = ruído; no suporte com RSI baixo = observação legítima. Regra de ouro: padrão só vale EM NÍVEL (suporte/resistência) e NA DIREÇÃO da estrutura maior ou contra ela com confirmação. Operar padrão isolado é ler frase fora do parágrafo.',
      },
      {
        title: 'Volume junto (prévia da próxima aula)',
        text: 'Candle grande com volume grande = participação real. Candle grande com volume fraco = armadilha provável. Quando for analisar, sempre pergunte as duas coisas: onde (nível) e com quem (volume). O app mostra volume no contexto do papel — use junto do desenho.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking em modo candle: 1) ache os 3 últimos pavios longos e marque se foram em nível ou no meio do nada; 2) para cada um, anote o que aconteceu nos 5 pregões seguintes; 3) conclua em 2 linhas quando o desenho ajudou e quando enganou. Esse exercício vale mais que decorar 20 nomes de padrão.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: decorar nomes sem olhar nível. Erro 2: operar todo martelo/doji como sinal. Erro 3: ignorar o dia seguinte (confirmação). Checklist: em nível? com volume? confirmado depois? Se os três forem sim, aí sim é cenário — ainda assim com tamanho pequeno.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Martelo (pavio inferior longo) aparece no meio do nada, sem suporte, sem volume. Vale como sinal de compra?',
      hint: 'Padrão sem nível nem participação.',
      choices: ['sim, martelo é compra', 'não: sem nível e sem volume é ruído, só observe', 'sim, se o RSI estiver alto'],
      answer: 'não: sem nível e sem volume é ruído, só observe',
      explanation: 'Desenho sem contexto é ruído: padrão só vira cenário em nível, com volume e confirmação. No meio do nada, é só um dia volátil.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'tecnica-volume',
    emoji: '📊',
    title: 'Volume: quem confirma o movimento',
    track: 'tecnica',
    summary: 'Preço é o quê; volume é o com quê — sem ele, rompimento é suspeito.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Confirmar rompimentos e tendências com volume',
      'Identificar clima de pânico/euforia por volume',
      'Evitar perseguir movimento sem participação',
    ],
    takeaways: [
      'Rompimento bom = preço + volume acima da média',
      'Volume extremo após pernada = exaustão possível',
      'Sem volume, trate como ensaio, não como show',
    ],
    sections: [
      {
        title: 'A lógica em 1 frase',
        text: 'VOLUME é quanta gente participou do movimento. Alta com volume crescendo = compradores entrando de verdade. Alta com volume minguando = poucos sustentando — frágil. Queda com volume explodindo = pânico (pode ser fundo) ou notícia grave (pode ser começo). O preço diz a direção; o volume diz se ela tem lastro.',
      },
      {
        title: 'Rompimento: o teste clássico',
        text: 'Preço rompe resistência COM volume acima da média = participação, chance maior de sustentar. Rompe com volume fraco = poucos comprando o topo, falso rompimento provável. Na volta para testar o nível rompido (pullback), volume menor é saudável. Anote sempre os dois: onde rompeu e com quanto volume vs média.',
      },
      {
        title: 'Clímax: quando todo mundo chega junto',
        text: 'Depois de semanas de alta, um dia de volume 3–5× a média com pavio superior longo = euforia + oferta absorvendo: topo possível. O inverso no fundo (pânico + volume gigante + martelo) = capitulação: fundo possível. Clímax não é gatilho automático — é o alarme para apertar o plano (realizar parcial, subir stop).',
      },
      {
        title: 'Divergência preço × volume (ponte)',
        text: 'Preço faz topo novo mas volume faz topo menor = menos gente empurrando: fraqueza escondida. Preço cai a volume decrescente = vendedores cansando: pressão aliviando. Essas leituras preparam a próxima aula (divergências de momentum) — o princípio é o mesmo: direção sem combustível acaba.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No papel da aula: 1) ache o último rompimento de nível e compare o volume do dia com a média de 20 dias; 2) ache um dia de volume extremo e veja o que veio depois; 3) escreva sua regra: só considero rompimento válido com volume acima de X. Sem número, a regra não existe.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: comprar rompimento sem olhar volume. Erro 2: confundir volume alto com direção (volume alto em queda é venda, não força). Erro 3: usar volume de 1 dia isolado sem média. Checklist: rompimento com volume? clímax pedindo gestão? regra escrita? Se sim, o volume está a seu favor.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'quiz',
      question: 'Preço rompe resistência com volume bem abaixo da média. Leitura correta?',
      hint: 'Pouca gente comprando o topo.',
      choices: ['rompimento forte, comprar mais', 'suspeito: sem participação, alto risco de falso rompimento — esperar confirmação', 'irrelevante, volume não importa'],
      answer: 'suspeito: sem participação, alto risco de falso rompimento — esperar confirmação',
      explanation: 'Rompimento precisa de participação: volume fraco = poucos sustentando, falso rompimento provável. Espere confirmação (fechamento seguinte + volume) em vez de perseguir.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'tecnica-divergencias',
    emoji: '↔️',
    title: 'Divergências: quando o motor fraqueja',
    track: 'tecnica',
    summary: 'Preço faz extremo novo, momentum não acompanha — o aviso antes da virada.',
    level: 'avançado',
    minutes: 11,
    objectives: [
      'Identificar divergência de alta e de baixa no RSI/MACD',
      'Usar divergência como alerta, não como gatilho',
      'Combinar com nível e estrutura antes de agir',
    ],
    takeaways: [
      'Divergência = perda de força, não reversão garantida',
      'Em tendência forte, divergência falha: opere menor',
      'Só vira cenário com nível + confirmação de preço',
    ],
    sections: [
      {
        title: 'O conceito com exemplo',
        text: 'DIVERGÊNCIA DE BAIXA: preço faz topo MAIS ALTO, mas o RSI/MACD faz topo MAIS BAIXO — a alta continua, mas com menos força a cada perna. DIVERGÊNCIA DE ALTA: preço faz fundo MAIS BAIXO, momentum faz fundo MAIS ALTO — a queda continua, mas vendedores cansando. É o motor fraquejando antes do carro parar.',
      },
      {
        title: 'Por que funciona (e quando falha)',
        text: 'Momentum mede velocidade: quando a velocidade cai enquanto o preço avança, a pernada está se esgotando. Mas em tendência muito forte a divergência pode persistir por semanas (o famoso fica barato antes de cair de verdade). Por isso divergência é ALERTA (apertar gestão: subir stop, reduzir tamanho, não aumentar) e não gatilho de virada sozinha.',
      },
      {
        title: 'O protocolo completo',
        text: '1) Divergência aparece → anote, não opere. 2) Espere o preço confirmar: perda de suporte (para baixa) ou retomada de resistência (para alta) com volume. 3) Só então monte cenário com invalidação clara. Sem confirmação de preço, divergência é curiosidade — com confirmação, é um dos melhores cenários de reversão.',
      },
      {
        title: 'Onde olhar no app',
        text: 'O card de indicadores mostra RSI e o contexto mostra momentum; o gráfico mostra os topos/fundos. Faça você a comparação: marque os dois últimos topos do preço e os dois últimos topos do RSI. Se divergirem num nível importante, você achou um alerta legítimo — registre no Diário e acompanhe.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No papel da aula: 1) marque os dois últimos topos do preço e do RSI; 2) há divergência? em que nível? 3) o preço confirmou depois (perdeu suporte/retomou resistência)? Escreva o trio alerta→confirmação→resultado. Em 1 mês de registros você calibra seu olho.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: operar só a divergência, sem confirmação. Erro 2: brigar com tendência forte por causa de uma divergência pequena. Erro 3: ver divergência em todo lugar (escala errada). Checklist: em nível relevante? confirmação de preço com volume? tamanho pequeno? Se sim, cenário válido — ainda assim com invalidação escrita.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'quiz',
      question: 'Preço faz topo mais alto e RSI faz topo mais baixo numa resistência. Conduta profissional?',
      hint: 'Alerta, não gatilho.',
      choices: ['vender tudo na hora', 'anotar alerta, apertar gestão e esperar confirmação de preço com volume', 'comprar mais porque a alta continua'],
      answer: 'anotar alerta, apertar gestão e esperar confirmação de preço com volume',
      explanation: 'Divergência de baixa = perda de força: anota, aperta gestão (subir stop, não aumentar) e só age com confirmação de preço. Operar o alerta puro é adivinhar o topo.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: ações ──────────────────────────────────────────────────────────
  {
    id: 'acoes-valuation-dcf',
    emoji: '🧮',
    title: 'Valuation: DCF sem mistério',
    track: 'acoes',
    summary: 'Quanto vale a empresa pelos lucros futuros — e a margem de segurança.',
    level: 'avançado',
    minutes: 13,
    objectives: [
      'Montar um DCF simples em 5 passos',
      'Explicar taxa de desconto e crescimento com palavras próprias',
      'Aplicar margem de segurança antes de concluir',
    ],
    takeaways: [
      'Valor = lucro futuro trazido a presente; taxa alta = valor menor',
      'Pequena mudança em crescimento/taxa muda tudo: use faixas, não ponto',
      'Sem margem de segurança, valuation é torcida com planilha',
    ],
    sections: [
      {
        title: 'A ideia em 1 parágrafo',
        text: 'Uma empresa vale o dinheiro que vai gerar no futuro, trazido a valor de hoje por uma taxa de desconto. Se ela vai gerar R$ 10/ano para sempre e você exige 10% ao ano, vale ~R$ 100. Crescimento aumenta o valor; risco (taxa maior) diminui. DCF é só essa conta com projeções honestas — a dificuldade está nas premissas, não na matemática.',
      },
      {
        title: 'O DCF de guardanapo (5 passos)',
        text: '1) Lucro atual por ação (LPA). 2) Crescimento anual por 5–10 anos (seja conservador: histórico + setor). 3) Taxa de desconto (Selic longa + prêmio de risco 3–6%). 4) Traga cada ano a presente e some + valor terminal simples. 5) Compare com o preço: só interessa com MARGEM (20–30% abaixo do valor). Planilha simples honesta vence modelo de 200 linhas otimista.',
      },
      {
        title: 'Sensibilidade: onde mora o perigo',
        text: 'Mude o crescimento de 8% para 5% ou a taxa de 10% para 13% e o valor cai 30–40%. Por isso profissional trabalha com FAIXA (cenário ruim/base/bom), nunca com número único. Se a tese só funciona no cenário bom, não é tese — é esperança. O app não faz DCF por você de propósito: a conta manual calibra o ceticismo.',
      },
      {
        title: 'Quando DCF não serve',
        text: 'Prejuízo sem caminho para lucro, estatal com interferência, cíclica no pico (lucro inflado), empresa em disrupção. Nesses casos use múltiplos relativos e balanço — forçar DCF onde não cabe gera precisão falsa. DCF é para negócio previsível com histórico: banco, saneamento, consumo estável.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Pegue o papel da aula: 1) anote LPA e P/L atuais do contexto; 2) estime crescimento honesto para 5 anos (metade do que você gostaria); 3) desconte a 12% e compare com o preço — há margem de 20%+? Escreva as 3 premissas no Diário: se alguma quebrar, a tese quebra junto.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: projetar o passado bom para sempre. Erro 2: taxa de desconto baixa demais para caber a tese. Erro 3: sem margem de segurança. Checklist: premissas escritas? faixa ruim/base/bom? margem de 20–30%? negócio previsível? Se algum for não, volte uma casa.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'quiz',
      question: 'Seu DCF só fecha com crescimento de 15% ao ano por 10 anos e taxa de 8%. Leitura?',
      hint: 'Premissa heroica + taxa mansa.',
      choices: ['tese forte, comprar', 'sem margem: premissas otimistas demais, descartar ou exigir preço bem menor', 'aumentar a taxa resolve'],
      answer: 'sem margem: premissas otimistas demais, descartar ou exigir preço bem menor',
      explanation: 'DCF que só funciona no cenário heroico não é tese. Corte crescimento, suba a taxa e exija 20–30% de margem — ou passe para a próxima empresa.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'acoes-redflags',
    emoji: '🚩',
    title: 'Red flags contábeis: quando DESISTIR',
    track: 'acoes',
    summary: 'Lucro que não vira caixa, dívida escondida e auditoria com ressalva.',
    level: 'avançado',
    minutes: 12,
    objectives: [
      'Cruzar lucro com caixa operacional',
      'Detectar endividamento e rolagem perigosa',
      'Ler ressalvas e partes relacionadas como alerta',
    ],
    takeaways: [
      'Lucro sem caixa por 2+ anos = investigar fundo',
      'Dívida curta + prejuízo = trinca mortal',
      'Ressalva de auditoria não é detalhe: é sirene',
    ],
    sections: [
      {
        title: 'Lucro vs caixa: o teste rei',
        text: 'Lucro é opinião (regime de competência); CAIXA é fato. Compare LUCRO LÍQUIDO com FLUXO DE CAIXA OPERACIONAL por 3 anos: se o lucro sobe e o caixa não acompanha, algo está preso em recebíveis/estoque ou é contábil demais. Empresa boa converte lucro em caixa de forma consistente — divergência persistente pede explicação na nota explicativa, não fé.',
      },
      {
        title: 'Dívida e rolagem',
        text: 'Olhe Dívida bruta vs caixa, custo médio e VENCIMENTO: dívida barata e longa é administrável; dívida cara e curta com prejuízo é roleta de refinanciamento. Dív. líquida/EBITDA acima de 3–4× em não-financeira acende amarelo; acima de 5× com margem caindo, vermelho. E desconfie de empresa que vive emitindo ação e debênture para pagar conta antiga.',
      },
      {
        title: 'Auditoria, partes relacionadas e resto',
        text: 'RESSALVA ou abstenção de opinião do auditor = pare tudo e leia o parágrafo. PARTES RELACIONADAS volumosas (negócio com empresa do dono) = conflito clássico. Mudança frequente de auditor, atraso na divulgação e lucro sempre no limite da meta completam o kit de sirenes. Um red flag sozinho investiga; dois juntos, descarte.',
      },
      {
        title: 'O protocolo de descarte',
        text: 'Checklist rápido antes de aprofundar qualquer tese: 1) lucro vira caixa? 2) dívida sob controle e longa? 3) auditor limpo? 4) governança sem parte relacionada relevante? Qualquer não sem explicação convincente = próxima empresa. O mercado tem milhares de papéis; seu tempo é o ativo escasso.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No papel da aula: 1) compare P/L e DY do contexto com o setor; 2) pergunte: o lucro dos últimos anos virou caixa e dividendo consistente? 3) se a resposta for nebulosa, escreva qual red flag investigaria primeiro e onde (DRE, balanço, notas). Desistir rápido de empresa ruim é habilidade profissional.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: se apaixonar pela tese e relativizar red flag. Erro 2: achar que P/L baixo compensa governança ruim (não compensa). Erro 3: ler só o release, nunca as notas. Checklist: caixa acompanha lucro? dívida longa e barata? auditor limpo? Se algum for não, descarte sem culpa.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'quiz',
      question: 'Empresa com lucro subindo há 3 anos, caixa operacional estagnado e ressalva do auditor. Conduta?',
      hint: 'Dois red flags clássicos juntos.',
      choices: ['comprar pelo P/L baixo', 'descartar (ou investigar fundo antes de qualquer tese)', 'ignorar auditoria, lucro é o que importa'],
      answer: 'descartar (ou investigar fundo antes de qualquer tese)',
      explanation: 'Lucro sem caixa + ressalva = kit de sirene. Um red flag investiga, dois descartam. P/L baixo não compensa risco contábil.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: fundos ─────────────────────────────────────────────────────────
  {
    id: 'fundos-fii-pratica',
    emoji: '🔍',
    title: 'FII na prática: ler o relatório gerencial',
    track: 'fundos',
    summary: 'Vacância, inadimplência, contratos e guidance — além do DY.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Extrair vacância, inadimplência e perfil dos contratos',
      'Diferenciar rendimento recorrente de não recorrente',
      'Decidir com checklist em vez de DY',
    ],
    takeaways: [
      'DY sem saúde é armadilha; saúde = vacância + inadimplência + contratos',
      'Não recorrente (venda, multa) não entra na conta de renda',
      'Atípico vs típico muda o risco do contrato',
    ],
    sections: [
      {
        title: 'Onde está a verdade: o relatório gerencial',
        text: 'Todo FII publica relatório gerencial mensal: é lá que moram vacância física e financeira, inadimplência, revisionais, contratos (vencimento, índice de reajuste, multa) e guidance do gestor. DY e preço você vê em qualquer lugar; a SAÚDE só no relatório. Hábito profissional: ler o último relatório antes de qualquer aporte — 15 minutos que evitam anos de arrependimento.',
      },
      {
        title: 'As 4 métricas que decidem',
        text: '1) VACÂNCIA (física e financeira): caindo = demanda; subindo = problema. 2) INADIMPLÊNCIA: pontual vs crônica. 3) CONTRATOS: prazo médio (WAULT), aniversário de reajustes e concentração nos 5 maiores inquilinos. 4) RESULTADO recorrente vs não recorrente: venda de imóvel e multa rescisória inflam 1 mês e somem — renda para viver é só a recorrente.',
      },
      {
        title: 'Contrato típico vs atípico',
        text: 'TÍPICO: inquilino pode sair com aviso + multa curta — flexível, risco de vacância. ATÍPICO (built-to-suit, sale-leaseback): multa gorda até o fim do contrato — previsibilidade alta, mas se o inquilino quebrar a briga é judicial. Carteira boa mistura prazos e indexadores (IPCA/IGPM) sem concentrar vencimento num ano só.',
      },
      {
        title: 'Preço vs valor (além do DY)',
        text: 'P/VP do FII compara cota com valor patrimonial dos imóveis: abaixo de 1 pode ser oportunidade ou armadilha (imóvel ruim). Some: saúde (relatório) + recorrência + P/VP + comparação com Tesouro IPCA+ (custo de oportunidade). DY alto com P/VP baixo e vacância subindo = mercado precificando problema, não presente.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Pegue o FII da aula: 1) abra o último relatório gerencial e anote vacância, inadimplência e top inquilinos; 2) separe recorrente de não recorrente no resultado; 3) compare o rendimento recorrente anualizado com Tesouro IPCA+ — compensa o risco? Decida por escrito antes de olhar o preço do dia.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: comprar pelo DY do mês (pode ser não recorrente). Erro 2: ignorar concentração de inquilinos/vencimentos. Erro 3: não ler o relatório. Checklist: relatório lido? recorrente separa? contratos e vacância ok? P/VP e IPCA+ comparados? Se sim, aporte com tamanho consciente.',
      },
    ],
    symbol: 'HGLG11',
    exercise: {
      type: 'quiz',
      question: 'FII com DY de 14% no mês por venda de um galpão. Para avaliar renda, o que usar?',
      hint: 'Venda é uma vez só.',
      choices: ['o DY do mês, está ótimo', 'só o resultado recorrente, excluindo a venda', 'o preço da cota'],
      answer: 'só o resultado recorrente, excluindo a venda',
      explanation: 'Não recorrente (venda, multa) infla 1 mês e some. Renda para viver = recorrente (aluguéis menos despesas). DY do mês engana.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'fundos-multimercado',
    emoji: '🎛️',
    title: 'Multimercados: quando terceirizar o risco',
    track: 'fundos',
    summary: 'Benchmark, drawdown do fundo e se a taxa se paga.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Ler benchmark, retorno e drawdown do fundo',
      'Decidir se a taxa se paga vs ETF',
      'Evitar fundo da moda no pico',
    ],
    takeaways: [
      'Compare com o benchmark certo, em janelas de 3–5 anos',
      'Drawdown do fundo tem que caber no seu estômago',
      'Taxa alta exige retorno consistente acima do índice',
    ],
    sections: [
      {
        title: 'O que o multimercado promete',
        text: 'Liberdade para operar juros, câmbio, bolsa e exterior — longs e shorts. A promessa é retorno descorrelacionado do CDI com gestão profissional. A realidade: poucos batem o CDI consistentemente após taxas em janelas longas. Não é vilão nem salvador: é terceirização de decisão macro para quem não quer (ou não deve) operar isso sozinho.',
      },
      {
        title: 'Como avaliar (sem marketing)',
        text: '1) BENCHMARK certo (100% CDI? IPCA+?): compare retorno ACIMA dele em 3–5 anos, não em 6 meses. 2) DRAWDOWN máximo do fundo: se foi −15%, você aguentaria? 3) CONSISTÊNCIA: quantos anos positivos vs benchmark? 4) PATRIMÔNIO e resgate (D+?): fundo pequeno com resgate curto quebra em corrida. Lâmina + regulamento, nunca só o comercial do gerente.',
      },
      {
        title: 'Taxa: a conta que decide',
        text: 'Administração de 2% + 20% de performance corrói: para entregar CDI+2% líquido, o bruto precisa ser CDI+5% todo ano — raridade. Compare com o caminho barato (Tesouro + ETF): o fundo precisa provar que entrega o que o barato não entrega (proteção em queda, acesso a mercado fechado). Sem prova em 5 anos, fique com o barato.',
      },
      {
        title: 'Quando faz sentido',
        text: 'Reserva para objetivo com data + você não quer gerir; proteção parcial em regime incerto; acesso a estratégia que você não opera (macro global, quant). Não faz sentido: perseguir o fundo que mais subiu no ano (compra no pico da estratégia), nem colocar emergência em fundo com resgate D+30.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: '1) Pegue um multimercado famoso e anote retorno em 5 anos vs CDI, drawdown máximo e taxas; 2) calcule quanto da diferença foi taxa; 3) decida por escrito: o que ele entrega que Tesouro+ETF não entregam? Se a resposta for vaga, a resposta é não.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: escolher pelo retorno de 12 meses. Erro 2: ignorar drawdown e resgate. Erro 3: pagar 2/20 por beta disfarçado de alfa. Checklist: benchmark certo? 5 anos acima dele? drawdown cabe? taxa se paga? Se algum for não, ETF + Tesouro resolvem.',
      },
    ],
    symbol: 'BOVA11',
    exercise: {
      type: 'quiz',
      question: 'Multimercado com 2% + 20% de performance rendeu CDI+1% líquido em 5 anos. Vale a taxa?',
      hint: 'O que o barato (Tesouro+ETF) entregaria com menos custo e liquidez?',
      choices: ['sim, bateu o CDI', 'não provado: CDI+1% não paga 2/20 nem o risco de resgate — prefira o caminho barato salvo prova maior', 'sim, se o gerente for famoso'],
      answer: 'não provado: CDI+1% não paga 2/20 nem o risco de resgate — prefira o caminho barato salvo prova maior',
      explanation: 'CDI+1% líquido após 2/20 é pouco para o custo, o drawdown e a iliquidez. Taxa alta exige alfa consistente e provado em 5 anos.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: risco ──────────────────────────────────────────────────────────
  {
    id: 'risco-alavancagem',
    emoji: '🏋️',
    title: 'Alavancagem: o amplificador nos dois sentidos',
    track: 'risco',
    summary: 'Margem, opções, day trade alavancado — e a matemática da ruína.',
    level: 'avançado',
    minutes: 11,
    objectives: [
      'Explicar como alavancagem multiplica ganho E perda',
      'Calcular o ponto de zeragem (margin call)',
      'Decidir limite pessoal de alavancagem (ou zero)',
    ],
    takeaways: [
      'Alavancagem 2× transforma −50% em −100% (zerou)',
      'Custo de carregar posição corrói todo dia',
      'Para 99% das pessoas, o limite sano é zero',
    ],
    sections: [
      {
        title: 'O que é, sem eufemismo',
        text: 'ALAVANCAGEM é operar com dinheiro que você não tem (margem da corretora, opções, futuros). 2× significa: cada 1% do ativo vira 2% para você — nos dois sentidos. Uma queda de 50% com 2× = −100% = conta zerada, sem volta. Não é "potencializar": é trocar retorno maior por risco de RUÍNA.',
      },
      {
        title: 'A matemática da ruína',
        text: 'Com 2×, uma sequência −10%, −10%, −10% não dá −60%: dá destruição acelerada porque a base encolhe a cada perda (e a corretora pode zerar você no meio — margin call). Some o CUSTO (juros da margem, rolagem de futuro, prêmio de opção derretendo) e o relógio joga contra todo dia. Alavancado precisa estar certo RÁPIDO; investidor comum enriquece DEVAGAR.',
      },
      {
        title: 'Os disfarces do dia a dia',
        text: 'Opções fora do dinheiro ("baratinhas"), day trade com margem alta, ETF alavancado, cripto com 10× na corretora gringa. Todos vendem o sonho do multiplicador e escondem a mesma conta. Se você não sabe calcular seu ponto de zeragem de cabeça, não deveria estar alavancado.',
      },
      {
        title: 'Se mesmo assim (com rédea curta)',
        text: 'Regras de contenção para quem insiste em aprender: 1) teto de 5% do patrimônio em estratégias alavancadas, separado do núcleo; 2) stop e tamanho calculados ANTES (aula de sizing); 3) diário obrigatório operação a operação; 4) pare por 30 dias após 3 stops seguidos. Sem essas quatro, é cassino com internet.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No paper trading: 1) simule a mesma tese com e sem alavancagem 2× por 1 mês; 2) compare drawdown máximo e noites de sono; 3) calcule quanto custaria carregar 30 dias. O paper existe para descobrir barato que alavancagem não é para você.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: achar que stop resolve alavancagem (gap pula stop). Erro 2: aumentar alavancagem para "recuperar". Erro 3: ignorar custo de carregamento. Checklist: sei meu ponto de zeragem? teto de 5%? stops + diário? Se algum for não, desalavanque hoje.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Com alavancagem de 2×, uma queda de 50% no ativo resulta em quanto para você?',
      hint: 'Multiplique a perda por 2.',
      choices: ['−50%, igual', '−100%: conta zerada', '−25%, a corretora absorve'],
      answer: '−100%: conta zerada',
      explanation: '2× multiplica os dois lados: −50% × 2 = −100%. Alavancagem transforma queda grande em ruína — e margin call pode zerar antes.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'risco-stops',
    emoji: '🛑',
    title: 'Stops: proteção sem auto-sabotagem',
    track: 'risco',
    summary: 'Stop técnico, mental e por tempo — e como não ser estopado pelo ruído.',
    level: 'intermediário',
    minutes: 10,
    objectives: [
      'Posicionar stop por estrutura com folga do ruído',
      'Diferenciar stop técnico, mental e por tempo',
      'Evitar mover stop para baixo na hora do medo',
    ],
    takeaways: [
      'Stop bom = estrutura + folga + tamanho que respeita 1–2%',
      'Stop movido no medo deixa de ser stop',
      'Sem stop, toda perda pequena pode virar trauma grande',
    ],
    sections: [
      {
        title: 'Os 3 tipos',
        text: 'TÉCNICO (ordem na corretora abaixo do suporte/acima da resistência): executa sozinho, sem depender do seu humor — o padrão para aprender. MENTAL (decisão prévia sem ordem): só funciona com disciplina de monge; iniciante fura. POR TEMPO ("se não andar em X dias, saio"): evita capital parado em tese que não reage — subestimado e poderoso.',
      },
      {
        title: 'Distância certa: estrutura + folga',
        text: 'Atrás do suporte/resistência + folga de 0,5–1 ATR ou 1–2% para o pavio não te tirar à toa. Stop colado = estopada por ruído; stop longe demais = risco estourando 1–2% (aí reduza o TAMANHO, não o stop). A conta fecha sempre nos dois lados: distância define quantidade, quantidade define risco em dinheiro.',
      },
      {
        title: 'A regra inegociável',
        text: 'Stop definido ANTES, com cabeça fria, não se move PARA BAIXO (em compra) na hora do medo. Pode subir (travar lucro), nunca descer (aumentar prejuízo planejado). Quem move stop para baixo transforma risco calculado em esperança — e esperança não é estratégia. Anote o stop no Diário junto da tese: o papel cobra.',
      },
      {
        title: 'Stop gain e breakeven',
        text: 'Quando a operação anda a seu favor, suba o stop para o breakeven (entrada) e depois para trava de lucro: você passa a jogar de graça. Stop gain parcial em alvo + restante com stop móvel é o equilíbrio clássico entre disciplina e deixar correr. Profissional protege lucro com a mesma seriedade que corta prejuízo.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking: 1) anote S1 e calcule stop 1,5% abaixo dele; 2) com risco de 1% do seu capital fictício, calcule a quantidade (aula de sizing); 3) simule no paper e veja se o pavio te tiraria. Ajuste folga vs tamanho até a conta fechar.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: stop em número redondo (caçado). Erro 2: mover stop no medo. Erro 3: operar sem stop "porque é longo prazo" (longo prazo também tem tamanho). Checklist: estrutura + folga? tamanho dentro de 1–2%? regra de não-mover escrita? Se sim, o stop trabalha para você.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'quiz',
      question: 'O preço se aproxima do seu stop e dá medo. Conduta profissional?',
      hint: 'Stop foi decisão fria; medo é decisão quente.',
      choices: ['mover o stop para baixo para dar mais espaço', 'respeitar o stop planejado (pode subir para travar lucro, nunca descer)', 'cancelar o stop e segurar até voltar'],
      answer: 'respeitar o stop planejado (pode subir para travar lucro, nunca descer)',
      explanation: 'Mover para baixo transforma risco planejado em esperança. Stop sobe para proteger lucro, nunca desce para adiar prejuízo.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Novas: psicologia e internacional ─────────────────────────────────────
  {
    id: 'psico-diario-avancado',
    emoji: '🔬',
    title: 'Journaling avançado: do erro ao padrão',
    track: 'psicologia',
    summary: 'Transforme 30 trades em 3 regras pessoais com revisão semanal.',
    level: 'avançado',
    minutes: 10,
    objectives: [
      'Registrar trades no formato tese→gatilho→tamanho→resultado→lição',
      'Fazer revisão semanal que gera regra nova',
      'Medir 3 métricas que importam (acerto, payoff, aderência)',
    ],
    takeaways: [
      'Sem registro padronizado não há padrão detectável',
      'Aderência ao plano > taxa de acerto isolada',
      '1 regra nova por semana vence 10 livros por ano',
    ],
    sections: [
      {
        title: 'O formato que funciona',
        text: 'Para cada operação, 5 campos obrigatórios: TESE (2 linhas, por que entrei), GATILHO (o que disparou: nível? confirmação?), TAMANHO (% do patrimônio e distância ao stop), RESULTADO (R$ e % com motivo de saída) e LIÇÃO (1 frase, sem auto-piedade). 2 minutos por trade. O Diário do app já tem os campos — use todos, sempre.',
      },
      {
        title: 'A revisão semanal (30 min que pagam o mês)',
        text: 'Toda semana, mesma rotina: 1) exporte os trades; 2) marque cada um como SEGUIU/NÃO SEGUIU o plano; 3) agrupe erros por tipo (entrada ansiosa, stop movido, tamanho grande, fora de horário); 4) escolha O erro mais caro e escreva 1 regra contra ele. Uma regra por semana = 50 regras por ano. Ninguém precisa de mais teoria que isso.',
      },
      {
        title: 'As 3 métricas que importam',
        text: 'TAXA DE ACERTO (% de trades positivos): sozinha engana (pode acertar muito e ganhar pouco). PAYOFF (ganho médio ÷ perda média): acima de 1,5 compensa acerto de 40%. ADERÊNCIA (% que seguiu o plano): a métrica mestra — aderência alta com resultado ruim = ajuste o plano; aderência baixa = ajuste você. Calcule as três todo mês.',
      },
      {
        title: 'Do padrão à regra de mesa',
        text: 'Quando o mesmo erro aparece 3 vezes, vira REGRA DE MESA (ex.: não opero 30 min após notícia; não aumento posição perdedora; paro após 2 stops no dia). Cole as regras onde você opera. Regra que não está visível na hora da decisão não existe. Revise as regras a cada trimestre: regra que nunca dispara pode ser aposentada.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: '1) Registre suas últimas 5 operações (reais ou paper) no formato completo; 2) classifique cada uma em seguiu/não seguiu + tipo de erro; 3) escreva sua 1ª regra de mesa e onde vai colá-la. Na próxima semana, repita e compare aderência.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: registrar só o resultado (sem tese não há aprendizado). Erro 2: revisar nunca (diário sem revisão é arquivo morto). Erro 3: 20 métricas em vez de 3. Checklist: 5 campos por trade? revisão semanal marcada? 1 regra nova? Se sim, o journaling está gerando alfa comportamental.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Qual é a métrica mestra do journaling (a que manda ajustar você antes do plano)?',
      hint: 'Não é quanto ganhou: é quanto seguiu.',
      choices: ['taxa de acerto', 'payoff médio', 'aderência ao plano'],
      answer: 'aderência ao plano',
      explanation: 'Aderência alta + resultado ruim = ajuste o plano. Aderência baixa = ajuste você. Sem aderência, acerto e payoff são ruído.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'intl-investir-fora',
    emoji: '🛫',
    title: 'Investir fora na prática: conta, imposto, câmbio',
    track: 'internacional',
    summary: 'Corretora, remessa, IR e declaração — o passo a passo sem susto.',
    level: 'intermediário',
    minutes: 11,
    objectives: [
      'Comparar BDR vs ETF em BRL vs conta no exterior',
      'Calcular custo real (spread, corretagem, IR)',
      'Declarar bens e rendimentos sem erro comum',
    ],
    takeaways: [
      'Conta fora = mais controle, mais burocracia; BDR/ETF = prático, com camada extra',
      'Câmbio tem spread: simule o custo total antes',
      'Declaração anual é obrigatória acima do limite — organize desde o dia 1',
    ],
    sections: [
      {
        title: 'Os 3 caminhos comparados',
        text: 'BDR: abre na sua corretora BR, negocia em BRL, sem burocracia externa — paga spread embutido e risco de custodiante, e o IR segue regra de renda variável BR com particularidades. ETF em BRL (IVVB11): diversificação instantânea, mesmo conforto. CONTA NO EXTERIOR: acesso total (ações, ETFs US, bonds), câmbio e declaração por sua conta — controle máximo, trabalho máximo. Para começar: ETF em BRL; para escalar: conta fora.',
      },
      {
        title: 'O custo real da remessa',
        text: 'Spread do dólar (diferença entre comercial e turismo) + tarifa da corretora/casa de câmbio + IOF. Simule R$ 10 mil: compare o VET (valor efetivo total) entre 2–3 caminhos antes de mandar. Diferença de 1–2% parece pouco, mas em aportes recorrentes vira um ETF inteiro em 10 anos. Anote cada remessa: data, taxa, valor em USD.',
      },
      {
        title: 'Imposto e declaração (educacional)',
        text: 'Regra geral: ganho em venda no exterior apura DARF mensal (alíquotas por faixa, com isenção pequena mensal para vendas); dividendos de fora têm tributação própria e entram na declaração. Bens acima do limite anual vão na declaração de bens (CBE anual ao BC acima do corte). TUDO muda com reforma e instrução nova: use como mapa e confirme com contador/site da Receita antes de valores reais.',
      },
      {
        title: 'Operação mínima viável',
        text: 'Passo a passo enxuto: 1) defina % internacional da carteira (10–30% é faixa comum); 2) comece por ETF em BRL para aprender o comportamento; 3) abra conta fora com valor teste e faça 1 remessa pequena fim a fim (envio→compra→extrato→declaração); 4) só então escale. Documente cada etapa no Diário: burocracia documentada uma vez serve para sempre.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: '1) Compare IVVB11 vs conta fora para seu aporte mensal (custo + liquidez + trabalho); 2) calcule o efeito de +10% no dólar sobre sua posição internacional atual; 3) escreva sua regra: % internacional, veículo e frequência de rebalanceamento. Sem regra escrita, internacional vira aposta cambial.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: mandar sem simular spread (paga 2% à toa). Erro 2: esquecer declaração/CBE (multa come rendimento). Erro 3: confundir BDR com ação gringa pura (camadas diferentes). Checklist: veículo escolhido? custo total simulado? rotina de declaração? Se sim, o mundo está aberto.',
      },
    ],
    symbol: 'IVVB11',
    exercise: {
      type: 'quiz',
      question: 'Para começar exposição internacional com pouco trabalho burocrático, o caminho mais simples é?',
      hint: 'Negocia em BRL na sua corretora BR.',
      choices: ['abrir conta no exterior de imediato', 'ETF em BRL como IVVB11', 'comprar dólar físico e guardar'],
      answer: 'ETF em BRL como IVVB11',
      explanation: 'ETF em BRL dá diversificação internacional sem conta fora nem remessa. Conta fora vem depois, quando o tamanho justificar o trabalho.',
    },
    sources: ['conteúdo autoral do app'],
  },
  // ── Trilha: Day trade & viver de trading ────────────────────────────────
  {
    id: 'dt-101',
    emoji: '⏱️',
    title: 'Day trade 101: o que é e por que a maioria perde',
    track: 'day-trade',
    summary: 'Compra e venda no mesmo pregão, zeragem obrigatória — e os números reais de quem tenta viver disso.',
    level: 'iniciante',
    minutes: 12,
    objectives: [
      'Definir day trade (zeragem no fechamento) e diferenciá-lo de swing e longo prazo',
      'Citar os números da realidade: a maioria do varejo perde depois dos custos',
      'Avaliar honestamente se a atividade combina com seu tempo e seu capital',
    ],
    takeaways: [
      'Day trade = posição zerada no fim do pregão; nada dorme na conta',
      'Estudos com dados reais: a grande maioria que persiste perde dinheiro',
      'Depois de custos é jogo de soma NEGATIVA — o edge precisa pagar a mesa',
    ],
    sections: [
      {
        title: 'Definição e zeragem',
        text: 'DAY TRADE é comprar e vender (ou vender a descoberto e recomprar) o mesmo ativo DENTRO do mesmo pregão, terminando o dia SEM posição aberta — a ZERAGEM é obrigatória. Você não carrega risco de abertura, mas em troca decide sob pressão de relógio, paga pedágio em cada ida e volta e compete contra mesas profissionais com informação e infraestrutura melhores que as suas. Não é swing "mais rápido": é outra atividade, com custo por decisão, risco e psicologia próprios — tratá-la como atalho para enriquecer é o primeiro erro.',
      },
      {
        title: 'Os números que o anúncio não mostra',
        text: 'O estudo acadêmico brasileiro mais citado (PUC-Rio, com dados reais da B3 de day traders de mini índice) acompanhou quem persistiu mais de 300 dias: 97% PERDERAM dinheiro e cerca de 1% ganhou mais que um salário mínimo. Pesquisas com anos de dados de Taiwan e dos EUA chegam ao mesmo lugar: menos de 1% opera no lucro consistente depois de custos. Existe exceção — mas o ponto de partida honesto é que a BASE estatística é perder, e só um processo raro e caro de construir muda esse lado.',
      },
      {
        title: 'Soma zero que vira negativa',
        text: 'Sem custos, o intradiário seria um jogo de soma ZERO: o que um lado ganha, o outro perde — nada é criado. Com corretagem, emolumentos (intradiários ~30% maiores que no swing), spread e IR, o jogo vira soma NEGATIVA: a mesa cobra TODAS as rodadas, e o seu edge precisa pagar essa conta antes de pagar você. É por isso que muita gente perde sem errar a direção: acertar 55–60% das entradas ainda dá prejuízo quando o custo come o resto. A próxima aula faz essa conta em reais.',
      },
      {
        title: 'Day vs swing vs longo prazo',
        text: 'SWING segura posição por dias ou semanas e decide no gráfico diário; o LONGO PRAZO é ser sócio por anos, com poucas decisões por trimestre. Day trade decide em MINUTOS, exige tela cheia no horário do pregão, rotina profissional e capital que você pode perder sem mudar de vida. Quem tem emprego, pouco tempo ou capital pequeno começa melhor no swing/longo: o custo por decisão é uma fração e o erro não é cobrado com juros compostos de frequência.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em PETR4 no gráfico diário e escreva em 2 linhas: se fosse operar esse papel intradiário, qual nível eu usaria (S1/R1) e onde iria o stop. Depois registre no Diário, em uma frase, por que day trade seria (ou NÃO seria) para você hoje — tempo de tela, capital e emocional contam. O objetivo não é operar amanhã: é separar o gosto por mercado da decisão de virar operador intradiário.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: começar pelo day trade porque "parece mais rápido" — é justamente onde o custo mais come o iniciante. Erro 2: achar que a exceção estatística se alcança com vontade, sem processo e sem dados próprios. Erro 3: ignorar que o swing já entrega exposição ao mercado sem pedágio diário. Checklist: sei citar o número da maioria de cabeça? sei explicar por que o jogo vira soma negativa? sei dizer numa frase para quem day trade NÃO é? Se faltou um, releia a seção correspondente.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'Segundo estudos com dados reais (academia e corretoras), o resultado mais comum de quem persiste em day trade por mais de 1 ano é:',
      hint: 'A realidade estatística, não o anúncio do curso.',
      choices: [
        'lucro consistente acima de 10% ao mês',
        'perda de dinheiro depois de custos — a grande maioria perde',
        'empate estatístico: metade ganha, metade perde',
      ],
      answer: 'perda de dinheiro depois de custos — a grande maioria perde',
      explanation:
        'Estudos com dados da B3 e de outros mercados (Taiwan, EUA) convergem: a maioria esmagadora dos day traders de varejo que persiste perde dinheiro depois de custos, e menos de ~1% vive disso de forma consistente. O ponto de partida honesto é a base estatística de perda.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-custos-ir',
    emoji: '💸',
    title: 'Custos e IR do day trade no Brasil',
    track: 'day-trade',
    summary: 'Round trip, custo composto e o breakeven em % — mais o IR de 20% apurado todo mês.',
    level: 'intermediário',
    minutes: 13,
    objectives: [
      'Calcular o custo de um round trip e projetar N operações por dia',
      'Descobrir quantos % ao mês o capital precisa render SÓ para empatar com os custos',
      'Entender o IR do day trade (20% mensal, compensação de perdas) como mapa educacional',
    ],
    takeaways: [
      'Custo é por ROUND TRIP e multiplica com a frequência',
      'Emolumentos intradiários são ~30% maiores que no swing',
      'IR de day trade: 20% apurado todo mês, sem isenção — confirme com contador',
    ],
    sections: [
      {
        title: 'O custo do round trip',
        text: 'Cada operação completa paga CORRETAGEM nas DUAS pontas, EMOLUMENTOS da B3 (no intradiário de ações são ~30% maiores que no swing: a bolsa cobra mais por quem entra e sai no mesmo dia) e o SPREAD do book que você paga na pressa de entrar. Somados, R$ 10 de despesa total por round trip é faixa normal em conta de varejo com corretagem por ordem. Parece pouco — e o problema nunca é UMA operação: é a próxima seção.',
      },
      {
        title: 'O custo composto de N operações/dia',
        text: 'Frequência transforma gota em balde: R$ 10 por round trip × 10 operações/dia = R$ 100/dia, e em ~21 pregões são R$ 2.100 no mês. Sobre um capital de R$ 30 mil isso é 7% AO MÊS só de pedágio — o capital precisa render 7% antes de o primeiro centavo ser seu. Corte a frequência para 2 operações/dia e o breakeven cai para ~1,4%: mesmo edge, realidades completamente diferentes.',
      },
      {
        title: 'Breakeven: quantos % só para empatar',
        text: 'Traduza o custo em movimento: com R$ 100 de despesa diária e posição média de R$ 10 mil, o papel precisa andar 1% a seu favor POR DIA só para empatar — antes disso você está trabalhando de graça. Em PETR4, 1% cabe num único pavio de abertura, fácil de ver e caro de seguir. Escreva o seu número no plano ("por dia preciso de X% para pagar a mesa"): quem não conhece o próprio breakeven não sabe se o setup compensa.',
      },
      {
        title: 'IR do day trade (educacional)',
        text: 'No Brasil, o ganho LÍQUIDO mensal de operações comuns de DAY TRADE paga alíquota de 20%, com apuração MENSAL e DARF — e a isenção de R$ 20 mil das vendas comuns NÃO vale para day trade: há imposto mesmo em ganho pequeno. PERDAS de day trade compensam ganhos de day trade (no próprio mês e nos meses seguintes); perdas de operações comuns (swing) compensam ganhos comuns até o fim do ano — caixas separados que não se misturam. TUDO aqui é mapa educacional: regra muda e caso concreto se confirma com contador/site da Receita antes de declarar.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking em PETR4: 1) calcule com SEUS números reais o custo de um round trip (corretagem por ordem × 2 pontas + emolumentos); 2) multiplique pela sua frequência alvo e pelos ~21 pregões do mês; 3) divida pelo seu capital e anote no Diário o breakeven em % ao mês. Esse número — e não um setup — é o primeiro critério de viabilidade do seu day trade.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: calcular só a corretagem e esquecer emolumentos e spread. Erro 2: pensar em custo por operação e não por MÊS (frequência é multiplicador). Erro 3: descobrir o IR em janeiro — 20% mensal sobre o ganho líquido precisa estar na planilha desde a primeira operação. Checklist: sei meu custo por round trip? sei meu breakeven mensal em %? sei a diferença de apuração entre day trade e swing? Se faltou um, refaça a conta antes de operar de novo.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'quiz',
      question: 'R$ 10 de despesa total por round trip, 10 operações/dia, 21 pregões no mês. Capital de R$ 30 mil: quanto o capital precisa render SÓ para empatar com o custo?',
      hint: 'Primeiro o pedágio mensal em reais; depois divida pelo capital.',
      choices: ['cerca de 0,7% ao mês', 'cerca de 7% ao mês', 'custo é irrelevante no varejo'],
      answer: 'cerca de 7% ao mês',
      explanation:
        'R$ 10 × 10 operações × 21 pregões = R$ 2.100 de pedágio mensal; sobre R$ 30 mil são 7% — o capital trabalha um mês inteiro só para pagar a mesa. É por isso que frequência alta com capital pequeno raramente sobrevive: o breakeven come o edge antes do lucro.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-risco-intra',
    emoji: '🛑',
    title: 'Risco intradiário: stop, limite diário e sizing',
    track: 'day-trade',
    summary: 'Risco por operação de 0,5–1%, limite de perda no dia e a matemática que corta a sequência de perdas.',
    level: 'intermediário',
    minutes: 12,
    objectives: [
      'Dimensionar risco por operação menor que no swing (0,5–1% da conta)',
      'Definir limite de perda diária e semanal antes de abrir o mercado',
      'Explicar por que sequência de perdas exige stop real, nunca mental',
    ],
    takeaways: [
      'Intradiário: risco por operação MENOR — frequência multiplica exposição',
      '2–3 stops no dia = dia encerrado; a semana tem teto também',
      'Stop mental não existe no intradiário: preço atravessa nível em segundos',
    ],
    sections: [
      {
        title: 'Sizing: risco menor que no swing',
        text: 'No intradiário o risco por operação é MENOR que no swing — 0,5% a 1% da conta por entrada, contra 1–2% toleráveis no posicional. O motivo é frequência: quem opera 10 vezes/dia arrisca o capital 10 vezes, e o dia ruim concentra as piores sequências justamente quando seu emocional está pior. Definir o tamanho ANTES do gatilho é o que separa um dia ruim de um dia fatal.',
      },
      {
        title: 'Limite diário e semanal',
        text: 'Antes do leilão de abertura, escreva o máximo de RISCO no dia (ex.: 2–3 stops de 1% = −2 a −3% encerra a sessão) e o máximo na SEMANA (ex.: −5% encerra a semana, volte segunda). O limite diário existe porque perda em sequência não é má sorte: indica leitura errada do dia, e continuar é apostar contra o próprio diagnóstico. Quem "para quando quiser" nunca para no número — para quando o dano já é grande.',
      },
      {
        title: 'A matemática da sequência',
        text: '4 stops de 1% são −4% na conta — e recuperar 4% exige +4,17%, porque o denominador encolheu. O buraco cresce com a profundidade: −10% exige +11%, −20% exige +25%, −50% exige +100%. Nenhum ganho tem a mesma assimetria: a perda desconta sobre uma base menor e a recuperação soma sobre uma base maior — por isso o dia ruim precisa morrer pequeno.',
      },
      {
        title: 'Stop mental não existe',
        text: 'No intradiário o preço atravessa um nível em SEGUNDOS: no tempo em que você "decide" honrar o stop mental, o movimento já dobrou de tamanho. Stop é ORDEM real na plataforma, colocada junto da entrada e sem negociação com você mesmo; gatilho e stop nascem juntos no plano. Quem move stop intradiário "porque está voltando" trocou um risco definido por outro indefinido — e o mercado cobra caro o indefinido.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Abra o Tracking em VALE3 e leia a zona atual do RSI(14) — sobrecompra/sobrevenda é CONTEXTO para planejar uma entrada intradiária, nunca gatilho isolado. Depois escreva o plano hipotético nas 4 linhas: entrada, stop, alvo e tamanho com risco de 0,5%, mais o limite do dia (2 stops = sessão encerrada). No Diário, deixe escrito ANTES de precisar dele: qual número encerra meu dia.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: usar tamanho de swing no intradiário ("é rápido, resolve rápido" — o stop diz o contrário). Erro 2: limite diário vago ("paro se estiver ruim") em vez de número. Erro 3: stop mental "adaptável" ao humor da tela. Checklist: risco por operação ≤1%? limite diário e semanal escritos? stop como ordem real junto da entrada? Se faltou um, você ainda não tem plano intradiário — tem intenção.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'rsi-zone',
      question: 'Planejando uma entrada intradiária: em que zona está o RSI(14) de VALE3 agora?',
      hint: 'O card de indicadores mostra sobrecompra, neutro ou sobrevenda — é o contexto da entrada, não o gatilho.',
      choices: ['sobrecompra', 'neutro', 'sobrevenda'],
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-leitura-intra',
    emoji: '🕰️',
    title: 'Leitura intradiária: abertura, leilões e volume',
    track: 'day-trade',
    summary: 'O relógio do pregão: leilão de abertura, os 30 minutos decisivos, o meio do dia seco e o fechamento.',
    level: 'avançado',
    minutes: 13,
    objectives: [
      'Mapear o pregão por janelas: abertura, meio do dia e fechamento',
      'Explicar por que o gráfico diário esconde a realidade intradiária',
      'Usar volume e pavios intradiários para separar movimento real de armadilha',
    ],
    takeaways: [
      'Leilão 9h30–10h forma o preço de abertura; pressa é armadilha',
      'Primeiros 30 min: maior volume E maior taxa de engano',
      'Meio do dia é volume seco; fechamento reúne a segunda janela de volume',
    ],
    sections: [
      {
        title: 'O relógio do pregão',
        text: 'O pregão brasileiro tem hora marcada: leilão de abertura entre 9h30 e 10h (ordens entram, nada executa, o preço de abertura se forma ali), pregão regular até ~16h55 e leilão de fechamento. Cada janela tem personalidade própria — volume, velocidade e taxa de engano diferentes. Operar "o dia inteiro" como se fosse uma coisa só é pagar para descobrir onde estão as armadilhas.',
      },
      {
        title: 'Abertura: o volume grosso e a armadilha',
        text: 'Os primeiros 30 minutos concentram o MAIOR volume do dia — e também a maior taxa de engano: os stops de todo mundo estão visíveis, a notícia da manhã ainda está sendo precificada e os falsos rompimentos se sucedem antes de a direção real aparecer. O profissional de intradiário ou opera a abertura com regras muito estritas ou deixa ela passar: o movimento fácil de ver é o mais caro de seguir.',
      },
      {
        title: 'Meio do dia e fechamento',
        text: 'Do meio da manhã até a tarde o volume SECA: movimentos curtos, alvo de algoritmos, pouco combustível para tendência — é onde o iniciante operando de tédio doa spread. O fechamento reúne a segunda janela de volume (ajuste de fundos, fechamento de posições) e costuma definir o candle final com mais convicção. Dia com direção frequentemente só se revela no fechamento — e quem precisava de movimento já operou demais antes.',
      },
      {
        title: 'O diário mente para o intradiário',
        text: 'Um candle diário "tranquilo" esconde quase 7 horas de leilões, gaps intradiários e reversões completas: a máxima e a mínima do dia podem ter acontecido em 10 minutos de abertura. Decisão intradiária exige tempo gráfico intradiário (1, 5, 15 min) lido COM o contexto do diário: o diário dá a direção maior, o intradiário dá o gatilho e o stop. E volume intradiário confirma: rompimento de nível com volume grosso é participação; o mesmo rompimento em volume seco é isca.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking em PETR4: 1) identifique a tendência do DIÁRIO — o contexto maior que precisa estar a favor (ou claramente contra, com confirmação) de qualquer operação intradiária; 2) marque a máxima e a mínima de ontem e a região da abertura de hoje; 3) escreva qual janela você operaria e por quê. Sem janela definida, você não tem método — tem curiosidade.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: decidir intradiário olhando só o diário (o diário resume, não narra). Erro 2: perseguir o rompimento da abertura sem volume nem confirmação. Erro 3: operar o meio do dia por tédio, pagando spread em movimento seco. Checklist: sei que horas são e o que essa janela costuma fazer? o volume confirma o movimento que estou seguindo? a direção do diário está a favor? Se faltou um, a tela espera mais do que você.',
      },
    ],
    symbol: 'PETR4',
    exercise: {
      type: 'trend',
      question: 'Antes de qualquer gatilho intradiário: qual é a tendência ATUAL de PETR4 no gráfico diário (o contexto maior)?',
      hint: 'Preço vs MM20/MM50 no Tracking: alta, baixa ou lateral.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-psicologia',
    emoji: '🧠',
    title: 'Psicologia do day trade: tilt e rotina',
    track: 'day-trade',
    summary: 'Tilt, overtrading e fadiga de decisão — e as regras que cortam o dia ruim antes dele crescer.',
    level: 'intermediário',
    minutes: 12,
    objectives: [
      'Reconhecer tilt e overtrading em tempo real',
      'Aplicar regras anti-tilt: pausa, limite diário e janelas de operação',
      'Montar journaling intradiário de uma linha por operação',
    ],
    takeaways: [
      'Tilt = operar para RECUPERAR perda; o feedback vem em minutos',
      '2 stops seguidos: pausa obrigatória; limite do dia: inegociável',
      'Uma linha por operação transforma emoção em dado',
    ],
    sections: [
      {
        title: 'Tilt: a perda que quer ser vingada',
        text: 'TILT é operar para RECUPERAR o que se perdeu — não porque o setup existe, mas porque a perda incomoda. No intradiário o feedback é imediato: o stop bate em minutos e a próxima "oportunidade" aparece em segundos, então o tilt se instala mais rápido e custa mais caro que em qualquer outro horizonte. O sintoma clássico é dobrar o tamanho depois de um stop: a conta passa a ser gerida pela emoção — e emoção não tem stop.',
      },
      {
        title: 'Overtrading e fadiga de decisão',
        text: 'O dia tem poucas boas entradas — mas tem MUITAS telas cheias de movimento. Operar sem janela definida vira OVERTRADING: 15, 30 operações, cada uma com menos critério que a anterior, somando custo e ruído. Depois de dezenas de decisões rápidas chega a FADIGA DE DECISÃO: o cérebro começa a aceitar qualquer gatilho para encerrar a incerteza — e o mercado cobra caro a mão cansada.',
      },
      {
        title: 'Regras anti-tilt (que valem por serem simples)',
        text: 'As regras funcionam por serem mecânicas: 2 stops seguidos = pausa obrigatória de 15 minutos LONGE da tela; limite de perda diária batido = dia encerrado, sem "só mais uma"; em tilt, PROIBIDO operar a primeira meia hora (o movimento que tirou você do eixo ainda está fresco). Dia ruim não é semana ruim: o limite semanal impede um dia de virar rombo. A regra não te faz ganhar — te faz PARAR, o que no intradiário vale mais.',
      },
      {
        title: 'Journaling de uma linha por operação',
        text: 'Cada operação ganha UMA linha no Diário: hora, direção, entrada/stop/saída, motivo em uma frase e a emoção em uma palavra. No fim do dia, 30 segundos de leitura mostram o padrão que a memória esconde: perdas concentradas após a primeira, ganhos abandonados por medo, overtrading na janela seca. Tilt vira DADO quando está escrito — e dado se corrige com regra, não com força de vontade.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'BTC negocia 24/7 — o "day trade" de cripto não tem sino de fechamento e é a fábrica perfeita de tilt: sempre há movimento, sempre há "recovery" à caça. No Tracking em BTC: leia tendência e RSI, e escreva qual JANELA diária você permitiria operar (horário fixo, duração fixa). Depois registre no Diário a frase do seu limite: "2 stops ou −2% encerram meu dia, sem exceção" — escrita antes, cobrada depois.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: achar que tilt é coisa de fraco — é coisa de humano cansado com tela ligada. Erro 2: pausa "quando der" em vez de gatilho definido (2 stops). Erro 3: journaling mental ("eu lembro de tudo") — memória reconstrói, papel registra. Checklist: sei meu gatilho de pausa? sei meu limite do dia de cabeça, em número? escrevi a última operação em uma linha? Se faltou um, o próximo dia começa pela regra, não pela tela.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'quiz',
      question: 'Você tomou 2 stops seguidos em 20 minutos e a mão já coça para "recuperar". A resposta que protege a conta é:',
      hint: 'Tilt usa "recuperar" como objetivo — exatamente quando o critério piora.',
      choices: [
        'aumentar o tamanho para recuperar o prejuízo mais rápido',
        'pausa de 15 minutos longe da tela; se o limite do dia já bateu, sessão encerrada',
        'continuar operando sem parar para manter o "ritmo"',
      ],
      answer: 'pausa de 15 minutos longe da tela; se o limite do dia já bateu, sessão encerrada',
      explanation:
        'A pausa devolve a leitura que o tilt tirou; o limite diário corta a sequência antes de ela virar rombo. Dobrar tamanho após stop é entregar a conta à emoção — e emoção não tem stop.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-rotina',
    emoji: '🗂️',
    title: 'Rotina e setup do profissional',
    track: 'day-trade',
    summary: 'Pré-mercado, horários fixos, plano escrito antes do gatilho e revisão de 15 minutos no fim.',
    level: 'intermediário',
    minutes: 12,
    objectives: [
      'Montar o pré-mercado: cenário, níveis do dia e agenda econômica',
      'Escrever o plano da operação (entrada, stop, alvo, tamanho) ANTES do gatilho',
      'Fechar o dia com revisão de 15 minutos e ferramentas mínimas',
    ],
    takeaways: [
      'Sem entrada, stop, alvo e tamanho escritos, não há operação — há improviso',
      'Profissional opera em JANELA de horário, não o dia inteiro',
      'Pré e pós-mercado de 15–20 min valem mais que 3 horas de tela',
    ],
    sections: [
      {
        title: 'Pré-mercado: o dia começa antes do leilão',
        text: 'Vinte minutos antes das 9h30, o profissional escreve o CENÁRIO: o que a agenda econômica traz (IPCA, Selic, payroll/CPI lá fora — dado forte move o intradiário inteiro), quais níveis importam hoje (máxima e mínima de ontem, fechamento, gaps) e que notícia bate no papel escolhido. Sem esse roteiro, a abertura te encontra reagindo — e reagir é o papel do amador. O plano do dia cabe em 5 linhas; quem não consegue escrevê-las não tem dia, tem sorte.',
      },
      {
        title: 'Plano da operação: quatro linhas antes do clique',
        text: 'Toda entrada tem as 4 linhas escritas ANTES do gatilho: ENTRADA (nível/condição), STOP (preço exato, ordem real), ALVO (ganho/risco na razão definida) e TAMANHO (risco de 0,5–1% da conta). Faltando qualquer uma, não é operação — é improviso com expectativa. É o plano escrito que permite julgamento frio: você avalia o QUE escreveu, não o QUE sentiu no calor do movimento.',
      },
      {
        title: 'Horários fixos: janela, não o dia inteiro',
        text: 'O profissional opera em JANELA: a abertura (com regras estritas) e/ou o fechamento — nunca "o dia inteiro de olho na tela". Horário fixo de início, horário fixo de fim, pausas marcadas: a regularidade é o que mantém a qualidade da decisão alta quando o movimento finalmente vem. Sente vontade de "acompanhar" fora da janela? A companhia custa spread.',
      },
      {
        title: 'Ferramentas mínimas — e nenhuma dependência de sinal',
        text: 'O kit mínimo é honesto: COTADOR em tempo real, TEMPO GRÁFICO compatível com o horizonte (1–15 min apoiado no diário) e o BOOK para ver a profundidade. O que não entra no kit: "sinal" de terceiro em grupo de mensagens — o sinal chega atrasado, você não sabe qual stop ele tem e você não aprende NADA para o próximo dia. Quem ensina método dá critério; quem vende sinal cria dependência rentável (para ele).',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Tracking em ITUB4: 1) leia o suporte mais próximo (S1) e a resistência (R1) — eles delimitam o campo de jogo do dia; 2) escolha a janela que você operaria e escreva o plano hipotético nas 4 linhas (entrada, stop, alvo, tamanho com 0,5% de risco); 3) guarde no Diário para conferir amanhã o que o papel fez. Plano conferido no dia seguinte vale dez planos nunca revisados.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: abrir a plataforma antes de abrir o plano. Erro 2: "acompanhar o mercado" o dia todo sem janela — custo e fadiga sem operação boa. Erro 3: revisar o dia "de cabeça" em vez de 15 minutos escritos (o que funcionou, o que envergonhou, o que muda amanhã). Checklist: cenário de 5 linhas escrito? 4 linhas por operação antes do clique? revisão de 15 min marcada no fim do dia? Se faltou um, a rotina ainda não existe.',
      },
    ],
    symbol: 'ITUB4',
    exercise: {
      type: 'support',
      question: 'Pré-mercado: qual é o preço do suporte mais próximo (S1) de ITUB4 agora? Anote-o como referência do dia (tolerância de 3%)',
      hint: 'Veja a linha tracejada verde "S1" no gráfico e a linha "Suporte" no card de níveis do Tracking.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-viver-de-isso',
    emoji: '🧮',
    title: 'Viver de trading: a matemática que ninguém conta',
    track: 'day-trade',
    summary: 'Expectativa líquida, capital necessário, reserva separada, meses negativos e plano B — a conta antes do sonho.',
    level: 'avançado',
    minutes: 14,
    objectives: [
      'Calcular expectativa: winrate × payoff − custos (em R)',
      'Dimensionar o capital que uma renda mensal realista exige',
      'Montar a estrutura de sobrevivência: reserva, retiradas e plano B',
    ],
    takeaways: [
      'Edge líquido de 1–2% ao mês já é elite; renda vem de CAPITAL, não de milagre',
      'Reserva de 12 meses SEPARADA da conta de operação',
      'Meses negativos consecutivos são normais — plano B é obrigatório',
    ],
    sections: [
      {
        title: 'Expectativa: a única conta que paga boletos',
        text: 'EXPECTATIVA = (winrate × ganho médio) − (taxa de erro × perda média) − custos, medida em R (o risco de uma operação). Exemplo honesto: 40% de acerto com payoff 2:1 dá +0,2R bruto por operação; descontando custos sobra talvez +0,15R — só isso, repetido milhares de vezes com risco pequeno, gera renda. Nenhum "preciso de R$ X este mês" muda esse número: quem não tem expectativa positiva LÍQUIDA está pagando para trabalhar.',
      },
      {
        title: 'A conta da renda: capital antes de coragem',
        text: 'Quem precisa de R$ 8 mil/mês e opera com edge líquido de 1–2% ao mês — nível que já é ELITE, sustentado por pouquíssimos — precisa de R$ 400 mil a R$ 800 mil operando. Com R$ 50 mil, "viver de trading" exige 16% ao mês líquido, mês após mês: o 1% da aula 1 pode até existir, mas PLANEJAR a família em cima dele é apostar, não viver. Renda de trading é função de CAPITAL × edge pequeno e estável — nessa ordem.',
      },
      {
        title: 'Drawdown: a parte da curva que ninguém posta',
        text: 'Mesmo com edge real, meses NEGATIVOS acontecem — às vezes 2 ou 3 seguidos, sem que o método tenha "quebrado". No meio do drawdown a conta encolhe e as contas de casa não: você paga boletos com um capital menor que o do mês passado. É por isso que a RESERVA de 12 meses de custo de vida fica SEPARADA da conta de operação: reserva não sofre drawdown, e boleto vencendo na cabeça destrói qualquer edge — ninguém opera bem com o aluguel apertando.',
      },
      {
        title: 'Retiradas, IR e plano B',
        text: 'Retirada é DECISÃO marcada no calendário (ex.: fim do mês, % fixo do lucro), não visita ao caixa quando a vontade bater — e, no day trade comum, lembre dos 20% de IR apurados mensalmente na hora de projetar a renda líquida (confirme seu caso com contador). PLANO B é obrigatório: profissão paralela, renda secundária e uma REGRA DE DESLIGAMENTO escrita (ex.: capital cair 30% do topo = parar e reavaliar). Quem vive de trading sem plano B não é trader livre — é desempregado com posição aberta.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'No Diário, faça a conta com números SEUS: 1) a renda mensal que você precisa; 2) o capital necessário a 1% e a 2% líquidos ao mês (renda ÷ 0,01 e renda ÷ 0,02); 3) a reserva de 12 meses separada; 4) sua regra de desligamento por drawdown. Compare o resultado com seu capital real — a diferença é a DISTÂNCIA honesta entre você e "viver disso", e ela se fecha com anos de processo ou não se fecha.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: projetar renda com edge de 10%+/mês porque "viu alguém conseguir" um mês bom. Erro 2: reservinha misturada com capital de operação (drawdown vira crise doméstica). Erro 3: sem regra de desligamento — o drawdown define o fim, não você. Checklist: sei minha expectativa líquida em R com dados meus? sei o capital que minha renda exige a 1–2%? tenho 12 meses separados e um plano B? Se faltou um, o plano de viver disso é página de diário, não projeto de vida.',
      },
    ],
    symbol: 'VALE3',
    exercise: {
      type: 'quiz',
      question: 'Renda-alvo de R$ 8 mil/mês com edge líquido realista de 1–2% ao mês exige capital de operação de aproximadamente:',
      hint: 'Renda ÷ edge mensal. Comece pelos 1%.',
      choices: ['R$ 40 mil a R$ 80 mil', 'R$ 400 mil a R$ 800 mil', 'capital é irrelevante, basta operar mais por dia'],
      answer: 'R$ 400 mil a R$ 800 mil',
      explanation:
        'R$ 8.000 ÷ 2% = R$ 400 mil; ÷ 1% = R$ 800 mil — e ainda com reserva de 12 meses separada e plano B. Com capital pequeno, fechar a conta exige edge irreal de dois dígitos por mês: exatamente a promessa que a aula 1 ensinou a desconfiar.',
    },
    sources: ['conteúdo autoral do app'],
  },
  {
    id: 'dt-red-flags',
    emoji: '🚩',
    title: 'Promessas e red flags do day trade',
    track: 'day-trade',
    summary: 'Sinais VIP, "30% ao mês" e fotos de lifestyle: o kit completo de quem vende curso — e como avaliar quem ensina.',
    level: 'iniciante',
    minutes: 11,
    objectives: [
      'Listar as red flags clássicas de quem vende "renda com day trade"',
      'Avaliar uma fonte de ensino com critérios verificáveis',
      'Aplicar a regra: quem promete retorno está vendendo, não ensinando',
    ],
    takeaways: [
      'O vendedor ganha do CURSO — o cliente é o negócio, não o trade',
      'Ensino legítimo: track record auditáveis e risco antes do setup',
      'Promessa de retorno é red flag em si: fuja por princípio',
    ],
    sections: [
      {
        title: 'O kit completo do vendedor',
        text: 'O anúncio sempre tem o mesmo elenco: "SINAIS VIP" pagos por mês, RENDA GARANTIDA ou "30% ao mês", curso que promete riqueza em semanas, fotos de lifestyle (carro importado, praia, notebook na piscina), urgência ("últimas vagas", "turma fecha hoje") e depoimentos sem auditoria. Nenhuma dessas peças é evidência de competência em mercado — todas são técnica de venda para um público que a aula 1 já mostrou perder na base.',
      },
      {
        title: 'Por que a fórmula funciona (e em quem)',
        text: 'A promessa mira quem está insatisfeito com a renda e sem tempo para processo: "sem estudar por anos, só seguir os sinais". O viés de sobrevivência faz o resto — o aluno que se deu bem por sorte posta o print, os mil que quebraram somem. E o detalhe estrutural: o vendedor ganha da ASSINATURA e do curso, não do mercado — se o sinal prestasse de verdade, o próprio retorno composto faria dele dono de banco em poucos anos.',
      },
      {
        title: 'Como avaliar quem ensina de verdade',
        text: 'Ensino legítimo sobrevive a perguntas chatas: TRACK RECORD auditável (conta real verificável, com DRAWDOWN e perdas à mostra — não só prints verdes)? RISCO ensinado antes do setup (custos, IR, sizing) ou só "entradas mágicas"? O professor existe há anos, sob nome verificável, ou é um avatar com 6 meses de rede social? Perguntas assim afastam 9 de 10 "mentores" — o décimo costuma ser um professor de verdade.',
      },
      {
        title: 'A regra de ouro',
        text: 'QUEM PROMETE RETORNO ESTÁ VENDENDO ALGO, NÃO ENSINANDO — a frase vale como filtro universal, antes de qualquer análise. Promessa de renda garantida nem sequer é prática admitida para profissionais regulados do mercado; quando aparece num anúncio de curso, é porque anúncio não é regulado. O ensino real de day trade tem três promessas honestas: custo, risco e trabalho — qualquer promessa fora dessa lista é isca.',
      },
      {
        title: 'Exemplo guiado no app (passo a passo)',
        text: 'Encontre um anúncio real de "renda com day trade/sinais" (rede social, sem citar nomes) e marque no Diário cada red flag do kit: sinal pago? % prometido? lifestyle? urgência? depoimento sem auditoria? Depois aplique as perguntas chatas: onde está o track record auditável? onde está o capítulo de risco? Conte quantas sobreviveram — o número que sobrar é a probabilidade de esse vendedor ser professor, não caça.',
      },
      {
        title: 'Erros comuns e checklist',
        text: 'Erro 1: testar "só um mês" com dinheiro real — o custo não é a assinatura, é a operação guiada por sinal de terceiro. Erro 2: confundir carisma e audiência com competência verificável em mercado. Erro 3: achar que a exceção estatística se compra por R$ 97/mês. Checklist: a fonte promete algum retorno? mostra perdas e drawdown? ensina risco antes do setup? Se a primeira for sim ou as duas últimas forem não, o próximo clique é o X da aba.',
      },
    ],
    symbol: 'BTC',
    exercise: {
      type: 'quiz',
      question: 'Um "mentor" promete 30% ao mês via sinais VIP e o perfil é só foto de carro e praia. A leitura correta é:',
      hint: 'Faça a conta: 30% ao mês compostos por 2 anos.',
      choices: [
        'ele domina o mercado — vale assinar e seguir',
        'ele ganha da assinatura, não do trade: promessa de retorno é a maior red flag',
        'assinar só para "testar" 1 mês com valor pequeno',
      ],
      answer: 'ele ganha da assinatura, não do trade: promessa de retorno é a maior red flag',
      explanation:
        '30% ao mês compõe: R$ 10 mil virariam mais de R$ 5 milhões em 2 anos — ninguém com essa máquina vende sinal por assinatura. Quem promete retorno está vendendo algo; o produto é você, não o lucro.',
    },
    sources: ['conteúdo autoral do app'],
  },
];

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((lesson) => lesson.id === id.toLowerCase());
}

/** Trilhas de formação: rótulo e ordem. */
export const TRACK_LABELS: Record<string, string> = {
  fundamentos: 'Fundamentos do mercado',
  cripto: 'Cripto',
  'renda-fixa': 'Renda fixa',
  acoes: 'Ações & fundamentalista',
  fundos: 'FIIs & fundos',
  risco: 'Risco & portfólio',
  psicologia: 'Psicologia do investidor',
  internacional: 'Internacional',
  macro: 'Macro e cenário',
  tecnica: 'Análise técnica avançada',
  'day-trade': 'Day trade & viver de trading',
};

/** Descrição rica por trilha: o que cobre, para quem e em que ordem estudar. */
export interface TrackMeta {
  label: string;
  tagline: string;
  description: string;
  goals: string[];
  order: number;
}

export const TRACK_META: Record<string, TrackMeta> = {
  fundamentos: {
    label: 'Fundamentos do mercado',
    tagline: 'A base: gráfico, tendência, risco/retorno',
    description:
      'O ponto de partida obrigatório. Aqui você aprende a ler um gráfico sem se enganar com a janela, identificar tendência com médias, usar RSI como contexto (nunca como gatilho isolado), calcular ganho/risco antes de qualquer decisão e entender ciclos e diversificação. Quem domina esta trilha erra menos nas outras — é o vocabulário comum do app (Tracking, Radar, Analista).',
    goals: ['Ler tendência, RSI e níveis no Tracking', 'Calcular ganho/risco antes de decidir', 'Entender ciclos e diversificação real'],
    order: 1,
  },
  'renda-fixa': {
    label: 'Renda fixa',
    tagline: 'O porto seguro: juro real, Tesouro, crédito',
    description:
      'Do juro básico ao crédito privado. Você vai entender Selic/CDI/juro real, os três Tesouros, CDB/LCI/LCA com FGC, debêntures incentivadas e como montar escada de vencimentos com liquidez. Trilha essencial para reserva de emergência, metas e para comparar qualquer ativo de risco contra o custo de oportunidade.',
    goals: ['Calcular juro real e comparar produtos', 'Montar reserva + escada de vencimentos', 'Avaliar crédito privado e FGC'],
    order: 2,
  },
  acoes: {
    label: 'Ações & fundamentalista',
    tagline: 'Ser sócio: lucro, múltiplos, balanço',
    description:
      'Da tese de sócio ao balanço. P/L, P/VP e DY sem cair na armadilha de valor, ROE e margens com dívida sob controle, dividendos sustentáveis vs armadilha de DY, leitura de DRE/balanço e valuation por fluxo de caixa. Fecha com red flags contábeis — o que faz você DESISTIR de uma empresa.',
    goals: ['Comparar múltiplos com contexto', 'Ler DRE, dívida e caixa', 'Detectar armadilhas de valor e contábeis'],
    order: 3,
  },
  fundos: {
    label: 'FIIs & fundos',
    tagline: 'Renda mensal e gestão terceirizada',
    description:
      'Tijolo vs papel, vacância e inadimplência, ETFs como núcleo da carteira, taxa de administração como inimigo silencioso, análise prática de FII e o que olhar em multimercados. O objetivo é montar renda com previsibilidade e saber quando terceirizar (ETF/fundo) em vez de escolher ativo por ativo.',
    goals: ['Avaliar FII por vacância e risco', 'Usar ETF como núcleo', 'Ler taxa e lâmina de fundo'],
    order: 4,
  },
  tecnica: {
    label: 'Análise técnica avançada',
    tagline: 'Candles, volume e divergências',
    description:
      'Depois da base, a leitura fina do gráfico: candles e pavios, volume como confirmação, divergências de momentum e armadilhas de rompimento. Tudo com o gráfico do app ao lado — cada padrão é validado contra dados reais, não contra desenho de livro.',
    goals: ['Ler candles e sombras', 'Usar volume para confirmar', 'Detectar divergências e falsos rompimentos'],
    order: 5,
  },
  macro: {
    label: 'Macro e cenário',
    tagline: 'Juros, inflação, câmbio e fiscal',
    description:
      'O pano de fundo que move tudo: Selic e IPCA na prática, ciclo econômico e onde estamos nele, fiscal e dívida pública (o risco brasileiro estrutural), câmbio e fluxo global. Quem entende macro erra menos na alocação — sabe quando o vento está a favor ou contra cada classe.',
    goals: ['Ler Selic/IPCA e juro real', 'Posicionar-se no ciclo econômico', 'Avaliar risco fiscal e câmbio'],
    order: 6,
  },
  risco: {
    label: 'Risco & portfólio',
    tagline: 'Sobreviver para compor',
    description:
      'A trilha que separa amador de profissional: position sizing, correlação real (causas, não nomes), drawdown e assimetria do prejuízo, perfil e ordem das coisas, alavancagem e stops. Regra de ouro: errar pequeno é sobreviver; acertar grande é bônus.',
    goals: ['Dimensionar posição por risco', 'Montar carteira descorrelacionada', 'Usar stops sem se sabotar'],
    order: 7,
  },
  psicologia: {
    label: 'Psicologia do investidor',
    tagline: 'Processo vence talento',
    description:
      'Viéses que quebram conta (aversão à perda, confirmação, ancoragem, FOMO), plano escrito antes, diário depois e journaling avançado para transformar erro em dado. Processo que melhora com dados vence talento — o app inteiro foi desenhado como antídoto estrutural.',
    goals: ['Reconhecer seus viéses em tempo real', 'Operar com plano e diário', 'Transformar erros em padrão mensurável'],
    order: 8,
  },
  cripto: {
    label: 'Cripto',
    tagline: 'Alta volatilidade, regras próprias',
    description:
      'Do zero à custódia: o que é, por que BTC primeiro, seed phrase e segurança, tributação no Brasil, ciclo do halving com dados ao vivo e altcoins/stablecoins sem ilusão. Volatilidade de 50%+ exige tamanho de posição de outro planeta — esta trilha calibra isso.',
    goals: ['Guardar com segurança (custódia)', 'Entender ciclo e tributação', 'Evitar armadilhas de altcoins'],
    order: 9,
  },
  internacional: {
    label: 'Internacional',
    tagline: 'Dólar, BDRs e mundo lá fora',
    description:
      'Proteção de moeda e acesso ao mundo: por que dólar, BDRs e ETFs em BRL com a conta do câmbio embutida, juros globais e Fed, commodities e geopolítica sem pânico — e o passo a passo prático para investir fora (corretora, imposto, declaração).',
    goals: ['Calcular o efeito do câmbio', 'Comparar BDR vs ETF vs conta fora', 'Ler Fed e commodities no contexto BR'],
    order: 10,
  },
  'day-trade': {
    label: 'Day trade & viver de trading',
    tagline: 'A atividade em que a maioria perde — com números',
    description:
      'A trilha sem fantasia sobre operar no mesmo pregão: o que é day trade, o que os dados reais dizem (a maioria do varejo perde depois dos custos), o pedágio de corretagem/emolumentos/IR, risco intradiário, tilt e rotina de profissional. Fecha com a matemática de viver disso — capital, reserva separada e plano B — e o kit completo de red flags de quem promete retorno. O objetivo é decisão informada, nunca promessa de renda.',
    goals: ['Calcular custos, breakeven e risco intradiário', 'Montar rotina com plano escrito antes do gatilho', 'Avaliar promessas e a matemática de viver de trading'],
    order: 11,
  },
};

export function trackOf(lesson: Lesson): string {
  if (lesson.track) return lesson.track;
  return lesson.id.startsWith('cripto-') ? 'cripto' : 'fundamentos';
}
