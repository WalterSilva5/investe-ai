import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-terms',
  imports: [RouterLink],
  template: `
    <div class="auth-page">
      <div class="auth-card" style="max-width:720px;text-align:left">
        <div class="brand">wsi-invest-ai</div>
        <h1>Termos de Uso (v1.0)</h1>
        <p class="muted small">Beta fechado — ferramenta educacional e analítica.</p>
        <div class="small" style="line-height:1.7">
          <p><strong>1. Natureza do serviço.</strong> O wsi-invest-ai organiza carteira, simula cenários e
          explica conceitos. Não é consultoria de valores mobiliários, não emite recomendação personalizada de
          compra/venda e não executa ordens.</p>
          <p><strong>2. Conta e acesso.</strong> O acesso no beta fechado é por convite. Você é responsável por
          guardar sua senha e por revogar sessões em dispositivos que não usa mais.</p>
          <p><strong>3. Seus dados.</strong> Tratamos os dados conforme a
          <a routerLink="/privacy">Política de Privacidade</a> (LGPD): acesso, correção, exportação e exclusão
          podem ser pedidos pelo app ou pelo encarregado.</p>
          <p><strong>4. Uso aceitável.</strong> É vedado tentar acessar dados de outro workspace, burlar cotas de
          IA ou usar o serviço para fins ilícitos.</p>
          <p><strong>5. Disponibilidade.</strong> Serviço em evolução; pode haver instabilidade e mudanças sem
          aviso prévio durante o beta.</p>
          <p><strong>6. Contato.</strong> Dúvidas sobre estes termos: responda ao e-mail do convite.</p>
        </div>
        <p style="margin-top:16px"><a routerLink="/login">← Voltar ao login</a></p>
      </div>
    </div>
  `,
})
export class TermsComponent {}
