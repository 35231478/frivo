# Caçada de defeitos: Contas a pagar, Renegociação, Compras e mês fechado, 5ª volta

Varri o que mudou no financeiro desde a 4ª volta: despesa recorrente, rateio, renegociação, devolução ao fornecedor,
fechamento do mês, sigilo da folha, importações de documentos e a previsão dos pedidos de compra no fluxo.

Procurei:
- clique que não faz nada, erro de tela ou de console;
- total que não bate entre lista, painel, relatório e DRE;
- permissão furada (perfil sem acesso e outra empresa);
- conta em dobro, fuso e data;
- tela quebrada em 390.

Os prints usam a base de QA com dados fictícios, a Polar Climatização. O roteiro cria os lançamentos e apaga no fim.
Nenhuma correção precisa de SQL.

## F5-1: "Esta e as próximas" recuava o vencimento das próximas

**O que acontecia:**
- A despesa recorrente que vence no mês seguinte ao da competência (energia, aluguel, imposto) perdia um mês.
- Bastava mudar só o valor com "Esta e as próximas em aberto": a data saía do mês da competência, e não do mês em que a ocorrência vence.
- A série ficava com duas contas no mesmo dia, e o fluxo de caixa, com saída adiantada.
- O histórico das próximas não mostrava a mudança.

**Como reproduzir:**
1. Crie uma despesa de R$ 800, competência 31/01/2027, vencimento 10/02/2027, que repete todo mês por 4 vezes.
2. Edite a 2ª (10/03/2027): valor R$ 950, "Esta e as próximas em aberto", Salvar.
3. A 3ª vai de 10/04 para 10/03, junto com a 2ª, e a 4ª vai de 10/05 para 10/04.

**Correção:**
- Cada próxima fica no mês em que já vence. O dia só muda se a pessoa mudou o dia.
- O vencimento empurrado pelo fim de semana não vira o dia das próximas.
- A próxima que estava vencida e ganhou data futura volta a ficar em aberto.
- O histórico de cada próxima diz o que mudou, quem mudou e por qual conta.

**Teste:** `tests/unit/cacada-financeiro5-pg.test.ts` › "F5-1" (5 casos).

**Prints:** `antes|depois-proximas-{1440,390}.png`.

## F5-2: a devolução ao fornecedor deixava o rateio com o total antigo

**O que acontecia:**
- A devolução abate o valor da parcela em aberto, mas as linhas do rateio continuavam com a soma de antes.
- Ao abrir o Editar, a tela mostrava "Total R$ 1.000,00 de R$ 800,00" em vermelho e não deixava salvar.

**Como reproduzir:**
1. Receba uma compra de 10 peças a R$ 100, em uma parcela, e divida a conta em 70% e 30% entre duas categorias.
2. Devolva 2 peças ao fornecedor.
3. Abra Editar na conta.

**Correção:** o rateio acompanha o valor novo, na mesma proporção (R$ 560 e R$ 240).

**Teste:** o mesmo arquivo › "F5-2".

**Prints:** `antes|depois-devolucao-{1440,390}.png`.

## F5-3: a renegociação perdia a divisão por categoria e centro de custo

**O que acontecia:**
- A conta com rateio, renegociada, nascia inteira na categoria principal.
- Duas contas de categorias diferentes, juntas numa renegociação, nasciam sem categoria.
- O dinheiro recebido depois entrava no lugar errado no fluxo por categoria e na DRE por centro de custo.

**Como reproduzir:**
1. Uma receita de R$ 1.000 com 70% em "Serviços avulsos" e 30% em "Materiais e peças".
2. Renegocie o saldo.
3. O detalhe da conta nova mostra só "Serviços avulsos".

**Correção:**
- A conta nova leva a divisão das originais, na proporção do saldo de cada uma, e as parcelas dividem igual.
- Com uma original sem categoria, ou com todas na mesma, continua sem rateio, como antes.

**Teste:** o mesmo arquivo › "F5-3" (3 casos).

**Prints:** `antes|depois-renegociacao-{1440,390}.png`.

## F5-4: o Editar não avisava que o mês está fechado

**O que acontecia:** o detalhe mostra "Novembro de 2026 está fechado", mas o Editar abria sem o aviso. A pessoa preenchia tudo
e só descobria no Salvar.

**Como reproduzir:**
1. Feche novembro em Financeiro › Fechamento do mês.
2. Na lista, abra Ações › Editar numa receita ou despesa de novembro.

**Correção:** o mesmo aviso, com o atalho para o Fechamento do mês, no alto do Editar da receita e da despesa.

**Teste:** `editar-despesa-ui.test.ts`, `detalhe-lancamento-ui.test.ts` e `cacada-financeiro5-pg.test.ts` › "F5-4".

**Prints:** `antes|depois-mes-fechado-{receita,despesa}-{1440,390}.png`.

## F5-5: o valor da conta de despesa de campo parecia editável

**O que acontecia:** a conta que nasce de uma despesa de campo aprovada segue o valor da despesa. O servidor recusa a troca, mas o
campo aceitava digitar.

**Como reproduzir:** abra Editar na conta de uma despesa de campo aprovada, mude o valor e salve.

**Correção:** o campo fica parado, com o motivo embaixo: "O valor vem da despesa de campo. Para mudar, desaprove a despesa na OS.".

**Teste:** `editar-despesa-ui.test.ts` e `cacada-financeiro5-pg.test.ts` › "F5-5".

**Prints:** `antes|depois-mes-fechado-despesa-{1440,390}.png` (a mesma conta).

## F5-6: a conta que a compra alterada cancelou voltava com um clique, em dobro

**O que acontecia:**
- Alterar uma compra já recebida cancela a conta antiga e gera outra com o valor novo.
- A conta antiga continuava com "Reabrir lançamento", e o servidor aceitava. A mesma compra ficava a pagar duas vezes.
- O mesmo valia para a compra cancelada, a que voltou a pedido e a excluída.

**Como reproduzir:**
1. Receba uma compra de R$ 1.000 sem nota.
2. Edite a compra para R$ 1.200 e salve.
3. Na conta de R$ 1.000, cancelada, use Outras ações › Reabrir lançamento. Ficam R$ 2.200 a pagar.

**Correção:** o Reabrir recusa com o motivo, "A compra mudou depois desta conta. Lance pela compra.", ou "A compra foi excluída. Lance a
compra de novo.". A conta da compra cancelada à mão continua reabrindo.

**Teste:** o mesmo arquivo › "F5-6". Sem a correção: `expected [ 200, undefined ] to deeply equal [ 409, … ]`.

**Prints:** `antes|depois-reabrir-compra-{1440,390}.png`. O "antes" saiu desta mesma versão com só a trava nova desligada.

## F5-7: pular ou encerrar a repetição cancelava contas sem registro

**O que acontecia:** o Excluir comum grava quem cancelou e por quê. Pular uma ocorrência, pausar, retomar, encerrar ou encurtar a repetição
mudava a situação das contas sem gravar nada no histórico delas. Reabrir o fechamento do desempenho fazia o mesmo com as contas de comissão,
e ainda trocava a observação escrita na conta por um texto fixo.

**Como reproduzir:**
1. Crie uma despesa que repete por 3 meses.
2. Exclua só a 1ª, com o motivo "Mês sem uso", e encerre a repetição.
3. Em Financeiro › Histórico, a exclusão da 1ª não aparece.

**Correção:** cada conta cancelada ou reaberta por esses caminhos ganha a sua linha no histórico, com a pessoa e o motivo. O fechamento reaberto
grava o motivo no campo próprio, e a observação fica.

**Teste:** o mesmo arquivo › "F5-7", e `comissoes-pg.test.ts` (a reabertura do fechamento).

**Prints:** `antes|depois-historico-repeticao-{1440,390}.png`.

## Decisão para o Edione

**D-36. Em que mês entram a comissão, a medição de obra e o documento do veículo na DRE por competência?**
- Hoje a conta nasce sem data de competência, e vale o mês do vencimento. A comissão de novembro que vence em 05/12 entra em dezembro.
- A folha, a compra, a despesa e a receita comuns já entram no mês em que aconteceram.
- **Recomendação:** a comissão no mês do fechamento, a medição na data em que foi aprovada e o documento do veículo no mês
  em que começa a valer.
- Efeito: com o mês já fechado, a comissão dele só fecha depois de reabrir. Só vale para contas novas.
- **Decidido em 23/12 pelo Edione: como na recomendação.** O documento do veículo ganhou o campo "Início da validade"; vazio, vale o
  vencimento. As contas antigas não mudam: `prisma/sql/diagnostico/competencia-automatica-antiga.sql` lista quais contam em outro mês.

## Conferido sem defeito

- **Totais de dezembro/2026:** a DRE (29.884,65) é igual à DRE por centro, à competência e a receber menos pagar. O realizado do
  extrato é igual às baixas e ao caixa. O em aberto é igual à posição de contas. Os inadimplentes são iguais aos do painel.
- **Acesso:** 625 endereços de leitura abertos por três pessoas. A outra empresa não abre registro da Polar, e o técnico não abre nada do
  financeiro.
- **Mês fechado:** nova despesa, repetição e edição são recusadas com a frase certa. Marcar perda com a data de hoje é aceito, como manda a regra.
- **Telas:** financeiro, relatórios e configurações em 1440 e 390, sem erro de console nem rolagem lateral. O 409 da numeração do RPS
  é a recusa do emissor, que a tela mostra.
- **Importações de documentos:** duplo clique, duplicado, sigilo da folha e permissão de receita.
- **Previsão do pedido de compra:** entra só no fluxo de caixa e some quando vira conta a pagar.
