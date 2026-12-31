# P7. Ações em lote

Oitavo PR da fase 2 (`proposta.md`, P7, Parte 3). Leva o lote do contas a pagar para as ações do Conta Azul, na mesma
peça (`AcoesLote`) que o PR 7 do contas a receber entregou (#710), com o tipo como parâmetro. "Agendado" só existe
no pagar (pergunta 5).

Depende do P6 (a lista nova, a previsão de pagamento): a branch sai dele.

## O que muda na tela

| Peça | Antes | Agora |
|---|---|---|
| Ações em lote ▾ | Dar como pago, Editar vencimento, Cancelar contas | Na ordem do Conta Azul: **Definir como pago, Definir como em aberto, Marcar como agendado, Desmarcar como agendado, Alterar vencimento e/ou previsão, Alterar valor, Alterar conta, Cancelar** e, desde 30/12, **Excluir** por último (`docs/financeiro/paridade-demais-telas.md`, Parte 7) |
| Alterar vencimento e/ou previsão | Só o vencimento | Vencimento, Previsão de pagamento ou Os dois; por data única ou ±dias |
| Situação | — | **Agendado** na conta em aberto marcada como agendada, até ser paga |
| Mais filtros | — | **Situação do agendamento** (Agendadas / Não agendadas), depois da Situação |
| Menu ⋮ da linha | Informar pagamento, Editar lançamento, Ver detalhes… | Informar pagamento, Editar lançamento, **Marcar como agendado** (ou Desmarcar), Ver detalhes… (a ordem do Conta Azul) |
| Detalhe da conta | — | "Agendado": quando e quem marcou |
| Erro de validação na janela | Em cima | No campo, como no receber (some quando a pessoa corrige) |

| Lote | Agendado | Vencimento e/ou previsão |
|---|---|---|
| ![](prints/p7-depois-menu-1366.png) | ![](prints/p7-depois-agendado-1366.png) | ![](prints/p7-depois-vencimento-1366.png) |

Celular: os mesmos prints com `-390` no nome.

## Regras

Cada ação pega só o que a ação da linha aceitaria e mostra as outras com o motivo antes de confirmar (as mesmas regras
na tela e no servidor, `lib/financeiro/acoes-lote`). Uma transação por pedido, com as contas trancadas. Permissão:
Financeiro › fluxo de caixa, a mesma da linha.

| Ação | Entra | Fica de fora | O que grava |
|---|---|---|---|
| Definir como pago | Em aberto | Paga, cancelada, sem conta de pagamento (pergunta 7) | Um pagamento pelo saldo, como antes |
| Definir como em aberto | Com pagamento que vale | Sem pagamento, cancelada | O **mesmo estorno da linha** para cada pagamento: riscado no histórico, com quem e o motivo; os juros que ele somou saem do total |
| Marcar como agendado | Em aberto, ainda não agendada | Paga, cancelada, já agendada | Quando e quem. Não mexe em saldo, status nem nos cards |
| Desmarcar como agendado | Agendada | Não agendada | Tira a marca |
| Alterar vencimento | Em aberto | Paga, cancelada; por dias, a sem vencimento | O vencimento; o status (Vencido ↔ Em aberto) acompanha |
| Alterar previsão | Em aberto | Paga, cancelada; por dias, a sem previsão | Só a previsão |
| Os dois | Em aberto | Paga, cancelada; por dias, a sem vencimento | As duas datas. Por dias, a previsão vazia fica vazia (a lista mostra o vencimento, que já mudou) |
| Alterar valor | Em aberto e sem pagamento | Paga, cancelada, com pagamento, mesmo valor, rateio que não fecha | O valor e o saldo; o rateio na proporção (a regra do Editar). Na conta que se repete muda só ela: a regra não muda |
| Alterar conta | Em aberto | Paga, cancelada, a que já está na conta | A conta de pagamento. O "banco" da despesa é o do fornecedor e não muda |
| Cancelar | Em aberto sem pagamento | Paga, cancelada, com pagamento | Como antes, com o motivo |

O "Marcar como agendado" da linha usa a mesma rota do lote, com uma conta só.

O contas a pagar não tem linha do tempo por conta (o receber tem): o estorno fica no histórico de pagamentos, como na
linha; as outras ações aparecem no resultado do lote.

## Banco

`prisma/sql/2027-05-25_contas_pagar_agendado.sql`, só aditivo: `contas_pagar.agendado_em TIMESTAMP(3)`,
`contas_pagar.agendado_por_id TEXT` e a chave para `usuarios` (ON DELETE SET NULL), só se ainda não existe. Nenhum
INSERT, nenhum UPDATE. Rodar antes do merge, depois do SQL do P6 (`2027-05-24_previsao_pagamento.sql`).

## Testes

- `acoes-lote-pagar` (regras puras): o menu, quem entra e quem fica em cada ação, a validação, o selo Agendado.
- `acoes-lote-pagar-pg` (rota real, PostgreSQL real): o estorno igual ao da linha, o agendado e o filtro, as datas, o
  valor com rateio e repetição, a conta, outra empresa e a permissão.
- `acoes-lote-pagar-ui` (DOM): o menu, os resumos, o erro no campo, o selo e o agendado da linha.
- `sql-contas-pagar-agendado`: o SQL rodado num banco em uso, idempotente, igual ao Prisma.
