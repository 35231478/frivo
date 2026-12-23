# Caçada de defeitos: Relatórios, Inadimplentes e Fatura do cartão, 2ª volta

Varri os relatórios do financeiro e da operação, os Inadimplentes e a fatura do cartão de crédito. Procurei:
- total que não bate entre lista, painel, relatório e DRE;
- conta em dobro e arredondamento;
- fuso e data;
- filtro que não filtra;
- permissão furada;
- módulo desligado e 390px.

Os Inadimplentes e a fatura do cartão saíram quase sem defeito. O que achei de mais sério foi na Visão de caixa.

Os prints usam a base de QA com dados fictícios, a Polar Climatização. O script cria uma conta inativa com R$ 10.000 recebidos e uma previsão de contrato vencida, e apaga tudo no fim.

## RL2-1: a Visão de caixa deixava de fora toda conta inativada

**O que acontecia:**
- A Visão de caixa (a DRE pela base de caixa) monta o realizado pelo extrato.
- Sem o parâmetro `contas`, o extrato pega só as contas ativas e o "(Em branco)".
- O recebido e o pago numa conta que depois foi encerrada e inativada sumiam do mês em que aconteceram.
- Com isso, a Visão de caixa não batia com a Análise de pagamentos e recebimentos, que conta todas as contas, nem com a DRE de competência.
- No cartão é pior: um cartão quitado e inativado tira todas as despesas dele, e o pagamento da fatura também fica fora, porque é transferência. O resultado sobe.

**Como reproduzir:**
1. Na conta "Banco Antigo", receba R$ 10.000 em fevereiro.
2. Inative a conta.
3. A Visão de caixa de fevereiro perde os 10.000, mas a Análise de pagamentos e recebimentos e a DRE continuam com eles.

**Correção:**
- `extratoDaEmpresa` ganhou a opção `todasAsContas`.
- A Visão de caixa usa essa opção.
- O seletor do Extrato continua só com as ativas.

**Teste:** `tests/unit/cacada-relatorios2-pg.test.ts` › RL2-1. Falhava no master: `expected 0 to be 10000`.

**Prints:** `antes|depois-visao-caixa-conta-inativa-{1440,390}.png`.

**Fica para a outra sessão:** o Realizado do Fluxo mensal, da Análise por categorias e do Gráfico por categoria (`fluxo-caixa-server.ts:71` e `:151`) tem o mesmo corte quando a URL não traz `contas`. O arquivo está nos #1319 e #1355; avisei a sessão de Números batem, que pode usar a mesma opção.

## RL2-2: a previsão de contrato vencida aparecia como "Vencido" na Posição e na Relação de contas

**O que acontecia:**
- A previsão de contrato ainda não faturada (status PREVISTO) com vencimento passado entrava em "Vencido".
- Ela também entrava no "Maior atraso" da Posição de contas e no "Valor vencido" da Relação de contas.
- Os Inadimplentes e o card Vencidos (regra C6/F5) excluem a previsão, e a Situação dos contratos a põe em "A faturar".
- Assim, o mesmo cliente aparecia com R$ 500 vencidos e 12 dias de atraso num relatório e em dia nos outros.

**Como reproduzir:** uma previsão mensal de contrato de R$ 500 com vencimento em 10/12 e hoje sendo 22/12. Inadimplentes mostra 0 e a Posição de contas › Clientes mostra Vencido 500, com maior atraso de 12 dias.

**Correção:**
- A parcela da Relação ganhou `previsto`, e `valoresDaParcela` põe o em aberto dela em "A vencer".
- O "Próximo vencimento" da Posição só considera datas de hoje em diante, para a previsão vencida não virar um "próximo" no passado.

**Teste:** `cacada-relatorios2-pg` › RL2-2. Falhava no master: `expected 800 to be 300`.

**Prints:** `antes|depois-posicao-previsao-vencida-{1440,390}.png`.

## RL2-3: o PDF do Cumprimento de prazos saía só com "Exportar"

**O que acontecia:**
- A tela do Cumprimento de prazos pede Relatórios › Ver, mas o PDF pedia só Exportar.
- "Exportar" é também o exportar das listas e costuma estar ligado em perfis sem "Ver".
- Assim, quem não abria a tela baixava o PDF pela rota.

**Como reproduzir:** com um perfil que tem Relatórios › Exportar e não tem Ver, `GET /api/relatorios/cumprimento-prazos?periodo=todos` devolvia o PDF.

**Correção:** a rota pede as duas permissões.

**Teste:** `cacada-relatorios2-pg` › RL2-3. Falhava no master: `expected 200 to be 403`.

**Prints:** não há, porque a tela já recusava; a diferença está só na rota.

## Registrado, sem correção neste PR

**Já corrigido em PR aberto:**
- A exportação da Relação de contas não conferia se o módulo Financeiro estava ligado. Corrigido no #1381 e no #1353.
- Vendas por cliente e por vendedor somavam o valor original do lançamento parcelado, com as parcelas canceladas. O #1277 refaz o cálculo pelas parcelas válidas.

**Em código de outra sessão (avisada):**
- A página Relatórios e os personalizados consultam só os módulos financeiro, estoque, contratos e relatórios. Com NFS-e, Orçamentos ou Folha desligados, o card aparece e o clique termina em `/sem-permissao`. Os arquivos estão no #1363 e no #1326; avisei a sessão de Contratos.
- A aba Faturas do cartão não aplica o sigilo da folha: quem não tem Financeiro › Folha vê o nome e o valor da despesa de folha paga no cartão. O arquivo está no #1368 e no #1405; avisei a sessão de Números batem.

**Suspeitas e regras para decidir:**
- **Compras por categoria:** a NF-e de layout antigo, sem hora em `dEmi`, grava meia-noite UTC. A nota do dia 1º pode sumir dos dois meses.
- **Visão de caixa antes do saldo inicial:** ela também deixa de fora o recebido e o pago antes da data do saldo inicial da conta. Isso é correto para o saldo e discutível para o resultado.
- **Fatura do cartão:**
  - mudar o dia de fechamento ou de vencimento recalcula todo o histórico, e os pagamentos com `faturaMes` gravado ficam presos ao mês antigo;
  - o que falta de um pagamento parcial não passa para a próxima fatura;
  - dois "Pagar fatura" ao mesmo tempo passam na conferência, e o excedente vira crédito (D-xx: trava por cartão e mês);
  - a compra parcelada baixada toda no dia da compra cai numa fatura só.
- **Inadimplentes:** o vencimento é mostrado com `toISOString().slice(0,10)` em vez de `chaveDiaCivil`. Só difere com vencimento gravado com hora.
- **Agendador (`tabelaDre`):** soma em float; só aparece numa casa decimal residual no XLSX.

## Conferido sem defeito

- **Fatura do cartão:**
  - fechamento e vencimento no dia 31 em mês curto;
  - a compra no dia do fechamento vai para a próxima fatura;
  - crédito passado entre faturas, estorno e reabertura;
  - valores em centavos;
  - a rota de pagar exige permissão, usa a empresa da sessão e recusa cartão como origem;
  - cartão de outra empresa dá 404;
  - 390px.
- **Inadimplentes:** a mesma régua do card Vencidos (hoje não conta); o saldo parcial pelo `saldoDaConta`; previsão, perda, renegociada, cancelada e excluída ficam fora; o CSV sai com os filtros da aba.
- **Período:** fim do mês, `lt` do dia seguinte, e dia civil contra instante.
- **Análise de pagamentos e recebimentos:** o líquido é igual a `dinheiroDoRecebimento`; sigilo da folha e filtro de conta conferidos.
- **Relação de contas:** soma em centavos; o aberto e a perda só na última baixa do mês, sem conta em dobro.
- **Situação dos contratos e Retenções:** a primeira conta da fatura evita contar a mesma fatura em dois meses.
- **Exportações:** a tela e a rota têm a mesma permissão e os mesmos filtros.
- **Rotas da página Relatórios:** todas existem.
- **Personalizados e agendador:** filtram por empresa e conferem a permissão.
- **Boleto Inter:** nada a registrar.
