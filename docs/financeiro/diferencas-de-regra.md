# Diferenças de regra entre o Frivo e o Conta Azul (23/12/2026)

Conferência feita com os pacotes G, H e I juntos, sobre a base de demonstração. A regra do Conta Azul vem da Central de
Ajuda pública; cada linha traz o artigo. Quando a Central não explica o caso, a linha diz "não documentado".

O mesmo mês dá o mesmo valor em todas as telas conferidas. A prova está na seção 4 e roda sozinha em
`tests/unit/prova-do-mes-pg.test.ts`: soma direto no banco e compara com cada tela.

## 1. Corrigido nesta entrega

| Número | Conta Azul | Frivo antes | Exemplo | Agora |
|---|---|---|---|---|
| Realizado com conta inativada (Extrato, Fluxo diário e mensal, Análise, Visão de caixa) | A conta encerrada continua ligada ao que foi baixado nela ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/43775420050957)) | O Extrato e o Fluxo de caixa deixavam de fora o que passou pela conta inativada | Conta inativada recebeu 700,00 e pagou 200,00 em novembro: o mês ficava 500,00 menor que no painel | Sem filtro de conta, entram todas |
| Recebido e pago antes da data do saldo inicial | O saldo inicial é o do dia anterior ao início dos lançamentos ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/44910769823373)). Lançamento anterior a ele: não documentado | O valor aparecia em Contas a receber e no painel, e sumia do Fluxo de caixa e da Visão de caixa | Agosto: pago 11.500,00 no painel e 0,00 no Fluxo de caixa; a Visão de caixa dava 25.000,00, e o certo é 13.500,00 | O valor conta no mês em que aconteceu. O saldo da data informada em diante não muda |
| Previsto do Fluxo mensal e da Análise por categoria | Data de previsão; sem ela, vencimento ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/7712942875789), [artigo](https://ajuda.contaazul.com/hc/pt-br/articles/45430656970381)) | Sempre o vencimento | Conta de 1.111,11 que vence em 28/12, prevista para 08/01: contava em dezembro | Conta em janeiro |
| Custo médio na nota de compra | Valor + frete + seguro + outras despesas + impostos − desconto ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/8469337991565)) | Só o valor do produto | Produto de 100,00 com 10,00 de frete, 5,00 de IPI e 3,00 de desconto: custo 100,00 | Custo 112,00 |

**Extrato:** a proposta de 12/2026 e o #1411 deixavam a conta inativada fora do Extrato. Esta entrega muda isso, porque o
Extrato ficava diferente do painel no mesmo mês.

**Saldo inicial calculado:** a conta com movimento anterior à data do saldo inicial mostra no Extrato a linha "Saldo inicial
calculado", no primeiro movimento. Exemplo: saldo de 1.000,00 em 01/10, com 500,00 de entrada e 120,50 de saída em agosto.
A conta abre em agosto com 620,50 e chega a 01/10 com os mesmos 1.000,00.

Prints de antes e depois em [docs/prints/numeros-ghi](../prints/numeros-ghi).

## 2. Regra diferente

| Número | Conta Azul | Frivo | Exemplo | Situação |
|---|---|---|---|---|
| Extrato e contas com filtro de categoria ou centro de custo | Mostra o valor total do lançamento, mesmo rateado ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/45430738587021)) | Mostra e soma só a parte filtrada; o valor cheio fica no detalhe | Conta de 1.000,00, com 60% em Peças: no filtro Peças, o Conta Azul mostra 1.000,00 e o Frivo, 600,00 | Fica por decisão (22/12) |
| Lugar da perda na DRE | Despesas não operacionais ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/8707320428429)) | Antes: linha "Perdas com contas a receber", em Despesas operacionais | Perda de 250,00 em dezembro: o resultado do mês não muda; o resultado operacional ficava 250,00 menor no Frivo | **Decidido em 23/12: segue o Conta Azul.** A linha fica em Outras despesas, e o resultado operacional deixa de incluir a perda |
| Competência da conta renegociada | Passa a ser a data da renegociação ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/38497508029837)) | Antes: continuava a da cobrança original; juros e desconto na data da renegociação | Venda de 1.000,00 em outubro, renegociada em dezembro: Conta Azul em dezembro, Frivo em outubro | **Decidido em 23/12: segue o Conta Azul**, com as exceções da seção 2.1 |
| Conta financeira sem uso | Não inativa: exclui, e o saldo e os lançamentos em aberto vão para outra conta ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/44330628793997)) | Inativa, desde que o saldo seja zero | Conta com 500,00: o Frivo pede a transferência antes de inativar | Fica por decisão (D-15) |
| Projeção do Extrato e do Fluxo diário | A vencer entra no saldo; vencido em aberto, não ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/45711159199245)). Uso da data de previsão nessas telas: não documentado | Antes: sempre pelo vencimento | A conta de 1.111,11 aparecia no Extrato em 28/12 e no Previsto do Fluxo mensal em janeiro | **Decidido em 23/12: data de previsão**; sem ela, vencimento. As três telas mostram janeiro |
| Previsto depois da baixa | Um artigo diz que a previsão passa para a data da baixa; outro, que fica a original ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/45430656970381), [artigo](https://ajuda.contaazul.com/hc/pt-br/articles/7712942875789)) | Fica a original | Prevista para 28/12 e paga em 05/01: Previsto em dezembro, Realizado em janeiro | Fica: preserva a comparação entre previsto e realizado |
| Baixado na Posição de contas | A pessoa escolhe líquido (menos tarifa) ou bruto ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/7322828420877)) | Só o líquido, com juros e multa, menos desconto e tarifa | 2.500,00 + 63,33 de juros − 1,79 de tarifa: 2.561,54 | Fica: é o valor que entrou na conta |
| Juros, multa e tarifa no Fluxo mensal | Padrão: na categoria do lançamento. Personalizado: em categorias próprias ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/49976005134605)) | Só o modo padrão | Os mesmos 2.561,54 ficam na categoria da venda | Fica: o total é igual nos dois modos |
| Custo das vendas na DRE | Custo médio do produto na data da venda ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/45753152374029)) | A compra entra como despesa, pela conta a pagar | Compra de 10 peças a 50,00 em novembro e venda de 4 em dezembro: Conta Azul, 200,00 em dezembro; Frivo, 500,00 em novembro | **Para decidir com o contador.** Os dois jeitos, com números, em [custo-das-vendas.md](custo-das-vendas.md) |
| Custo médio na entrada manual | Entrada e saída manuais não mudam o custo ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/8469337991565)) | A entrada manual com custo informado muda | 10 un a 50,00 e entrada manual de 10 a 60,00: Conta Azul 50,00, Frivo 55,00 | Fica: atende compra sem nota |
| Custo no recebimento de pedido sem nota | O custo vem da compra, com frete e impostos ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/8469337991565)) | O custo digitado no recebimento | Peça de 100,00 com 10,00 de frete: vale o que for digitado | Fica: não há nota para ler o frete |
| Item da nota ligado direto à obra | Não documentado | Antes: o valor do produto, sem frete nem imposto | Item de 100,00 com 12,00 de acréscimo: 100,00 na obra | **Decidido em 23/12: custo completo**, 112,00, como no estoque |
| Mensalidade de contrato | Data de competência da venda ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/38497508029837)) | Mês da mensalidade, mesmo com vencimento no mês seguinte | Mensalidade de dezembro, de 1.302,46, com vencimento em janeiro: conta em dezembro | Mesma regra; registrada porque mudou em 12/2026 |
| Comissão | Não calcula ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/44620528060301)) | Calcula na proporção do que foi recebido | Comissão de 50,00, com 1/3 da venda recebido em novembro: 16,67 | Sem comparação |
| Margem por OS, obra e contrato | Margem por item de venda ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/28520725431565)) | Receita menos material, horas e despesas de campo | OS de 999,99: 320,00 de material, 50,00 de horas e 85,40 de campo; lucro 544,59 | Sem comparação |
| Folha, custo de pessoal e portal do cliente | Não comparado: fora do material consultado | Folha pelo custo do mês; portal pelo que falta pagar | Folha de dezembro: 4.400,00 | Conferido só entre as telas do Frivo |
| Comissão, medição de obra e documento de veículo na DRE por competência | Data de competência do lançamento | Antes: o mês do vencimento | Comissão de novembro, de 150,00, que vence em 07/12: contava em dezembro | **Decidido em 23/12:** mês do fechamento, da aprovação e do início da validade. Só contas novas |

### 2.1 Conta renegociada

| Caso | Competência |
|---|---|
| Mês da cobrança original em aberto | O saldo renegociado passa para a data da renegociação. O que já tinha sido recebido fica no mês original |
| Mês da cobrança original fechado | Não muda. A resposta da renegociação traz a linha "Mês 11/2026 já fechado: a competência original fica." |
| Renegociação feita antes desta regra | Não muda |
| Renegociada de novo | O saldo segue para a nova data, na proporção das parcelas renegociadas |
| Renegociação desfeita | Volta para o mês original |
| Imposto retido na nota | Fica no mês da nota, com a receita bruta correspondente |

**Mês fechado** é o mês com o pacote do contador enviado depois de ele terminar. É o único registro de fechamento do
financeiro. Pacote enviado com o mês em andamento não fecha o mês.

A venda não muda de mês: Vendas por cliente, Vendas por vendedor e o Gráfico de vendas continuam na data da venda. Por isso,
em mês com renegociação, o Gráfico de vendas difere da Competência.

A parcela cancelada leva a parte dela da venda, no Gráfico e nos relatórios de vendas. Exemplo: 900,00 em 3 parcelas,
com uma cancelada, é venda de 600,00. Até 24/12/2026, os relatórios de vendas somavam os 900,00.

Os relatórios de vendas mostram o bruto da nota; o Gráfico de vendas mostra o valor da cobrança. Em mês com imposto retido
na fonte, a diferença entre os dois é o imposto retido.

## 3. Mesma regra

| Caso | Regra | Artigo |
|---|---|---|
| Contas a receber e a pagar | Pela data de vencimento | [DRE e telas do Financeiro](https://ajuda.contaazul.com/hc/pt-br/articles/46013087136781) |
| Extrato e Realizado | Pela data da baixa, pelo valor líquido | [Fluxo mensal](https://ajuda.contaazul.com/hc/pt-br/articles/45430656970381) |
| Vendas e despesas na Competência e na DRE | Pela data de competência, pelo valor total, e não por parcela | [Visão de competência](https://ajuda.contaazul.com/hc/pt-br/articles/45446383782797) |
| Juros, multa, desconto e tarifa na DRE | Na data da baixa, cada um na categoria padrão | [Lançamentos na DRE](https://ajuda.contaazul.com/hc/pt-br/articles/44330649678093) |
| Baixa parcial | Cada baixa no mês dela; o resto continua em aberto | [Baixa parcial](https://ajuda.contaazul.com/hc/pt-br/articles/7184294182797) |
| Estorno | A conta volta para em aberto e sai do Realizado | [Corrigir a baixa](https://ajuda.contaazul.com/hc/pt-br/articles/33271272629005) |
| Perda | Sai de Contas a receber, do atraso e do fluxo; entra na DRE na data em que foi marcada; a venda continua no mês dela | [Perda nos relatórios](https://ajuda.contaazul.com/hc/pt-br/articles/8707320428429) |
| Transferência entre contas | Muda o saldo das duas contas; não é receita nem despesa | [Filtros do Extrato](https://ajuda.contaazul.com/hc/pt-br/articles/45769525694605) |
| Vencido em aberto | Não entra no saldo projetado do Extrato | [Coluna Saldo](https://ajuda.contaazul.com/hc/pt-br/articles/45711159199245) |

## 4. Prova do mês

Base: a empresa de demonstração, com os casos calculados à mão nas rodadas anteriores: parcial, estorno, perda, renegociação,
rateio, retenção, cartão, transferência e conta inativada. "Hoje" é 22/12/2026.

A **Competência** fica 250,00 acima da **DRE** em dezembro. É a perda, que só a DRE mostra, como no Conta Azul.

O **Gráfico de vendas** difere da **Competência** em 800,00: a venda de outubro foi renegociada em dezembro. A cobrança de
310,10, de novembro, também foi renegociada, mas o mês já estava fechado e não mudou.

| Mês | Número | Valor | Onde foi conferido |
|---|---|---:|---|
| 2026-08 | Recebido no mês | 25.000,00 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-08 | Pago no mês | 11.500,00 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-08 | Resultado de caixa | 13.500,00 | Visão de caixa |
| 2026-10 | Recebido no mês | 32.309,84 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-10 | Pago no mês | 12.600,00 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-10 | Resultado de caixa | 19.709,84 | Visão de caixa |
| 2026-11 | Recebido no mês | 32.696,66 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-11 | Pago no mês | 13.845,50 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-11 | Resultado de caixa | 18.851,16 | Visão de caixa |
| 2026-12 | Recebido no mês | 28.770,11 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-12 | Pago no mês | 10.085,40 | Extrato, Fluxo diário, Fluxo mensal, Análise por categoria, Categorias por mês, Análise de baixas, Relação de contas (baixa), Painel financeiro |
| 2026-12 | Resultado de caixa | 18.684,71 | Visão de caixa |
| 2026-08 | A receber em aberto | 0,00 | Contas a receber, Posição de contas, Relação de contas |
| 2026-08 | A receber pela previsão | 0,00 | Extrato, Fluxo diário |
| 2026-08 | A pagar em aberto | 0,00 | Contas a pagar, Posição de contas, Relação de contas |
| 2026-08 | A pagar pela previsão | 0,00 | Extrato, Fluxo diário |
| 2026-10 | A receber em aberto | 0,00 | Contas a receber, Posição de contas, Relação de contas |
| 2026-10 | A receber pela previsão | 0,00 | Extrato, Fluxo diário |
| 2026-10 | A pagar em aberto | 0,00 | Contas a pagar, Posição de contas, Relação de contas |
| 2026-10 | A pagar pela previsão | 0,00 | Extrato, Fluxo diário |
| 2026-11 | A receber em aberto | 2.134,56 | Contas a receber, Posição de contas, Relação de contas |
| 2026-11 | A receber pela previsão | 2.134,56 | Extrato, Fluxo diário |
| 2026-11 | A pagar em aberto | 0,00 | Contas a pagar, Posição de contas, Relação de contas |
| 2026-11 | A pagar pela previsão | 0,00 | Extrato, Fluxo diário |
| 2026-12 | A receber em aberto | 25.622,90 | Contas a receber, Posição de contas, Relação de contas, Painel financeiro |
| 2026-12 | A receber pela previsão | 24.511,79 | Extrato, Fluxo diário |
| 2026-12 | A pagar em aberto | 13.012,22 | Contas a pagar, Posição de contas, Relação de contas, Painel financeiro |
| 2026-12 | A pagar pela previsão | 12.790,00 | Extrato, Fluxo diário |
| 2027-01 | A receber em aberto | 8.794,70 | Contas a receber, Posição de contas, Relação de contas |
| 2027-01 | A receber pela previsão | 9.905,81 | Extrato, Fluxo diário |
| 2027-01 | A pagar em aberto | 1.400,00 | Contas a pagar, Posição de contas, Relação de contas |
| 2027-01 | A pagar pela previsão | 1.622,22 | Extrato, Fluxo diário |
| hoje | Vencido a receber | 1.933,33 | Contas a receber, Posição de contas, Painel inicial, Painel financeiro, Inadimplentes |
| hoje | Vencido a pagar | 1.900,00 | Contas a pagar, Posição de contas, Painel inicial, Painel financeiro |
| 2026-08 | Recebimentos previstos | 25.000,00 | Fluxo mensal, Análise por categoria, Contas a receber (previsão) |
| 2026-08 | Pagamentos previstos | 11.500,00 | Fluxo mensal, Análise por categoria, Contas a pagar (previsão) |
| 2026-10 | Recebimentos previstos | 32.330,00 | Fluxo mensal, Análise por categoria, Contas a receber (previsão) |
| 2026-10 | Pagamentos previstos | 12.600,00 | Fluxo mensal, Análise por categoria, Contas a pagar (previsão) |
| 2026-11 | Recebimentos previstos | 35.497,88 | Fluxo mensal, Análise por categoria, Contas a receber (previsão) |
| 2026-11 | Pagamentos previstos | 13.845,50 | Fluxo mensal, Análise por categoria, Contas a pagar (previsão) |
| 2026-12 | Recebimentos previstos | 52.615,24 | Fluxo mensal, Análise por categoria, Contas a receber (previsão) |
| 2026-12 | Pagamentos previstos | 22.875,40 | Fluxo mensal, Análise por categoria, Contas a pagar (previsão) |
| 2027-01 | Recebimentos previstos | 9.905,81 | Fluxo mensal, Análise por categoria, Contas a receber (previsão) |
| 2027-01 | Pagamentos previstos | 1.622,22 | Fluxo mensal, Análise por categoria, Contas a pagar (previsão) |
| 2026-08 | Vendas do mês | 25.000,00 | Gráfico de vendas do painel |
| 2026-08 | Vendas do mês, com o imposto retido | 25.000,00 | Relação de vendas, Relação de vendas, linha a linha, Vendas por cliente, Vendas por vendedor, Serviços prestados |
| 2026-08 | Receitas na competência | 25.000,00 | Competência |
| 2026-08 | Perdas do mês | 0,00 | DRE (Outras despesas) |
| 2026-08 | Despesas do mês | 11.500,00 | Competência |
| 2026-08 | Resultado antes das perdas | 13.500,00 | Competência |
| 2026-08 | Resultado do mês | 13.500,00 | DRE, Análise de centros de custo, DRE por centro de custo |
| 2026-10 | Vendas do mês | 33.380,00 | Gráfico de vendas do painel |
| 2026-10 | Vendas do mês, com o imposto retido | 33.380,00 | Relação de vendas, Relação de vendas, linha a linha, Vendas por cliente, Vendas por vendedor, Serviços prestados |
| 2026-10 | Receitas na competência | 32.580,00 | Competência |
| 2026-10 | Perdas do mês | 0,00 | DRE (Outras despesas) |
| 2026-10 | Despesas do mês | 12.600,00 | Competência |
| 2026-10 | Resultado antes das perdas | 19.959,84 | Competência |
| 2026-10 | Resultado do mês | 19.959,84 | DRE, Análise de centros de custo, DRE por centro de custo |
| 2026-11 | Vendas do mês | 45.824,65 | Gráfico de vendas do painel |
| 2026-11 | Vendas do mês, com o imposto retido | 46.474,65 | Relação de vendas, Relação de vendas, linha a linha, Vendas por cliente, Vendas por vendedor, Serviços prestados |
| 2026-11 | Receitas na competência | 45.824,65 | Competência |
| 2026-11 | Perdas do mês | 0,00 | DRE (Outras despesas) |
| 2026-11 | Despesas do mês | 13.870,50 | Competência |
| 2026-11 | Resultado antes das perdas | 31.979,15 | Competência |
| 2026-11 | Resultado do mês | 31.979,15 | DRE, Análise de centros de custo, DRE por centro de custo |
| 2026-12 | Vendas do mês | 43.487,02 | Gráfico de vendas do painel |
| 2026-12 | Vendas do mês, com o imposto retido | 43.487,02 | Relação de vendas, Relação de vendas, linha a linha, Vendas por cliente, Vendas por vendedor, Serviços prestados |
| 2026-12 | Receitas na competência | 44.287,02 | Competência |
| 2026-12 | Perdas do mês | 250,00 | DRE (Outras despesas) |
| 2026-12 | Despesas do mês | 23.497,62 | Competência |
| 2026-12 | Resultado antes das perdas | 20.845,40 | Competência |
| 2026-12 | Resultado do mês | 20.595,40 | DRE, Análise de centros de custo, DRE por centro de custo |
| 2026-10 | Saldo no fim do mês | 111.309,84 | Fluxo mensal, Extrato, Fluxo diário |
| 2026-11 | Saldo no fim do mês | 130.161,00 | Fluxo mensal, Extrato, Fluxo diário |
| hoje | Saldo das contas | 148.845,71 | Painel inicial, Fluxo mensal |
| 2026-11 | Lucro da OS e da obra | 544,59 | Margem da OS, Margem da obra, Ficha da obra |
| 2026-11 | Receita do contrato reajustado | 1.234,56 | Margem do contrato, Competência |
| 2026-12 | Receita do contrato reajustado | 1.302,46 | Margem do contrato, Competência |
| 2026-11 | Comissão liberada | 16,67 | Relatório de comissões, Fechamento do mês |
| 2026-12 | Comissão liberada | 33,33 | Relatório de comissões, Fechamento do mês |
| 2026-12 | Custo da folha | 4.400,00 | Mês fechado, Evolução da folha, Colaboradores |
| 2026-11 | Material das OS | 380,00 | Margem da OS |
| todos | Orçamentos | 41.161,19 | Planilha de orçamentos, Quadros da lista, Situação dos orçamentos |
| hoje | Quantidade em estoque | 361,00 | Total da lista, Linhas da lista, Planilha |
| hoje | Custo do estoque | 21.093,86 | Total da lista |
| hoje | Em aberto de Hotel Fictício | 11.671,21 | Portal do cliente, Posição de contas |
| hoje | Em aberto de Mercado Fictício | 2.622,67 | Portal do cliente, Posição de contas |
| 2026-12 | Faturar o mês | 1.302,46 | Total da tela, Total marcado, Resumo da geração, Fatura, Conta a receber |

**Achado na própria demonstração:** a saída de estoque era gravada com sinal positivo, e o histórico não fechava com o saldo
de 15 produtos. Corrigido em `scripts/vendas/seed-demo.ts`. O sistema em uso grava certo.

## 5. Conferência nos dados em uso

Nada gravado foi alterado. As três consultas só leem e servem para saber se há caso antigo.

**Conta inativada com saldo.** Hoje o sistema não deixa inativar com saldo. Em conta inativada antes dessa trava, o Extrato
inclui o saldo dela e o painel, não.

```sql
-- Contas inativadas que ainda têm saldo (uma linha por conta)
WITH m AS (
  SELECT r.conta_bancaria_id AS conta, r.data::date AS dia, r.valor + coalesce(r.juros_multa, 0) - coalesce(r.desconto, 0) - coalesce(r.tarifa, 0) AS v
    FROM conta_receber_recebimentos r JOIN contas_receber c ON c.id = r.conta_receber_id
   WHERE r.estornado_em IS NULL AND c.excluida_em IS NULL AND c.status <> 'CANCELADO'
  UNION ALL
  SELECT p.conta_bancaria_id, p.data_pagamento::date, -p.valor
    FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id
   WHERE p.estornado_em IS NULL AND c.status <> 'CANCELADO'
  UNION ALL SELECT conta_origem_id, data::date, -valor FROM transferencias_contas WHERE excluida_em IS NULL
  UNION ALL SELECT conta_destino_id, data::date, valor FROM transferencias_contas WHERE excluida_em IS NULL
)
SELECT b.empresa_id, b.nome, coalesce(b.saldo_inicial, 0) + coalesce(sum(m.v), 0) AS saldo
  FROM contas_bancarias b
  LEFT JOIN m ON m.conta = b.id AND (b.saldo_inicial_em IS NULL OR m.dia >= b.saldo_inicial_em)
 WHERE NOT b.ativo
 GROUP BY b.id
HAVING coalesce(b.saldo_inicial, 0) + coalesce(sum(m.v), 0) <> 0;
```

**Nota de compra lançada com o custo antigo.** O custo novo vale para as notas lançadas a partir da publicação.

```sql
-- Notas já lançadas em que o total difere da soma dos produtos (frete, impostos ou desconto fora do custo gravado)
SELECT n.empresa_id, n.numero, n.valor_total AS total_da_nota, sum(i.valor_total) AS soma_dos_produtos,
       n.valor_total - sum(i.valor_total) AS fora_do_custo
  FROM notas_compra n JOIN notas_compra_itens i ON i.nota_id = n.id
 WHERE n.status = 'LANCADA'
 GROUP BY n.id
HAVING n.valor_total <> sum(i.valor_total)
 ORDER BY abs(n.valor_total - sum(i.valor_total)) DESC;
```

**Movimento anterior ao saldo inicial.** Lista as contas em que o Extrato passa a mostrar "Saldo inicial calculado".

```sql
-- Movimentos com data anterior à do saldo inicial da conta (o saldo inicial calculado aparece nessas contas)
SELECT b.empresa_id, b.nome, b.saldo_inicial_em, count(*) AS movimentos, min(m.dia) AS primeiro
  FROM contas_bancarias b
  JOIN (
    SELECT r.conta_bancaria_id AS conta, r.data::date AS dia FROM conta_receber_recebimentos r WHERE r.estornado_em IS NULL
    UNION ALL
    SELECT p.conta_bancaria_id, p.data_pagamento::date FROM pagamentos_conta_pagar p WHERE p.estornado_em IS NULL
  ) m ON m.conta = b.id AND m.dia < b.saldo_inicial_em
 GROUP BY b.id;
```
