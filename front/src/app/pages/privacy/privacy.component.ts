import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-privacy',
  imports: [RouterLink],
  template: `
    <div class="auth-page">
      <div class="auth-card" style="max-width:720px;text-align:left">
        <div class="brand">wsi-invest-ai</div>
        <h1>Política de Privacidade (v1.0)</h1>
        <p class="muted small">Resumo em linguagem simples (LGPD — Lei nº 13.709/2018).</p>
        <div class="small" style="line-height:1.7">
          <p><strong>1. O que coletamos.</strong> Conta (e-mail, nome), carteira e transações que você cadastra
          ou importa, conversas com o agente e registros técnicos (logs, uso de IA).</p>
          <p><strong>2. Para que usamos.</strong> Operar a ferramenta: exibir sua carteira, gerar análises e
          melhorar o serviço. Base legal: execução do contrato e consentimento.</p>
          <p><strong>3. Compartilhamento.</strong> Provedores de IA podem processar trechos das suas conversas
          fora do Brasil; chaves de API ficam criptografadas e nunca são exibidas. Não vendemos dados.</p>
          <p><strong>4. Seus direitos.</strong> Você pode pedir confirmação, acesso, correção, portabilidade e
          eliminação dos seus dados a qualquer momento.</p>
          <p><strong>5. Retenção.</strong> Mantemos os dados enquanto a conta existir; logs técnicos por prazo
          limitado. Excluir a conta remove carteira, transações e conversas.</p>
          <p><strong>6. Segurança.</strong> Senhas com Argon2, JWT curto com refresh rotativo, rate limit,
          isolamento por workspace e 2FA opcional.</p>
          <p><strong>7. Contato/DPO.</strong> Encarregado a definir antes da abertura pública; até lá, responda
          ao e-mail do convite.</p>
        </div>
        <p style="margin-top:16px"><a routerLink="/login">← Voltar ao login</a></p>
      </div>
    </div>
  `,
})
export class PrivacyComponent {}
