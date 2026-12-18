# Cobertura: Financeiro e Portal do cliente

Caçada a pontas soltas no Financeiro e no Portal do cliente (pedido do Edione, 18/12). Os prints do Conta Azul (CA) servem só de
referência: nenhum entra no repositório nem em PR.

O que conta como ponta solta:
- botão que não faz nada;
- cadastro sem editar ou excluir;
- filtro que não filtra;
- total que não bate com a soma das linhas;
- saldo que não fecha entre telas (painel, extrato, fluxo, DRE, relatórios);
- tela que quebra no celular;
- texto com cara de IA.

## Como foi feita

- **Base de QA local** `frivo_qa`: schema por `prisma db push`, empresa A pelo `scripts/vendas/seed-demo.ts` (Polar
  Climatização, dados fictícios) e empresa B "Gelo Sul" criada pelo mesmo código da tela de admin (`criarEmpresa`). Nada contra
  a produção.
- **Usuário de outra empresa:** cada tela foi aberta pelo administrador da Gelo Sul (empresa sem dados de partida, que lança os
  próprios registros) e pelo administrador da Polar (empresa com um mês de operação). A Gelo Sul nunca deve ver nada da Polar.
- **Portal:** dois acessos na Polar, no mesmo cliente: Administrador e Usuário de local.
- **Build de produção** (`next build` + `next start`), telas em 1440x900 e 390x844 (Chromium com emulação de celular).
- **Robô** (script fora do repositório): carrega cada rota nas duas larguras, registra erro de página, console, HTTP ≥ 400,
  rolagem horizontal, emoji e frases de IA, tira o print e clica em até 30 controles por tela no desktop. Toda gravação
  (POST, PUT, PATCH, DELETE) é interceptada e não chega ao servidor. "Sem efeito" é o clique que não muda a tela, não abre nada,
  não navega, não baixa e não chama o servidor.
- **Totais:** cada total da tela foi refeito à mão sobre os registros do banco (SQL só de leitura).

**Legenda das células:**
- **ok**: testado e certo.
- **VF-nn / VP-nn**: achado (financeiro / portal), detalhado na seção de achados.
- **—**: a tela não tem essa ação (e o CA também não tem, ou não faz sentido).
- **D-nn**: falta a ação, mas incluir muda regra ou fluxo: está em Decisões.
- **pend.**: ainda não testado (a varredura segue até não sobrar nenhum).

**Gravidade:**
- **Alta:** dinheiro ou data errados, perda de dado, fluxo travado.
- **Média:** confunde ou pede contorno.
- **Baixa:** acabamento.

## Mapa

Colunas: Criar · Ver · Editar · Excluir ou cancelar · Buscar · Filtros e período · Ordenar · Lote · Exportar · Imprimir ou
PDF · "..." (menu da linha) · Permissão · 1440 · 390.

### Contas a receber e a pagar, extrato e competência

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Contas a receber | ok | ok | ok | ok | ok | ok (15 de 15), VF-01 | ok (7 colunas) | ok (10 ações) | ok (CSV) | ok | ok (10 itens) | pend. | VF-03 | ok |
| Informar recebimento | ok (total e parcial com juros) | — | — | — | — | — | — | ok | — | ok (recibo) | — | pend. | ok | ok |
| Cards do receber | — | VF-02 | — | — | — | ok (5 cards) | — | — | — | — | — | — | ok | ok |
| Contas a pagar | ok | ok | ok | ok (Cancelar; o Excluir do CA é o Cancelar) | ok | ok (15 de 15), VF-01 | ok (6 colunas) | ok (9 ações) | ok (CSV) | ok | ok (7 itens) | pend. | ok | ok |
| Informar pagamento | ok (total e parcial) | — | — | — | — | — | — | ok | — | — | — | pend. | ok | ok |
| Encargos no pagamento parcial | — | — | VF-05 | — | — | — | — | — | — | — | — | — | — | — |
| Ações em lote, receber | — | — | ok | ok | — | — | — | ok (Recebido, Em aberto, Vencimento, Valor, Conta, Cancelar, Renegociar), VF-06 | — | — | — | pend. | ok | ok |
| Ações em lote, pagar | — | — | ok | ok | — | — | — | ok (Agendar gravado) | — | — | — | pend. | ok | ok |
| Extrato | ok (Receita, Despesa, Transferência) | ok | pend. | pend. | ok | ok (16 de 16) | ok | pend. | ok (CSV) | ok (página própria) | ok (4 itens) | pend. | ok | ok |
| Transferências | ok | ok | ok | ok, VF-08 | pend. | pend. | pend. | — | pend. | pend. | ok (2 itens) | pend. | ok | pend. |
| Visão de competência | pend. | ok | pend. | pend. | ok | ok (4 de 4) | ok (3 colunas) | pend. | ok (CSV) | ok (página própria) | ok (2 itens) | pend. | ok | ok |
| Juros e multa da baixa na DRE e na competência | — | VF-04 | — | — | — | — | — | — | — | — | — | — | — | — |

### Contas financeiras

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Contas financeiras | ok (caixinha com saldo inicial) | ok | ok | ok (com movimento: barrado, com "Inativar"), VF-07 | ok | ok (Ativas, Inativas) | pend. | — | — | — | ok (Ver extrato, Importar, Padrão, Inativar) | pend. | ok | ok |

### Saldos entre telas (Gelo Sul, 18/12, depois das gravações)

Conta feita à mão sobre os registros:
- **Bancos:** saldo inicial 10.000 + caixa 500, mais 2.515 recebidos (1.500 + 1.000 + 15 de juros), menos 1.860 pagos
  (860 + 1.000).
- **Em aberto:** 2.200,50 + 1.000 a receber e 1.400 + 330 a pagar.

| Número | Conta à mão | Painel | Extrato | Fluxo de caixa | Contas financeiras | DRE / competência |
|---|---|---|---|---|---|---|
| Saldo de hoje | 11.155,00 | — | 11.155,00 (saldo da linha) | 11.155,00 (18/12) | 11.155,00 | — |
| Recebido no mês | 2.515,00 | 2.515,00 | 2.515,00 | 2.515,00 | — | 5.700,50 por competência, VF-04 |
| Pago no mês | 1.860,00 | — | 1.860,00 | 1.860,00 | — | 3.575,40 por competência |
| A receber em aberto | 3.200,50 | 3.200,50 | 3.200,50 | — | — | — |
| A pagar em aberto | 1.730,00 | — | 1.730,00 | — | — | — |
| Resultado por competência | 5.700,50 − 3.575,40 = 2.125,10 | — | — | — | — | 2.125,10 nas duas |
| Saldo final previsto do mês | 11.155 + 1.000 − 330 = 11.825,00 | — | — | 11.825,00 | — | — |

A transferência de 200 entre as duas contas aparece no extrato (entrada e saída) e no fluxo e não muda nenhum total. A conta
vencida em aberto fica fora do saldo do extrato e do fluxo, como no CA (regra já decidida em `docs/fluxo-extrato`).

Polar (empresa com dados de partida), dezembro:
- **Painel:** a receber 14.850 = 9.220 em aberto + 5.630 a faturar; recebido 24.980; a pagar 11.700; saldo previsto 3.150.
- **Pagar:** 21.000 é a soma das 7 linhas.
- **Extrato:** total 13.200.
- **Fluxo:** saldo inicial 79.360, saldo de hoje 95.040, igual a contas financeiras e ao painel.
- **DRE:** dezembro 13.200, igual à competência; julho a novembro somam 79.360, igual ao saldo inicial do fluxo; 2026 fecha
  em 92.560.

Todos conferem.

### Robô nas rotas do financeiro

42 rotas, 1440 e 390, como Gelo Sul e como Polar, sem cliques:
- nenhum erro de página;
- nenhum HTTP ≥ 400;
- nenhuma rolagem horizontal no celular;
- nenhum emoji nem frase de IA.

Exceção: VF-09.

## Achados

### VF-01: cards e "Totais do período" ignoram os filtros no receber e no pagar
- **Gravidade:** Média. **Situação:** Decisão D-01.
- **Problema:** a lista filtra, mas os cards e a linha "Totais do período" continuam somando o mês inteiro. Só o rodapé
  "Total do filtro" segue a lista. O extrato faz o contrário: os cards seguem busca e filtro.
- **Como reproduzir:**
  1. Gelo Sul › Contas a receber › Dezembro de 2026.
  2. Mais filtros › Cliente: Mercado Bom Preço.
  3. A lista mostra 2 contas (2.480,00), mas o card Total e os "Totais do período" seguem em 5.680,50.

### VF-02: os cards do receber não fecham com o Total quando há recebimento parcial
- **Gravidade:** Média. **Situação:** Decisão D-02.
- **Problema:** o card "Recebidos" soma só a conta recebida por inteiro. O que já entrou na parcial não aparece em card nenhum.
- **Como reproduzir:**
  1. Informar recebimento de 1.000 numa conta de 3.200,50.
  2. Os cards ficam assim: Vencidos 2.200,50 + A vencer 1.000 + Recebidos 1.500 = 4.700,50.
  3. O Total do período mostra 5.700,50. Os 1.000 recebidos na parcial ficam de fora dos cards.

### VF-03: selo "Parcial" invade a coluna Forma de recebimento
- **Gravidade:** Baixa. **Situação:** correção pronta, entra depois do PR #1051 (número da parcela), que mexe no mesmo arquivo.
- **Problema:** em 1440, na conta com recebimento parcial e vencida, os selos "Vencido 3 dias" e "Parcial" não cabem nos 136 px
  da coluna e o "Parcial" fica por cima do "PIX".
- **Correção:** o selo desce de linha.

### VF-04: juros, multa e desconto da baixa ficam fora da DRE e da competência
- **Gravidade:** Média. **Situação:** Decisão D-03.
- **Problema:** o extrato, o fluxo e o painel contam o que entrou (1.015,00, com 15 de juros). A DRE e a competência mostram só
  a conta (3.200,50). O resultado do caixa e o da DRE diferem nos encargos, e a linha "Receitas financeiras" da DRE fica
  vazia.
- **Como reproduzir:**
  1. Informar recebimento de 1.000 com 15 de juros.
  2. Comparar o extrato (recebido 1.015) com a DRE de dezembro (receitas financeiras vazias).

### VF-05: o pagar não aceita juros ou multa em pagamento parcial; o receber aceita
- **Gravidade:** Baixa. **Situação:** Decisão D-04.
- **Como reproduzir:**
  1. Informar pagamento de 1.000 com multa de 20 numa conta de 2.400.
  2. Aparece "Juros e multa entram só no pagamento do saldo inteiro".
  3. No receber, 1.000 com 15 de juros passa.

### VF-06: lote do receber fala em "Pagas"
- **Gravidade:** Baixa. **Situação:** corrigido no PR 1.
- **Problema:** no lote do receber, "Alterar vencimento" dizia "Pagas e canceladas ficam como estão". O certo no receber é
  "Recebidas".

### VF-07: conta financeira inativa não tem Excluir
- **Gravidade:** Baixa. **Situação:** corrigido no PR 1.
- **Problema:** na aba Inativas, a linha só oferece editar, reativar e ver extrato. Para excluir uma conta sem uso, era preciso
  reativá-la antes.
- **Correção:** "Excluir" no "..." da inativa. A conta com lançamentos continua barrada pelo servidor, com a explicação e o
  "Inativar".

### VF-08: excluir transferência pergunta com o título "Confirmar"
- **Gravidade:** Baixa. **Situação:** corrigido no PR 1.
- **Correção:** o título passa a ser "Excluir transferência?", como o Excluir das outras telas.

### VF-09: erro de hidratação do React (#418) intermitente
- **Gravidade:** Baixa. **Situação:** observação.
- **Problema:** o robô viu o erro duas vezes:
  - em `/financeiro/medicoes`, que redireciona para as faturas, logo depois de "Ver todo o período";
  - ao carregar `/financeiro/custo-pessoal/colaborador`, que redireciona para Custo de pessoal.
- **Como reproduzir:** repetido de propósito, os dois caminhos não voltaram a dar erro. A tela não quebra, o React refaz a página no navegador. Os
  dois casos passam por um redirecionamento.

## Decisões

### D-01: cards e totais seguem os filtros? (VF-01)
- **Hoje:** no receber e no pagar, os cards são do mês, e a busca e o Mais filtros só mexem na lista e no rodapé. No extrato,
  os cards seguem tudo.
- **Recomendação:** os cards e os "Totais do período" seguem busca e filtros, como no extrato e no CA, e o rodapé "Total do
  filtro" sai.

### D-02: o que o card "Recebidos" soma? (VF-02)
- **Hoje:** soma o valor das contas recebidas por inteiro.
- **Recomendação:** somar o que foi recebido nas contas do período, a parcial também. Assim Vencidos + Vencem hoje + A vencer
  + Recebidos dá o Total, como no CA. O mesmo vale para o "Pagos" do pagar.

### D-03: juros, multa e desconto da baixa na DRE (VF-04)
- **Recomendação:** lançar os encargos da baixa na DRE, na data da baixa:
  - juros e multa recebidos em "Receitas financeiras";
  - juros e multa pagos e desconto concedido em "Despesas financeiras";
  - desconto obtido em "Receitas financeiras".
- O CA faz assim, e o resultado da DRE passa a fechar com o caixa.

### D-04: encargos no pagamento parcial (VF-05)
- **Recomendação:** o pagar aceita juros e multa no parcial, como o receber já aceita, e o saldo em aberto segue pelo principal.

## Fora desta frente

- Boleto (Inter em produção): só registrado, sem correção.
- `components/layout/header.tsx`: não mexido.
- Número da parcela, Reforma Tributária (NFS-e e dados fiscais), segurança e Frivo IA no topo: outras sessões; ficam por
  último e só depois de conferir os PRs abertos.
