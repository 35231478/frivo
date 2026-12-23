# Caçada de defeitos: Extrato, Transferências, Contas financeiras e Contas a receber, 4ª volta

Varri o Extrato (lista, exportar, imprimir e ações em lote), as transferências, o cadastro e o detalhe das contas financeiras e as Contas a receber:
- lista e ações em lote;
- recebimento e estorno;
- cancelar, excluir e renegociar;
- recorrência, rateio e parcelamento.

Procurei:
- clique que não faz nada;
- total que não bate;
- conta em dobro;
- permissão furada (perfil sem acesso e outra empresa);
- duplo clique;
- fuso e data;
- 390px.

O que achei está nas ações sobre uma conta financeira e no "Alterar conta" em lote do Extrato.

Os prints usam a base de QA com dados fictícios, a Polar Climatização. O script cria:
- uma conta inativa com R$ 750 recebidos;
- uma conta usada só por um contrato;
- uma conta corrente padrão;
- uma receita de R$ 500 com boleto emitido.

Ele apaga tudo no fim.

## FI4-1: "Alterar conta" no Extrato trocava a conta de quem tem boleto emitido

**O que acontecia:**
- Na lista de Contas a receber, "Alterar conta" recusa a conta com boleto emitido: "Boleto emitido: a conta é a do boleto.".
- O mesmo lote, feito pelo Extrato, não conferia o boleto e trocava a conta.
- Quando o cliente pagava, a baixa automática caía numa conta diferente da que o banco movimentou.
- O mesmo valia para o recebimento que veio da liquidação do boleto (origem BOLETO).

**Como reproduzir:**
1. Crie uma conta a receber de R$ 500 com boleto emitido na "Conta principal".
2. No Extrato, marque a linha e vá em Ações em lote › Alterar conta › "Itaú".
3. Resultado: "1 alterada", e a conta da receita vira Itaú.

**Correção:**
- O lote do Extrato confere `boletoStatus` e deixa a conta de fora com a mesma frase da lista.
- O recebimento de origem BOLETO fica de fora com "Recebido pelo boleto: a conta é a do boleto.".

**Teste:** `tests/unit/fluxo-extrato-f5-acoes-pg.test.ts` › "caçada FI4-1 e FI4-2". Falhava no master: `expected [ { id: 'ar-boleto', … } ] to deeply equal []`.

**Prints:** `antes|depois-extrato-alterar-conta-boleto-{1440,390}.png`. Antes, "1 alterada"; depois, "0 alteradas, 1 de fora" com o motivo.

## FI4-2: "Alterar conta" no Extrato não deixava rastro na despesa

**O que acontecia:** para receitas e recebimentos, o lote do Extrato grava "Conta: X → Y (ação em lote do extrato)" na linha do tempo. Para despesas e pagamentos, trocava a conta sem gravar nada. O lote da lista de Contas a pagar grava.

**Como reproduzir:**
1. Pegue uma despesa de R$ 800 na conta "Caixa".
2. No Extrato, vá em Alterar conta › "Itaú".
3. A linha do tempo da despesa não mostra a troca.

**Correção:** a despesa e o pagamento gravam o evento EDITADA com o mesmo texto da receita.

**Teste:** o mesmo caso do FI4-1 confere os dois eventos.

## FI4-3: a conta padrão podia virar um cartão de crédito

**O que acontecia:**
- "Use esta conta como padrão" só existe na conta corrente.
- Ao trocar o tipo de uma corrente padrão para cartão de crédito, o cadastro apagava o campo do pedido em vez de gravar "não". O padrão continuava no banco.
- A partir daí, Nova receita, recebimentos e despesas vinham com o cartão escolhido como conta.
- Pela API, `PATCH {padrao: true}` num cartão também era aceito. A tela esconde o botão, mas o servidor não recusava.

**Como reproduzir:**
1. A conta "Itaú" é corrente e padrão.
2. Edite a conta e troque o tipo para Cartão de crédito.
3. Na lista de Contas financeiras, o cartão segue com a estrela de padrão.

**Correção:**
- `limparParaTipo` grava `padrao: false` nos tipos que não são conta corrente.
- O editar sem o tipo no pedido recusa `padrao: true` em conta que não é corrente, com "Só a conta corrente pode ser a padrão.".

**Teste:**
- `fluxo-extrato-f9-contas-financeiras.test.ts` (o teste que travava "o padrão fica como estava" passa a pedir `false`).
- `fluxo-extrato-f9-contas-financeiras-pg.test.ts` › "caçada FI4-3".
- Falhava no master: `expected undefined to be false` e `expected [ 200, undefined ] to deeply equal [ 400, … ]`.

**Prints:** `antes|depois-padrao-virou-cartao-{1440,390}.png`.

## FI4-4: Exportar e Imprimir da conta inativa saíam vazios

**O que acontecia:**
- A aba Movimentações do detalhe da conta mostra o histórico, mesmo com a conta inativa. Para isso, a tela usa a conta travada.
- Exportar e Imprimir dessa aba mandam `contas=<id>`, e o extrato descartava o id por ser de conta inativa.
- O arquivo e a impressão saíam sem linhas e com totais 0,00, enquanto a tela mostrava os lançamentos.

**Como reproduzir:**
1. Na conta "Banco Velho", receba R$ 750 em dezembro.
2. Inative a conta.
3. Em Contas financeiras › Banco Velho › Movimentações, clique em Imprimir: a página sai vazia.

**Correção:**
- Uma conta pedida sozinha na URL vale mesmo inativa, sempre só entre as contas da empresa.
- Na escolha de várias contas, a inativa continua fora, como antes.

**Teste:**
- `fluxo-extrato-f2-extrato.test.ts` › "sem o parâmetro, as contas ativas…".
- `fluxo-extrato-f9-contas-financeiras-pg.test.ts` › "caçada FI4-4".
- Falhava no master: `expected [] to deeply equal [ '<id>' ]`.

**Prints:** `antes|depois-imprimir-conta-inativa-{1440,390}.png`.

## FI4-5: excluir uma conta desvinculava contratos e recorrências sem aviso

**O que acontecia:**
- "Excluir" barra a conta com cobranças, recebimentos, despesas, pagamentos, transferências, cartões ou extratos importados.
- Não conferia contratos, recorrências (a receber e a pagar) nem despesas de campo.
- No banco, esses registros ficam com a conta em branco quando ela sai.
- O contrato e a recorrência passavam a gerar as próximas cobranças sem conta, e ninguém era avisado.

**Como reproduzir:**
1. Pegue a conta "Conta do contrato", usada só por um contrato mensal.
2. Clique em Excluir e confirme.
3. A conta sai, e o contrato fica sem conta.

**Correção:**
- A regra de excluir também conta contratos, recorrências e despesas de campo.
- A mensagem diz quantos são e oferece Inativar, que é a saída de hoje: "Excluir bloqueado: 1 contrato recebe nela. Inative para tirá-la dos lançamentos novos, ou troque a conta neles antes de excluir.".

**Teste:** `fluxo-extrato-f3-transferencia-pg.test.ts` › "caçada FI4-5". Falhava no master: `expected null to be 'Excluir bloqueado: 1 contrato…'`.

**Prints:** `antes|depois-excluir-conta-contrato-{1440,390}.png`. Antes, "Conta excluída."; depois, "Não dá para excluir" com o motivo e o botão Inativar.

## Registrado, sem correção neste PR

- **Transferência com data inexistente** (`2026-02-31` virava 03/03): já está no #1359 (FI2-3).
- **PUT de conta a receber com `status: "RECEBIDO"`:**
  - aceitava junto um valor novo (RECEBIDO com `valor` 2.000 e `valorRecebido` 1.000);
  - devolvia 500 com `dataRecebimento` inválida.
  - A tela não usa esse caminho (ela usa `POST /recebimentos`).
  - O arquivo está em sete PRs abertos (#1334, #1358, #1375, #1376, #1384, #1387 e #1401). Fica para quando eles entrarem.
- **Suspeitas, não confirmadas:**
  - o comentário do topo de `extrato.ts` fala de "previsão" separada do vencimento, mas o Extrato usa o vencimento;
  - o número da conta a receber nova é tirado fora da trava de numeração, e dois cadastros ao mesmo tempo poderiam colidir;
  - renegociar pede só Perdas, sem Contas a receber (a tela segue a mesma regra);
  - "Editar saldo" parte do saldo carregado com a página;
  - "Alterar conta" do Extrato não trava a linha contra uma baixa simultânea.

## Conferido sem defeito

- **Lote do Extrato:**
  - pede a permissão de cada lado (pagar e transferências pelo Fluxo de caixa, receber por Contas a receber);
  - id de outra empresa cai em "não encontrado";
  - o sigilo da folha e as travas de conciliação valem;
  - o botão fica desligado durante o envio.
- **Totais:** cadastro, painel e card do Extrato usam a mesma fonte de saldo, e os cards do filtro saem das mesmas linhas.
- **Transferências:**
  - origem e destino da empresa, ativas e diferentes;
  - transferência conciliada não muda;
  - o duplo clique é barrado.
- **Recebimento e estorno:**
  - trava da linha, data sem futuro, conta da empresa;
  - o estorno tem guarda de status e confere a conciliação.
- **Cancelar, excluir, renegociar, reverter perda, recorrência, rateio e parcelamento:** guarda de status, empresa conferida e soma no centavo.
- **Lista de Contas a receber:** o total bate com as linhas, e a exportação usa o mesmo filtro.
