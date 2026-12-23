# Caçada do financeiro, 6ª volta (23/12)

Contas a pagar com encargo no pagamento, mais uma conferência automática do financeiro inteiro. Base: a volta "portal 3".
Prints em `docs/varredura/prints/cacada-financeiro6/` (base de QA, dados fictícios, 1440 e 390).
Cada teste abaixo falha com o código de antes e passa com a correção. Sem SQL.

| # | O que acontecia | Correção |
|---|---|---|
| F6-1 | Despesa com juros ou desconto no pagamento: o rateio não somava o total no detalhe, e o Editar abria sem fechar | As linhas acompanham o total, na proporção delas |
| F6-2 | Clonar e Tornar recorrente copiavam o valor com os juros (ou o desconto) do pagamento | Partem do valor lançado |
| F6-3 | Editar a despesa paga em parte aceitava valor menor que o já pago | Recusa no campo Valor e diz quanto já foi pago |

## F6-1: rateio depois dos juros

**Como reproduzir:** despesa de R$ 1.000,00 em duas categorias (600 e 400). Pague R$ 500,00 e depois R$ 520,00, com R$ 20,00 de juros. Estorne o primeiro pagamento e abra o Editar: "Total R$ 1.000,00 de R$ 1.020,00", e a tela não salva sem refazer o rateio.

**Teste:** `cacada-financeiro6-pg` › F6-1.

## F6-2: cópia com os juros do mês passado

**Como reproduzir:** pague uma despesa de R$ 1.000,00 com R$ 20,00 de juros. Em Ações, Clonar lançamento abria com R$ 1.020,00, e Tornar recorrente criava todas as próximas com R$ 1.020,00.

**Teste:** `cacada-financeiro6-pg` › F6-2 (com juros e com desconto).

## F6-3: valor abaixo do já pago

**Como reproduzir:** pague R$ 700,00 de uma despesa de R$ 1.000,00. No Editar, troque o valor para R$ 500,00. A conta ficava "Paga", com R$ 700,00 pagos em R$ 500,00.

**Teste:** `cacada-financeiro6-pg` › F6-3. O servidor confere de novo com a conta travada, para o caso de um pagamento entrar no meio da edição.

## Conferência automática

Operações sorteadas pelas rotas de verdade, num banco de teste, com os totais refeitos à parte. A F6-3 saiu daqui.

- **Lançamentos:** criar, baixar, estornar, parcelar, renegociar, desfazer, perda, reverter, lote, editar, excluir, reabrir, repetir, pular, pausar e transferir. Conferido: soma das baixas, situação, rateio, saldo por conta, extrato, fluxo mensal, DRE pelas duas bases, Visão de competência, listas, posição e inadimplentes.
- **Conciliação:** linha exata ou com diferença, duas contas por linha, revisão, novo lançamento, transferência, lote e os três modos de desfazer. Conferido: a linha do banco fecha com o dinheiro ligado a ela, na conta certa, e nenhuma baixa fica em duas linhas.
- **Pedidos repetidos:** o mesmo pedido três vezes ao mesmo tempo, sem erro do servidor e sem total errado.
- **Relatórios novos:** 822 células da DRE e do Fluxo mensal comparadas com a lista de lançamentos de cada uma, sem diferença.

A Visão de competência não traz a perda, que aparece na DRE em linha própria (D-13). É a única diferença entre as duas e foi mantida.
