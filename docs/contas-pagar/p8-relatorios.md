# P8. Relatórios, Importar, Exportar e Imprimir

Nono PR da fase 2 (`proposta.md`, P8, Parte 4). Os botões de cima do contas a pagar ficam na ordem do Conta Azul, com
as mesmas peças do PR 8 do contas a receber (#713): a Relação em PDF, o Exportar com o filtro e a ordem da tela e o
Imprimir. Sem SQL.

Depende do P7 (o Agendado entra na Relação, na planilha e no filtro em texto): a branch sai dele.

## O que muda na tela

| Peça | Antes | Agora |
|---|---|---|
| Botões de cima | Nova despesa, Exportar, Lançar a partir de NF | Nova despesa, **Relatórios ▾, Importar ▾**, Exportar, **Imprimir** |
| Relatórios ▾ | — | **Relação de contas a pagar** (PDF): a lista filtrada, agrupada por vencimento, com subtotal por dia, total geral e o filtro no cabeçalho |
| Importar ▾ | "Lançar a partir de NF" solto | **Nota de compra (XML)**, a mesma importação de antes, com a mesma permissão de Estoque |
| Exportar | 11 colunas, ordem por vencimento | O filtro e a **ordem da tela**; as 11 colunas de antes no mesmo lugar e 12 novas no fim |
| Imprimir | — | A lista como está na tela, em A4 deitado, com o filtro em texto no lugar da barra |
| Celular | Exportar e NF no "Mais opções" | Relação, Importar nota, Exportar e Imprimir no "Mais opções" |

| Relatórios ▾ | Importar ▾ | Relação (PDF) | Imprimir |
|---|---|---|---|
| ![](prints/p8-depois-relatorios-1366.png) | ![](prints/p8-depois-importar-1366.png) | ![](prints/p8-depois-relacao-pdf.png) | ![](prints/p8-depois-imprimir-1366.png) |

Celular: `prints/p8-depois-mais-opcoes-390.png`.

## Relação de contas a pagar (PDF)

- O **mesmo filtro e a mesma ordem da tela** (`lib/financeiro/lista-pagar-server`: a página, o Exportar e a Relação
  chamam as mesmas funções). A página da tela não entra: o relatório é o filtro inteiro.
- Colunas: Número (com "2/3" da parcela ou da repetição), Fornecedor, Descrição, Categoria ("2 categorias" no rateio),
  Situação (com o **Agendado**), Valor, Pago e Em aberto. As somas fecham com o "Total do filtro" da tela.
- O desenho e o agrupamento são os da Relação de contas a receber (`relacao-receber-pdf`): só os títulos de duas
  colunas mudam. Até 2.000 contas; acima disso o PDF avisa e sugere o Exportar.
- Permissão: a mesma de ver a lista. Só contas da empresa do login.

## Exportar

As colunas de antes ficam no mesmo lugar (quem já importa a planilha não quebra). Entram no fim: Previsão de pagamento,
Data do pagamento, Forma de pagamento, Conta de pagamento, Competência, Código de referência, Parcela, Rateio
("Peças: 600 (60%); Frete: 400 (40%)"), Origem (as do filtro: manual, repetição, nota, pedido, despesa de campo,
veículo, comissão), Documento de origem (nota ou pedido), Data do lançamento e Agendado em. No rateio, o Centro de
custo mostra os centros das linhas.

## Correção que vinha de antes

Com um período escolhido, a lista ignorava categoria, centro, Conta e os Mais filtros (o período trocava o filtro em
vez de somar). A correção foi para o P6 (#717) e vale aqui para a Relação e o Exportar também.

## Fica para depois

- O atalho para os relatórios gerais em Relatórios ▾ e o gráfico de despesas por categoria: entram com os relatórios
  gerais (outra sessão), que ainda não existem.
- Importar por planilha e "com ajuda da IA": com a pergunta 2.

## Testes

- `relatorios-pagar` (regras puras): o filtro em texto, a linha, o agrupamento, as colunas do PDF, a origem da conta.
- `relatorios-pagar-pg` (página, rotas e PostgreSQL reais): a Relação e o Exportar com o filtro e a ordem da tela em
  vinte combinações, o período somado à categoria, as colunas novas preenchidas, outra empresa, 401 e 403.
- `relatorios-pagar-ui` (DOM): a ordem dos botões, os menus, o link do PDF com a query, a impressão e o celular.
- Atualizados: `contas-pagar-ui` e `leva-estoque-e21` (o "Lançar a partir de NF" virou Importar ▾).
