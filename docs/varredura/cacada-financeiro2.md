# Caçada de defeitos: Financeiro, 2ª volta (22/12/2026)

Esta volta varreu alertas, conciliação e OFX, contas e transferências, categorias e centros, fluxo de caixa, agendador de relatórios, análise de baixas e margem por OS. Não entraram contas a pagar e DRE, que estão com a sessão Contas a pagar (D-09, D-13, D-14 e D-15).

Os testes rodam em PostgreSQL real (`frivo_teste`), um teste por vez. Cada teste novo falha no master e passa neste ramo.

## Corrigidos

### FI2-1. O agendador mandava relatório de empresa desativada
- **Reproduzir:**
  1. Crie um agendamento "Todo dia".
  2. Desative a empresa no painel de administração. O login dela fica bloqueado.
  3. Rode `/api/cron/relatorios-agendados`.
- **Antes:** DRE, baixas e relação de contas continuavam saindo para os destinatários.
- **Correção:**
  - A rotina só pega agendamento de empresa ativa.
  - O responsável só vale com a empresa ativa, então o envio direto falha com o motivo.
- **Teste:** `agendador-relatorios-pg` › "caçada FI2-1". No master, saía um e-mail.

### FI2-2. Cartão: a conta que paga a fatura aceitava conta de outra empresa
- **Reproduzir:** `PATCH /api/cadastros/contas-bancarias/<cartão>` com `{"contaPagamentoId":"<conta de outra empresa>"}`, sem `tipo` no corpo.
- **Antes:**
  - A conferência só rodava com `tipo` no corpo, e a gravação passava.
  - A empresa B travava a exclusão de uma conta da empresa A: o `Restrict` da chave virava erro 500 no Excluir.
  - O mesmo valia para apontar o cartão para ele mesmo, para outro cartão ou para uma conta que não é cartão.
- **Correção:** sem `tipo`, a conta de pagamento só vale para um cartão e passa pela mesma conferência do cadastro em passos: da empresa, não é cartão, não é o próprio e está ativa.
- **Teste:** `fluxo-extrato-f9-contas-financeiras-pg` › "caçada FI2-2". No master, a conta da outra empresa era gravada.

### FI2-3. Data que não existe virava outro dia
- **Onde:** transferência entre contas, pagar a fatura do cartão e saldo inicial da conta (cadastro).
- **Reproduzir:** `POST /api/financeiro/transferencias` com `data:"2026-11-31"`.
- **Antes:**
  - Gravava em 01/12. A conferência era só do formato, e `new Date("2026-11-31T00:00:00Z")` vira 01/12.
  - Com `"2026-12-32"`, dava erro 500.
  - O mesmo acontecia com `saldoInicialEm: "2026-02-30"`, que virava 02/03.
- **Correção:** um dia que existe no calendário (`lib/datas/dia-existe.ts`, sem dependências, porque os schemas também rodam na tela). É a mesma regra do VF-22 e do VF-28.
- **Teste:** `datas-que-nao-existem` (schemas) e `fluxo-extrato-f9-contas-financeiras-pg` › "caçada FI2-3". No master, os três passavam.

### FI2-4. Renomear ou mover uma categoria criava nome repetido no grupo
- **Reproduzir:**
  1. No mesmo grupo, tenha "Aluguel" e "Aluguel 2".
  2. Edite "Aluguel 2" para "Aluguel".
  3. Ou mova uma "Aluguel" de outro grupo para este.
- **Antes:** salvava. Ficavam duas "Aluguel" no grupo, em linhas separadas na DRE, no fluxo mensal e na análise. A caçada C-4 só tinha fechado isso no criar.
- **Correção:** o editar usa a mesma conferência do criar, ignorando a própria categoria, com a mesma trava por empresa. Responde 409 com a mensagem.
- **Teste:** `plano-categorias-pg` › "caçada FI2-4". No master, respondia 200.
- **Prints (QA, Categorias › Editar "Locação de escada 2 (QA)" para "Locação de escada (QA)"):** `prints/cacada-financeiro2/{antes,depois}-renomear-categoria-{1440,390}.png`.
  - Antes: salva, e a lista fica com dois nomes iguais.
  - Depois: a mensagem de nome repetido, e nada muda.

FI2-1, FI2-2 e FI2-3 não têm tela. A data vem do seletor de data, e o resto é a rotina ou a API.

## Passado a outra sessão
- **Itaú na exclusão e inativação da conta:** o #1335 (sessão "Boletos") já bloqueia. Avisei aquela sessão que a coluna Boleto da lista de contas ainda só olha o Inter.

## Registrados (não corrigidos aqui)
- **D-xx, conciliação sem Contas a receber:** com Fluxo de caixa e Conciliar, o "Novo lançamento" de uma entrada cria a conta a receber e o recebimento, e conciliar `cr:` dá baixa. O lote do extrato e o Desfazer, ao contrário, pedem Contas a receber.
  - Recomendação, seguindo o Conta Azul: pedir Contas a receber para criar ou baixar receita pela conciliação. `conciliacao-permissao.ts` documenta a regra atual como intencional, então a decisão fica com o Edione.
- **Agendador, "Próximo envio":** com mais de 10 "Enviar agora" no mesmo dia, depois do automático, a tela pode mostrar "hoje" de novo, porque a chave é procurada só nos 10 últimos do histórico. Só afeta a exibição.
- **Excluir conta sem movimento:** contratos, recorrências e despesas de campo que apontam para ela ficam sem conta (`SetNull`), sem aviso.
- **Agendador, planilha da DRE:** o "Acumulado" soma em float. A célula pode guardar 0,30000000000000004, mas a formatação mostra o valor certo.

### 2ª volta: relatórios (agendador e pacote do contador)
- **D-xx, o agendador mostra a lista inteira a quem vê um relatório agendável qualquer.**
  - `listarAgendamentos` devolve todos os agendamentos da empresa, com destinatários, arquivos, pendências e erros. Quem não vê todos os relatórios de um agendamento só fica sem poder editá-lo (`podeEditar`).
  - Exemplo: quem tem só Contas a receber vê que a "DRE + Margem diária" vai para os e-mails da diretoria, e o histórico desses envios.
  - A lista para leitura é de propósito, então não mexi. Recomendação: listar só os agendamentos cujos relatórios a pessoa abre; ou, nos outros, esconder destinatários e histórico.
- **Cron em uma execução de 300 s, com a chave do dia gravada antes de gerar.** Com muitos agendamentos, os últimos ficam sem sair no dia, e o que estava em andamento fica "Enviando" e bloqueia nova tentativa. O #1361 (Rotinas, sessão "Boletos") envolve esse cron: avisei aquela sessão.
- **Pacote do contador:** passei à sessão de Contas a pagar (#1367) e à de Permissões (#1380), que mexem em `pacote-server.ts`:
  - O link de 7 dias remonta o ZIP com os dados de agora, mesmo depois de o contador ser revogado.
  - O pacote leva NFS-e de homologação como emitidas.
  - Suspeitas: as rotas não conferem o módulo ligado, e um novo clique depois de queda de conexão manda o e-mail duas vezes.
- **Sem defeito (conferido):**
  - Agendador: editar, excluir e pausar conferem a empresa; o período é calculado em Brasília; o dia do mês vai até 28; a chave única impede envio duplicado do cron.
  - CSV com `protegerFormula`.
  - DRE por centro de custo fecha com a DRE geral.
  - Margem por OS não conta em dobro.
