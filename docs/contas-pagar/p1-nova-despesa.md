# P1. Nova despesa

Segundo PR da fase 2 (`proposta.md`, Parte 1). A Nova despesa passa a ser o formulário comum da Nova receita
(`components/financeiro/lancamento/form-lancamento.tsx`, PR #668 do receber) no tipo despesa. Perguntas novas se
resolvem igual ao Conta Azul (regra do Edione, 10/12).

## O que muda na tela

| Onde | Antes | Agora |
|---|---|---|
| Botão e título | "Nova conta", "Nova conta a pagar" | **Nova despesa** (sem ▾ até a IA, pergunta 2) |
| Formulário | O formulário próprio do contas a pagar | O da Nova receita: Informações do lançamento, Condição de pagamento, Observações, rodapé fixo com Voltar e Salvar ▾ |
| Fornecedor | Obrigatório | **Opcional**, como no Conta Azul (pergunta 4). Sem ele, a lista mostra "—" |
| Competência e código | Não existiam | **Data de competência** (obrigatória, já com hoje) e **Código de referência** (até 60), na tela e no Editar; a busca acha pelo código |
| Categoria | Opcional | Obrigatória, como na receita (o filtro só de despesa vem no P2) |
| Parcelamento | Não existia | **À vista ou 2x a 48x**, 1º vencimento, intervalo e a tabela das parcelas, como na receita |
| Boleto | Sempre à mostra | **Linha digitável** só com a forma Boleto e à vista; no parcelado entra conta a conta, depois |
| Pedido de compra e obra | Ficam | Pedido ao lado do fornecedor (só quando ele tem pedido); obra no fim das informações |
| Repetir | "Repetir esta conta", no fim | **Repetir lançamento?** acima de Condição de pagamento, como na despesa do Conta Azul. Ligado, saem parcelamento e vencimento e entram os campos da repetição de hoje |
| Colaborador | Rádio Fornecedor / Colaborador na repetição | Saiu o rádio. O campo **Colaborador** fica dentro da repetição, no lugar do fornecedor |
| Banco do fornecedor | Campo de texto | Saiu do formulário (proposta 1.4). O que já foi digitado continua no detalhe |
| Lista | Descrição | **"2/3 - descrição"**, a função única dos dois lados (`resumoDoLancamento`) |
| Detalhe | — | Linhas **Parcela**, **Competência** e **Código de referência**, quando houver |
| Nota de compra | "NF 123/1 — parcela 2/3" | **"Compra NF 123/1"**, com o número e o total gravados: a lista mostra "2/3 - Compra NF 123/1". As contas antigas ficam como estão |

## Parcelado

Cada parcela é uma conta a pagar inteira, com número próprio ("CP-637/2"), boleto, pagamento e histórico próprios.
Todas nascem na mesma transação e apontam para a 1ª parcela (`lancamento_id`), inclusive ela.

Diferença do receber, escrita: lá o lançamento é uma linha a mais (status PARCELADO) que some das listas. Aqui não há
linha a mais. O contas a pagar entra nos cards, no fluxo de caixa, na DRE, na obra e nos relatórios, e uma conta que
não é para pagar teria de sair de cada um deles.

## Fica para os próximos PRs

| Item | Quando |
|---|---|
| Colaborador como grupo no seletor de fornecedor | P6, com a lista (adiado no P4) |
| Repetição no módulo comum (sempre com fim, "5/12") | P4, feito (`p4-repeticao.md`) |
| Categorias só de despesa no seletor | P2, depois do plano de categorias do receber |
| Nova despesa ▾ com a IA | Pergunta 2 |
| Formulário de edição no desenho comum | P6 (o Editar de hoje tem o alcance da repetição); por ora ganhou competência e código |

## Banco

`prisma/sql/2027-05-20_nova_despesa.sql`: só aditivo e idempotente. Rodar antes do merge.

- `contas_pagar.data_competencia` (DATE) e `codigo_referencia` (VARCHAR 60);
- `contas_pagar.lancamento_id` (FK para a própria tabela, RESTRICT), `parcela_numero` e `parcela_total` (INTEGER);
- índices (`empresa_id`, `data_competencia`) e (`lancamento_id`).

Nenhum UPDATE. As contas de hoje ficam sem competência, sem código e sem parcela.

## Prints

Empresa de demonstração, banco local, dados fictícios. O antes da Nova despesa é o `p0-depois-nova-*`.

| | 1366 | 390 |
|---|---|---|
| À vista, forma Boleto | ![](prints/p1-depois-a-vista-1366.png) | <img width="240" src="prints/p1-depois-a-vista-390.png"> |
| Parcelado 3x | ![](prints/p1-depois-parcelado-1366.png) | <img width="240" src="prints/p1-depois-parcelado-390.png"> |
| Repetir lançamento | ![](prints/p1-depois-repetir-1366.png) | <img width="240" src="prints/p1-depois-repetir-390.png"> |
| Lista com "1/3" | ![](prints/p1-depois-lista-1366.png) | <img width="240" src="prints/p1-depois-lista-390.png"> |
| Detalhe da parcela | ![](prints/p1-depois-detalhe-1366.png) | <img width="240" src="prints/p1-depois-detalhe-390.png"> |
