# P0. Conta de pagamento

Primeiro PR da fase 2 (`proposta.md`, Parte 0). Segue a sugestão da pergunta 6: a conta padrão do pagamento é a
mesma do recebimento, a que está marcada como padrão em Contas bancárias. Se o Edione responder outra coisa, muda
só de onde vem o padrão (`lib/financeiro/conta-padrao.ts`).

## O que muda na tela

| Onde | Antes | Agora |
|---|---|---|
| Nova despesa / Editar | Sem conta. "Banco do fornecedor" em texto | **Conta de pagamento** (Contas bancárias), já com a conta padrão. "Banco do fornecedor" continua, é outra coisa |
| Registrar pagamento | "Banco utilizado" em texto | **Conta de pagamento**, já com a conta da despesa (nas antigas, a padrão) |
| Definir como pago (lote) | "Banco / conta" em texto | **Conta de pagamento**. Vazio = "A de cada conta" |
| Detalhe da conta | — | Linha **Conta de pagamento** em "Dados da conta" |
| Contas bancárias | Todo pagamento no "(Em branco)" (regra única do F1, `lib/financeiro/movimentos`) | O pagamento com conta sai do saldo dela; os de antes do P0 seguem no "(Em branco)". Despesas e pagamentos contam como movimento: a conta com eles não se exclui, se inativa |

As contas que o Frivo cria sozinho nascem com a conta padrão: nota de compra, reembolso de despesa de campo,
documento de veículo, fechamento de comissão e repetição. A repetição guarda a conta na regra e as ocorrências
herdam; a regra de antes desta mudança (sem conta) gera as próximas com a padrão.

No pagamento, o nome da conta vai também para o texto "banco" do pagamento (histórico), como no recebimento. O
"banco" da conta a pagar continua sendo o banco do fornecedor e não é tocado.

## Banco

`prisma/sql/2027-05-16_contas_pagar_conta_bancaria.sql`: só aditivo e idempotente. Rodar antes do merge.

- `contas_pagar.conta_bancaria_id` e índice;
- `pagamentos_conta_pagar.conta_bancaria_id` e índice;
- `contas_pagar_recorrencias.conta_bancaria_id` (adiantado do P4);
- as três com FK para `contas_bancarias` `ON DELETE SET NULL`, guardadas pela tabela (`conrelid`).

Nenhuma linha muda. As contas e os pagamentos de hoje ficam sem conta e o texto antigo continua onde aparece.

**Opcional, para o Edione decidir:** `prisma/sql/2027-05-16_contas_pagar_conta_bancaria_preencher.sql` liga os
pagamentos antigos à conta bancária pelo texto de "Banco utilizado", só quando uma conta da mesma empresa tem
aquele nome (ou o nome do banco). O arquivo traz duas conferências só de leitura para rodar antes: quantos ligam
e quais textos ficam sem conta. Efeito: esses pagamentos saem do "(Em branco)" e passam a sair do saldo da conta,
a partir da data do saldo inicial dela. Sem rodar, eles seguem no "(Em branco)". Só roda com OK do Edione.

## Multiempresa

1. Isolado por empresa: a conta escolhida é conferida como da empresa e ativa ao gravar (`contaBancariaParaGravar`,
   como no receber), na conta, no pagamento, no lote e na repetição. Manter a atual inativa é aceito.
2. Por empresa: a conta padrão de cada uma.
3. Banco: só aditivo (acima).
4. Dados existentes: nenhum UPDATE na publicação. O preenchimento é outro arquivo, opcional.
5. Na publicação: rodar o SQL aditivo antes do merge.

## Testes

- `tests/unit/sql-contas-pagar-conta-bancaria.test.ts`: o SQL em PostgreSQL real, três vezes, com a isca de mesmo
  nome em outro schema; e o preenchimento (liga só com uma conta da mesma empresa, roda de novo sem mudar nada).
- `tests/unit/contas-pagar-conta-bancaria-pg.test.ts`: rotas de verdade. Padrão na nova despesa e na repetição,
  editar, pagamento, lote, regra antiga, outra empresa recusada, saldo e exclusão da conta bancária.
- `tests/unit/acoes-lote-ui.test.ts`: o "Dar como pago" do pagar manda a conta escolhida.

## Prints

Na empresa de demonstração (dados fictícios), com a "Conta principal" marcada como padrão.

| Tela | Antes | Depois |
|---|---|---|
| Nova despesa | `antes-nova-*` (PR #661) | `p0-depois-nova-1366`, `-390` |
| Registrar pagamento | `p0-antes-pagamento-1366`, `-390` | `p0-depois-pagamento-1366`, `-390` |
| Dar como pago (lote, só no computador) | `p0-antes-lote-1366` | `p0-depois-lote-1366` |
| Detalhe da conta | `antes-detalhe-*` (PR #661) | `p0-depois-detalhe-1366`, `-390` (conta antiga: sem conta, "—") |
| Contas bancárias | `p0-antes-contas-bancarias-1366`, `-390` | `p0-depois-contas-bancarias-1366`, `-390` |

## P0b: conta obrigatória (pergunta 7)

Resposta do Edione em 10/12: a conta é obrigatória ao informar pagamento e recebimento, dos dois lados, na linha e
no lote. Este PR faz o lado do pagar; o receber liga na sessão de Contas a receber, com as mesmas peças
(`componente-comum.md`).

| Onde | Antes | Depois |
|---|---|---|
| Registrar pagamento | "Conta de pagamento" opcional ("Não informada") | Obrigatória (\*), já vem a da conta ou a padrão. Sem conta, o erro "Informe a conta de pagamento." na tela e 400 na rota |
| Dar como pago (lote) | "A de cada conta" pagava mesmo a conta sem conta de pagamento | A escolhida vale para todas; com "A de cada conta", a que não tem conta fica de fora, com o motivo "Sem conta de pagamento: escolha a conta no lote." no resumo e no resultado |
| Cancelar em lote (pergunta 8) | Com motivo, por último no menu | Igual: é o "Excluir" do Conta Azul no Frivo. O "Editar" em lote fica para depois |

Peças comuns: `lib/financeiro/conta-obrigatoria.ts` (a regra, uma chave por lado) e
`components/financeiro/campo-conta-bancaria.tsx` (o campo). Sem SQL: nada muda no banco, e os pagamentos antigos
sem conta ficam como estão (seguem no "(Em branco)" das contas bancárias).

| | 1366 | 390 |
|---|---|---|
| Pagamento, antes | ![](prints/p0b-antes-pagamento-1366.png) | <img width="240" src="prints/p0b-antes-pagamento-390.png"> |
| Pagamento sem conta, depois | ![](prints/p0b-depois-pagamento-1366.png) | <img width="240" src="prints/p0b-depois-pagamento-390.png"> |
| Lote, antes | ![](prints/p0b-antes-lote-1366.png) | <img width="240" src="prints/p0b-antes-lote-390.png"> |
| Lote, depois | ![](prints/p0b-depois-lote-1366.png) | <img width="240" src="prints/p0b-depois-lote-390.png"> |

