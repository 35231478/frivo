# P6. Lista

Sétimo PR da fase 2 (`proposta.md`, P6, Parte 2). Leva a lista do contas a pagar para o desenho que o PR 6 do contas a
receber entregou (#707): as mesmas peças (`FaixaResumo`, `SeletorContas`, `AcoesLote` em cima, `TabelaPro` com
`preferenciaAntiga`), com as colunas e os filtros da despesa.

Depende do #707 (o merge dele está dentro desta branch) e do P5 (#709).

## O que muda na tela

| Peça | Antes | Agora |
|---|---|---|
| Topo | Ícone, Exportar, Lançar a partir de NF, Nova despesa | Título sem ícone, Nova despesa, Exportar, Lançar a partir de NF. No celular, Exportar e NF no ⋯. Relatórios, Importar ▾ e Imprimir: P8 |
| Barra | Período, busca, Mais filtros | Período, busca, **Conta** (cadastro de contas bancárias, "Selecionar todas" ou algumas, com "(Em branco)"), Mais filtros |
| Busca | Fornecedor, descrição, número, código | Mais o texto antigo do banco |
| Cards | 5 cards com ícones e ⓘ | A faixa comum: "(R$)" no rótulo, valor na cor do significado, um ⓘ só, no Total |
| Seleção | Barra flutuante ("N contas · falta R$") | Em cima da tabela: "N registro(s) selecionado(s)" e "Ações em lote ▾" |
| Colunas | Vencimento, Nº/Doc, Fornecedor, Descrição, Categoria, Situação, Valor | **Vencimento, Pagamento, Resumo do lançamento, Total (R$), A pagar (R$), Situação**, ordenáveis. No "Colunas", desligadas: Nº, Categoria, Centro de custo, Competência, Forma de pagamento, Conta, Obra, Previsão |
| Resumo | — | Em cima "N/M - descrição" com o ícone de repetição na frente (a palavra "recorrente" saiu); embaixo a categoria (ou "2 categorias"), o centro de custo, o fornecedor e a NF ou o pedido no fim |
| Pagamento | — | Paga: a data do pagamento. Em aberto: a previsão ou, sem ela, o vencimento, em cinza |
| Mais filtros | Status, fornecedor, categoria, centro, origem, cancelados | Na ordem do Conta Azul: fornecedor, categoria, centro de custo, data do lançamento, forma de pagamento, origem do lançamento, previsão de pagamento, pagamento, recorrência, situação, vinculado a boleto, valor da parcela; depois, mostrar cancelados |
| Menu ⋮ | Ver detalhes, Registrar pagamento, Histórico, Estornar, Editar, Adicionar boleto, Repetir esta conta, Cancelar conta | Na ordem do Conta Azul: **Informar pagamento, Editar lançamento, Ver detalhes do lançamento**; depois os do Frivo (Histórico, Estornar, Adicionar boleto, Repetir lançamento) e **Cancelar lançamento** |
| Editar | — | **Previsão de pagamento** ao lado do código de referência |
| Detalhe | — | A previsão, quando há |

A preferência de colunas de cada usuário muda de nome ("contas-pagar" → "contas-pagar-lista"); a de antes é trazida uma
vez: larguras (Valor vira Total) e o que estava escondido.

## Regras

- **Conta**: pela conta da despesa e, nas pagas, também pela conta de onde saiu o pagamento. "(Em branco)" = sem conta.
  Só as contas da empresa.
- **Origem**: lançamento manual, repetição, nota de compra, pedido de compra, despesa de campo (reembolso), despesa de
  veículo (o documento do veículo guarda a conta, sem FK: a página busca os ids antes) e fechamento de comissão. O
  "Recorrente" de links antigos vale como Repetição.
- **Data do lançamento**: o dia em que a despesa foi criada, em Brasília (a mesma regra do receber).
- **Previsão de pagamento**: só guardada e mostrada. Não mexe no vencimento, no status nem nos cards.
- **Ordem**: Vencimento, Resumo, Total, Nº, Competência e Previsão pelo banco; Pagamento, A pagar, Situação e Forma pela
  regra (o filtro inteiro, poucos campos, e a página depois). Vazias no fim nos dois sentidos.
- Mesmas permissões de antes: ver a lista com Financeiro › visualizar; Nova despesa, lote e ações de dinheiro com
  Financeiro › fluxo de caixa.

## Fica para depois

| O quê | Onde |
|---|---|
| Situação do agendamento (filtro) e "Marcar como agendado" | P7, com o agendado (feito: `p7-lote.md`) |
| "Alterar vencimento e/ou previsão" em lote | P7 (feito) |
| Relatórios ▾, Importar ▾, Imprimir, colunas novas no CSV | P8 |
| Colaborador como grupo no seletor de fornecedor e o Editar no formulário comum | PR próprio depois do P8 (mexe no Editar inteiro, que hoje carrega a repetição e o boleto) |
| Linha vencida com barra vermelha fina | Junto com o receber, que ainda pinta a linha |

## Banco

`prisma/sql/2027-05-24_previsao_pagamento.sql`, só aditivo: `contas_pagar.previsao_pagamento DATE`. Nenhum INSERT,
nenhum UPDATE. Rodar antes do merge, depois do SQL do P5 e do `2027-05-23_previsao_recebimento.sql` do receber.

## Testes

- `lista-pagar` (regras puras): coluna Pagamento, A pagar, origem da URL, ordem, migração da preferência.
- `lista-pagar-pg` (PostgreSQL real, a página de verdade): Conta (incluindo a conta do pagamento), busca, cada origem,
  os Mais filtros, ordem pelo banco e pela regra com a página fatiada, previsão no PUT (outra empresa = 404).
- `sql-previsao-pagamento`: o SQL rodando três vezes, comparado com o Prisma.
- `contas-pagar-ui`, `acoes-lote-ui`, `decisoes-pagar-ui`, `padronizacao-leva8a-ui`, `conta-pagar-recorrentes-*`:
  atualizados para a faixa, as colunas, a seleção em cima e os nomes do menu.

## Prints

| Arquivo | O quê |
|---|---|
| `prints/p6-depois-lista-{1366,390}.png` | A lista |
| `prints/p6-depois-selecao-{1366,390}.png` | Duas marcadas e "Ações em lote ▾" |
| `prints/p6-depois-mais-filtros-{1366,390}.png` | Os Mais filtros |
| `prints/p6-depois-conta-1366.png` | O seletor de Conta aberto |
| `prints/p6-depois-menu-linha-1366.png` | O ⋮ da linha |
| `prints/p6-depois-editar-previsao-{1366,390}.png` | Editar com a previsão |
