# Fluxo de caixa, extrato, competência e contas financeiras: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md` e as perguntas em `perguntas.md`.

**Regra desta fase (Edione, 09/12).** O financeiro do Frivo segue o Conta Azul de perto: a mesma ordem, os
mesmos campos, o mesmo caminho e as mesmas opções. Muda a casca: componentes, cores e identidade do Frivo, sem a
marca e sem os textos de ajuda deles. As melhorias próprias ficam para depois do financeiro 100%. Na prática:

- **não se inventa** nada que o Conta Azul não tenha;
- **não se tira** o que o Frivo já tem e o Conta Azul não; onde cada peça fica está escrito (pergunta 3);
- onde o Frivo não tem como fazer igual, a diferença fica escrita, com o motivo (fim de cada parte);
- **nada digitado que seja derivado**: saldo do dia, saldo final, totais, previsto e realizado saem dos
  registros (recebimentos, pagamentos, transferências, contas em aberto e o saldo inicial do cadastro). Nenhum
  desses números é guardado nem digitado;
- **um jeito só**: uma função de saldo para todas as telas, uma lista de movimentos para extrato e fluxo, e as
  peças comuns do Contas a receber e a pagar (formulário, célula do resumo, lote, filtro "Conta"). Quando uma
  tela nova entra, a antiga que fazia a mesma coisa sai;
- prints do Conta Azul nunca entram no repositório.

| Parte | O quê | Banco |
|---|---|---|
| 1 | Saldo de verdade: uma regra só, com entradas, saídas e transferências | Não (usa o P0 do pagar) |
| 2 | Extrato de movimentações | Não |
| 3 | Transferência entre contas | Sim |
| 4 | Fluxo de caixa diário e mensal, no lugar das abas Previsto e Realizado | Não |
| 5 | Visão de competência | Não (usa o PR 1 do receber e o P1 do pagar) |
| 6 | Contas financeiras: cadastro e detalhe como no Conta Azul | A ver, pelos prints |
| 7 | Conciliação bancária | Sim |
| 8 | Menu, identidade e vocabulário (corre junto das outras) | Não |

## Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. Os estados se trocam pelo endereço ou pelos botões
da própria página. Prints gerados por `node docs/fluxo-extrato/rascunho/prints.mjs`.

| Estado | 1366 | 390 |
|---|---|---|
| Fluxo diário (`#fluxo-diario`) | ![](prints/rascunho-fluxo-diario-1366.png) | <img width="240" src="prints/rascunho-fluxo-diario-390.png"> |
| Filtrar por conta (`#fluxo-conta`) | ![](prints/rascunho-fluxo-conta-1366.png) | <img width="240" src="prints/rascunho-fluxo-conta-390.png"> |
| Fluxo mensal (`#fluxo-mensal`) | ![](prints/rascunho-fluxo-mensal-1366.png) | <img width="240" src="prints/rascunho-fluxo-mensal-390.png"> |
| Extrato (`#extrato`) | ![](prints/rascunho-extrato-1366.png) | <img width="240" src="prints/rascunho-extrato-390.png"> |
| Nova ▾ (`#extrato-nova`) | ![](prints/rascunho-extrato-nova-1366.png) | <img width="240" src="prints/rascunho-extrato-nova-390.png"> |
| Mais filtros (`#extrato-mais-filtros`) | ![](prints/rascunho-extrato-mais-filtros-1366.png) | <img width="240" src="prints/rascunho-extrato-mais-filtros-390.png"> |
| Ações em lote (`#extrato-lote`) | ![](prints/rascunho-extrato-lote-1366.png) | <img width="240" src="prints/rascunho-extrato-lote-390.png"> |
| Ações da linha (`#extrato-linha`) | ![](prints/rascunho-extrato-linha-1366.png) | no celular, o mesmo menu abre no cartão do lançamento |
| Nova transferência (`#transferencia`) | ![](prints/rascunho-transferencia-1366.png) | <img width="240" src="prints/rascunho-transferencia-390.png"> |
| Visão de competência (`#competencia`) | ![](prints/rascunho-competencia-1366.png) | <img width="240" src="prints/rascunho-competencia-390.png"> |
| Contas financeiras (`#contas`) | ![](prints/rascunho-contas-1366.png) | <img width="240" src="prints/rascunho-contas-390.png"> |

A conciliação não tem rascunho ainda: espera os prints da próxima mensagem.

## Parte 1. Saldo de verdade

Hoje o saldo da conta só soma entradas, e o Realizado do fluxo soma o dinheiro com outra regra (diagnóstico,
3.5 e 6). Antes de qualquer tela nova, uma regra só.

**O movimento.** Uma função pura, `lib/financeiro/movimentos.ts`, transforma os registros em movimentos com
data, conta, tipo e valor. É a mesma lista para o saldo, o extrato e o fluxo. O servidor
(`movimentos-server.ts`) busca só da empresa e passa por ela; os testes usam a mesma função.

| Movimento | De onde vem | Data | Valor |
|---|---|---|---|
| Recebimento (realizado) | cada `conta_receber_recebimentos` não estornado, de conta não excluída | `data` | o que o banco recebeu: valor + juros e multa − desconto (a regra de hoje, `dinheiroDoRecebimento`) |
| Recebida antiga | conta RECEBIDA sem linha de recebimento (`valor_recebido` = 0) | `data_recebimento` | o valor da conta |
| Pagamento (realizado) | cada `pagamentos_conta_pagar` que vale (`PAGAMENTO_VALENDO`) | `data_pagamento` | o valor pago |
| Transferência | cada transferência não excluída (Parte 3): uma saída na origem e uma entrada no destino | `data` | o valor |
| Receita em aberto (previsto) | o que falta receber de cada conta a receber em aberto (cancelada, perda e renegociada fora; a parcelada entra pelas parcelas) | previsão de recebimento, senão vencimento | o saldo da conta |
| Despesa em aberto (previsto) | o que falta pagar de cada conta a pagar em aberto | previsão de pagamento, senão vencimento | `saldo_restante` |

A conta de cada movimento: a do recebimento ou pagamento; no previsto, a da conta a receber ou a pagar; vazia
= "(Em branco)", como no Conta Azul (pergunta 2).

**O saldo.** Saldo de uma conta num dia = saldo inicial do cadastro (se a data dele já passou) + os movimentos
realizados da conta desde a data do saldo inicial até o dia. Sem data de saldo inicial, vale desde o primeiro
movimento. O saldo "de todas" é a soma das contas mais os movimentos em branco. O saldo projetado de um dia
futuro soma também o previsto até ele (a vencida em aberto: pergunta 1).

**Onde muda já, no PR F1:**

- Contas bancárias: a coluna Saldo, o "Saldo das contas ativas" e o "Saldo hoje" da gaveta passam a descontar
  os pagamentos (com o P0 do pagar, cada pagamento tem conta) e usam a regra acima. Sai o aviso "Os pagamentos
  ainda não saem do saldo" e sai a fórmula escrita da gaveta.
- Fluxo › Realizado passa a usar os mesmos movimentos (até a Parte 4 substituir a tela).
- Nenhum número de hoje é gravado: o saldo continua calculado na hora.

## Parte 2. Extrato de movimentações

Tela nova, `/financeiro/extrato`, no menu como "Extrato de movimentações" e com o título "Extrato", como no
Conta Azul.

```
Extrato                                       [Nova ▾] [Relatórios ▾] [Exportar] [Imprimir] [Importar ▾]
┌ Período ‹ Dezembro de 2026 › │ Pesquisar no período selecionado │ Conta [Selecionar todas ▾] │ [Mais filtros ▾] ┐
│ Limpar filtros                                                                                         │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
┌ Receitas em aberto │ Receitas realizadas │ Despesas em aberto │ Despesas realizadas │ Total do período ┐
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
┌ N registro(s) selecionado(s)  [Ações em lote ▾]                                                    ⊕ ┐
│ [ ] Data ↕ │ Resumo do lançamento               │ Situação  │ Valor (R$) │ Saldo (R$) │    │ [Ações ▾] │
│ [ ] 01/12  │ Manutenção da câmara fria           │ Pago      │   -480,00  │ 48.120,00  │ ⇄ ▤│ [Ações ▾] │
│            │ [Peças e materiais] Distribuidora…  │           │            │            │    │           │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Peça | Como fica (igual ao Conta Azul) |
|---|---|
| Nova ▾ | Receita (Alt+R), Despesa (Alt+D), Transferência (Alt+T). Receita e Despesa abrem o formulário comum do receber e do pagar (PR 1 do receber, P1 do pagar); até ele existir, as telas de hoje. Transferência abre a gaveta da Parte 3 |
| Relatórios ▾ | Fluxo de caixa mensal; Relatórios financeiros quando existirem (outra sessão) |
| Exportar, Imprimir | Planilha e PDF da lista com os filtros da tela |
| Importar ▾ | As opções do Conta Azul (print pendente). A importação de extrato do banco (OFX) é da Parte 7 |
| Período | `BarraPeriodo` da casa, pela data do movimento |
| Pesquisar | Descrição, cliente ou fornecedor, número da conta, código de referência |
| Conta | Seletor do cadastro: "Selecionar todas", "(Em branco)" e cada conta, com busca e "Aplicar" (o mesmo do fluxo e das listas de receber e pagar) |
| Mais filtros | Os do Conta Azul, na ordem dele: Baixa, Categoria, Centro de custo, Cliente/Fornecedor, Forma de pagamento, Origem do lançamento, Previsão de pagamento/recebimento, (o meio da lista, print pendente), Recorrência, Situação, Situação do agendamento, Situação da conciliação, Tipo, Valor em aberto, Valor pago/recebido. Cada um entra quando o dado existir: agendamento com o P7 do pagar, conciliação com a Parte 7, recorrência com o PR 4 do receber |
| Totais | Receitas em aberto, Receitas realizadas, Despesas em aberto, Despesas realizadas, Total do período (a soma das quatro, despesas com sinal). Transferência não entra nos totais: não é receita nem despesa. Cada total filtra a lista ao clicar, como os cards das listas |
| Uma linha por movimento | Cada recebimento e pagamento é uma linha realizada; o que falta de uma conta em aberto é uma linha em aberto. A conta paga em parte aparece duas vezes: o pagamento, na data dele, e o saldo, na data prevista. Transferência: uma linha por conta (saída e entrada); com todas as contas, as duas aparecem e se anulam no saldo (conferir no print) |
| Data | Realizada: a data do dinheiro. Em aberto: a previsão, senão o vencimento |
| Resumo do lançamento | A célula comum das listas de receber e pagar ("N/M - descrição", etiquetas de categoria e centro, cliente ou fornecedor, a origem do Frivo no fim). Transferência: "Transferência para Itaú movimento" / "de Inter PJ" |
| Situação | Recebido, Pago, os selos de aberto de cada lista (A vencer, Vence hoje, Vencido), Transferido (conferir o nome no print) |
| Valor | Despesa e transferência de saída com sinal de menos, em vermelho, como no Conta Azul |
| Saldo | Corre na ordem da data, a partir do saldo do dia anterior ao período (Parte 1). Linha em aberto: o saldo projetado, em cinza (a mesma regra do fluxo diário; vencida: pergunta 1) |
| Ícones | Conciliada (Parte 7) e comprovante, só quando houver |
| ⊕ Personalizar colunas | Escolher e ordenar as colunas. Data fica fixa. As 14 do Conta Azul: print pendente |
| No celular | Um cartão por linha: data e situação em cima, resumo, valor e saldo embaixo. Totais numa faixa que rola de lado. Seleção e lote como nas listas |

**Ações da linha** (Ações ▾), na ordem do Conta Azul: Editar lançamento, Desfazer conciliação (só conciliada),
Ver comprovante (só com comprovante), Ver detalhes do lançamento, Clonar lançamento, Excluir lançamento. Editar
e Ver detalhes abrem o que já existe (gaveta da receita, ficha da despesa, gaveta da transferência). Clonar
abre o formulário com os mesmos dados e sem datas de baixa. Excluir segue as regras de cada lista (conta com
recebimento ou boleto não se exclui).

**Ações em lote**, na ordem do Conta Azul: Definir como quitado, Definir como em aberto, Marcar como agendado,
Desmarcar como agendado, Alterar data prevista, Alterar conta. São as mesmas do lote comum de receber e pagar
(PR 7 do receber, P7 do pagar), com as regras por tipo em `lib/financeiro/acoes-lote.ts`; o extrato só manda as
marcadas de cada tipo para a regra delas. Agendado vale só para despesa; numa seleção misturada, a ação diz
quantas não se aplicam.

**O extrato não substitui as listas.** Contas a receber e Contas a pagar continuam como estão nas propostas
delas. O extrato é a mesma informação por data, junta e com saldo, como no Conta Azul.

## Parte 3. Transferência entre contas

Gaveta "Nova transferência entre contas", aberta pelo Nova ▾ do extrato (e do fluxo, pelo mesmo botão).

| Campo | Regra |
|---|---|
| Conta de origem * | Seletor das contas ativas da empresa |
| Conta de destino * | As mesmas, sem a de origem |
| Descrição * | Texto |
| Data da transferência * | Hoje, já preenchida |
| Valor * | Campo de dinheiro da casa (PR 1 do receber), maior que zero |
| Anexar arquivos | O anexo comum (PR 5 do receber). Se a transferência vier antes, entra sem anexo e ganha o anexo no PR 5 |
| Cancelar, Salvar | Rodapé fixo |

- Grava uma linha em `transferencias_contas` (mapa do banco). Não cria conta a receber nem a pagar.
- Aparece no extrato e no fluxo (Transferências de entrada e de saída) e entra no saldo das duas contas.
- Editar e excluir pelo Ações ▾ do extrato. Excluir guarda quem e quando (`excluida_em`), e a transferência sai
  de todas as somas, como o estorno de hoje.
- Conta inativa não aparece no seletor; a transferência antiga com ela continua valendo.
- O saldo disponível que o Conta Azul mostra em cima é da conta digital deles. No Frivo, embaixo de cada conta
  escolhida aparece o saldo dela hoje (Parte 1), em texto pequeno. Fica escrito como diferença.

## Parte 4. Fluxo de caixa diário e mensal

A tela `/financeiro/fluxo-caixa` vira o **diário** do Conta Azul. O **mensal** fica em `?visao=mensal`, com o
mesmo par Diário | Mensal no topo, e também no Relatórios ▾ do extrato. As abas Previsto e Realizado saem: o
diário mostra o realizado até hoje e o previsto depois; o mensal tem o seletor Previsto e Realizado. Os links
antigos (`?aba=realizado`) abrem o diário do mesmo mês.

### 4.1 Diário

```
Fluxo de caixa diário                                [Acessar relatório avançado ▾] [Exportar ▾]
┌ ‹ dezembro de 2026 › │ [Diário | Mensal] │ [Filtrar por conta ▾] ──────────────────────────────┐
│ gráfico: barras por dia (recebimentos e transf. de entrada para cima, pagamentos e transf. de  │
│ saída para baixo) e a linha do saldo                                                           │
│ legenda: Recebimentos · Pagamentos · Transferências de entrada · Transferências de saída · Saldo│
└────────────────────────────────────────────────────────────────────────────────────────────────┘
┌ Data │ Recebimentos │ Pagamentos │ Transferências (entrada) │ Transferências (saída) │ Saldo final ┐
│ 01/12/2026 …  (um dia por linha; hoje em negrito; os dias seguintes em cinza)                    │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- Cada número sai da lista de movimentos da Parte 1, somada por dia. Até hoje, só realizado; de amanhã em
  diante, o previsto. Hoje: o realizado e o que ainda vence hoje.
- O saldo final do dia anterior ao mês é o saldo das contas filtradas naquele dia (Parte 1).
- Clicar num dia abre o extrato daquele dia com o mesmo filtro de conta.
- Filtrar por conta: o seletor comum ("Selecionar todas", "(Em branco)", cada conta, Aplicar). Com uma conta, a
  transferência aparece só do lado dela.
- Acessar relatório avançado ▾: Análise por categorias (4.3). Exportar ▾: as opções do Conta Azul (print
  pendente; a sugestão é PDF e planilha).
- Tela vazia (mês sem nenhum movimento): "Nenhuma movimentação em dezembro de 2026." e o Nova ▾. Sem
  "Gerar relatório": o Frivo calcula na hora. Fica escrito como diferença.
- Gráfico: uma barra por dia, entradas para cima e saídas para baixo, no mesmo eixo do saldo (um eixo só). A
  transferência usa a cor do lado dela com textura, para não depender só da cor. Passar o mouse mostra os cinco
  números do dia. A tabela embaixo é a versão em texto do gráfico.
- No celular: o gráfico rola de lado; a tabela vira um cartão por dia, com o saldo em destaque e as quatro
  colunas embaixo; os dias sem movimento ficam numa linha só, recolhida.

### 4.2 Mensal

```
Fluxo de caixa mensal
[Diário | Mensal] [2026 ▾] [Filtrar por conta ▾]                      [Previsto e Realizado ▾] [Filtrar relatório]
┌ [Exportar] ───────────────────────────────────────────────────────────────────────────────────────┐
│ gráfico de 12 meses: recebimentos previstos e realizados, pagamentos previstos e realizados,      │
│ linhas de saldo previsto e saldo realizado                                                        │
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
[Expandir/Recolher ▾]
│ Categoria                 │ jan/2026 Previsto │ Realizado │ fev/2026 Previsto │ Realizado │ …  (rola de lado)
│ Saldo do mês anterior     │
│ Total de recebimentos     │
│  › 3.01 Receitas de serviços (grupos do plano; abrem as categorias)
│ Saldo inicial             │ (o saldo inicial das contas cadastradas no mês)
│ Total de pagamentos       │
│  › 4.01 …                 │
│ (o fim da tabela: print pendente)
```

- Previsto do mês: as contas pela data prevista (previsão, senão vencimento), pelo valor. Realizado: o dinheiro
  pela data dele. Os dois saem da mesma lista de movimentos.
- Os grupos e a numeração são o plano de categorias do PR 2 do receber. Até ele, as categorias de hoje numa
  lista só e "Sem categoria". Com rateio (PR 3), cada parte vai para a categoria dela.
- "Filtrar relatório" aplica ano, conta e Previsto/Realizado juntos, como no Conta Azul.
- Barra colorida à esquerda dos blocos: segue a resposta da pergunta 3 do pagar.

### 4.3 Análise por categorias

O relatório avançado do diário. O print do Conta Azul ainda não veio; entra num PR próprio quando vier.

### 4.4 O que sai e para onde vai

| Hoje | Vai para |
|---|---|
| Aba Realizado (lista de entradas e saídas) | Extrato, filtrado nas realizadas |
| Aba Previsto, lista por semana | Extrato, filtrado nas em aberto |
| Cards Previsto no mês, A receber, Recebido, Atrasado, A pagar | Totais do extrato e cards das listas de receber e pagar |
| Saldo previsto | O saldo projetado do último dia do diário |
| A faturar, Perdas do mês | Pergunta 3 (sugestão: ficam no Painel financeiro, onde já estão) |
| Gráfico de 6 meses | O gráfico do mensal |

## Parte 5. Visão de competência

Tela nova, `/financeiro/competencia`, "Visão de competência" no menu e "Competência" no título.

| Peça | Como fica (igual ao Conta Azul) |
|---|---|
| Topo | Nova ▾, Relatórios ▾, Importar ▾, Exportar, Imprimir: os mesmos do extrato |
| Filtros | Competência ‹ mês ›, Pesquisar no período selecionado, Mais filtros (print pendente; até lá, os do extrato que fazem sentido aqui: categoria, centro de custo, cliente/fornecedor, origem) |
| Totais | Receitas (R$), Despesas (R$, com sinal), Total do período (R$) |
| Seleção | "N registro(s) selecionado(s)", Editar lançamento(s), Excluir lançamento(s) |
| Colunas | Competência ↕, Origem do lançamento ↕, Resumo do lançamento, Cond. pagto, Valor (R$) ↕, comprovante, Ações ▾, ⊕ |
| Uma linha por lançamento | A conta avulsa ("1x"), o lançamento parcelado uma vez só ("3x", com o valor cheio), cada ocorrência da repetição (com o ícone de repetição) |
| Origem do lançamento | Os nomes do Conta Azul: **Venda** (receita de OS, orçamento, fatura, medição e contrato), **Compra** (nota de compra), **Lançamento financeiro** (o resto). A origem do Frivo com link continua no fim do resumo |
| Data | `data_competencia` (PR 1 do receber, P1 do pagar). Contas antigas sem competência: o vencimento, como já decidido no receber; na despesa que veio da repetição, o mês dela (`ref_ano`/`ref_mes`). Nada é gravado nas contas antigas |
| Rodapé | "Totais do período" com as datas, "Lançamentos selecionados (R$)", "Valor total do período (R$)" |
| Paginação | Registros por página, páginas numeradas, "Mostrando 1 – 10 de N registros", "Ir para página". Ao rolar, o topo preso com busca, mês, "Voltar ao topo" e a página |
| No celular | Cartão por lançamento: competência e origem em cima, resumo, condição e valor |

Editar lançamento(s) em lote: print pendente. Até ele, a seleção só soma e exclui.

## Parte 6. Contas financeiras

Espera os seis prints da próxima mensagem (lista, tipos de conta, cadastro, detalhe e conciliação). O que já
dá para decidir:

- a lista continua no cadastro padrão de hoje, com o saldo da Parte 1 em cada conta e no total;
- o **detalhe da conta** é o extrato filtrado nela (Parte 2), com o saldo inicial como primeira linha;
- uma linha "(Em branco)" no fim da lista, com o saldo dos movimentos sem conta, enquanto houver (pergunta 2),
  para o total da lista bater com o "Selecionar todas" do extrato e do fluxo;
- o nome da tela e do menu: pergunta 5;
- tipos de conta, campos do cadastro e o que o Conta Azul mostra no detalhe: com os prints.

## Parte 7. Conciliação bancária

Espera o print da tela lado a lado. O que não depende dele:

- **De onde vem o extrato do banco.** Arquivo OFX, que todo banco exporta (pergunta 4). Cada conta recebe os
  seus arquivos. A importação lê data, valor, descrição e o identificador de cada linha (`FITID`), e o saldo
  final que o banco informa. Linha repetida (mesmo identificador na mesma conta) não entra duas vezes. O
  arquivo não é guardado no banco de dados; só as linhas.
- **O que é conciliar.** Ligar uma linha do banco a um ou mais movimentos do Frivo (recebimento, pagamento,
  transferência) de valor igual. Ninguém digita valor na conciliação: ela só liga o que já existe. Se a linha do
  banco não tem par, a tela oferece criar a receita, a despesa ou a transferência já com data, valor e conta, e
  liga em seguida. Também dá para ignorar a linha (tarifa já lançada de outro jeito, por exemplo).
- **Sugestão de par.** Mesmo valor, mesma conta, data até 3 dias de distância. O Frivo sugere; a pessoa confirma.
- **Desfazer conciliação.** Pelo Ações ▾ do extrato. Guarda quem e quando; a ligação some, os registros ficam.
- **Situação da conciliação** no Mais filtros do extrato e o ícone na linha.
- **Saldo do banco × saldo do Frivo.** O do banco vem do arquivo; o do Frivo, da Parte 1. A diferença aparece
  na tela de conciliação, sem campo para digitar.
- **Inter.** O boleto do Inter já cai sozinho na conta certa: na conciliação, o recebimento de boleto vem
  marcado como sugestão forte. Ler o extrato pela API do Inter (sem arquivo) fica para depois: precisa do escopo
  de extrato no aplicativo de cada empresa no Inter.
- **Open Finance** (o automático do Conta Azul com vários bancos): fora. Exige um provedor autorizado pelo Banco
  Central e contrato.

## Parte 8. Menu, identidade e vocabulário

**Menu.** A ordem do Conta Azul para o que existe nos dois (pergunta 5). Entra por último, quando as telas
novas já existirem, num PR só de menu.

**Identidade.** As telas novas nascem no padrão do Frivo (`docs/design-system.md`), sem ícone decorativo no
título, sem ⓘ com parágrafo, com a faixa de totais comum das listas. As telas que saem levam junto os achados da
seção 9 do diagnóstico.

**Vocabulário** (o nome do Conta Azul, o mesmo nas três sessões):

| Coisa | Nome | Sai |
|---|---|---|
| Entradas e saídas do dia | Recebimentos, Pagamentos, Transferências (entrada), Transferências (saída) | Entradas, Saídas, Movimentos |
| Saldo do dia | Saldo final | Saldo do período |
| O que ainda vai acontecer / o que aconteceu | Previsto, Realizado | (ficam, agora como seletor do mensal) |
| A lista que junta tudo | Extrato de movimentações (menu), Extrato (título) | Entradas e saídas de … |
| Totais do extrato | Receitas em aberto, Receitas realizadas, Despesas em aberto, Despesas realizadas, Total do período | |
| Quitar em lote | Definir como quitado (no extrato); Definir como recebido / pago (nas listas) | Dar como recebido, Dar como pago |
| Mudar a data | Alterar data prevista | Editar vencimento (no extrato) |
| De onde e para onde | Conta de origem, Conta de destino | |
| Filtro de conta | Filtrar por conta (fluxo), Conta (extrato e listas) | Banco |

## 9. Mapa do banco

Tudo aditivo. Nenhum UPDATE na publicação. Cada PR leva o seu arquivo em `prisma/sql/`, que roda antes do
merge. Os rascunhos estão em `sql/` nesta pasta, um arquivo por PR:

| PR | Arquivo (rascunho) | O que entra |
|---|---|---|
| F3 | `sql/F3-transferencias.sql` | `transferencias_contas` (nova) |
| F9 | `sql/F9-contas-financeiras.sql` | `contas_bancarias.tipo` TEXT (a confirmar pelos prints) |
| F10 | `sql/F10-conciliacao.sql` | `extrato_importacoes`, `extrato_itens`, `conciliacoes` (novas) |
| — | `sql/medir.sql` | Só leitura: o que existe hoje em cada empresa (pergunta 2) |

Os campos que estas telas usam e que nascem em outras sessões: `pagamentos_conta_pagar.conta_bancaria_id` e
`contas_pagar.conta_bancaria_id` (P0 do pagar), `data_competencia` (PR 1 do receber, P1 do pagar),
`previsao_recebimento` e `previsao_pagamento` (PR 6 do receber, P6 do pagar), `agendado_em` (P7 do pagar), o
plano de categorias (PR 2 do receber).

## 10. Checklist de multiempresa

1. **Os dados ficam isolados por empresa?** Sim. Tabela nova sempre com `empresa_id`. Toda busca filtra pela
   empresa de quem chama. Conta de origem, de destino, conta do extrato e movimentos ligados na conciliação são
   conferidos como da empresa ao gravar (`ref-empresa`). `pagamentos_conta_pagar` não tem `empresa_id`: a
   conferência passa pela conta a pagar, e `conciliacoes` guarda o `empresa_id` dela.
2. **Muda algo por empresa?** Contas, saldo inicial, conta padrão e plano de categorias são de cada empresa.
   Nada fica fixo no código além dos nomes das telas e da regra de sugestão de par (3 dias).
3. **Muda o banco?** Sim, só aditivo (seção 9).
4. **Afeta dados que já existem?** Não. Nenhum UPDATE. Os movimentos sem conta continuam sem conta e aparecem
   como "(Em branco)"; apontar a conta é ação da pessoa, pelo lote (pergunta 2). Os saldos mudam de número
   porque passam a descontar os pagamentos: é a correção, e nada é gravado.
5. **Ação na publicação?** Rodar o SQL do PR antes do merge. Antes do F1, rodar `sql/medir.sql` e mandar o
   resultado ao Edione (quantos movimentos sem conta, quantas contas sem saldo inicial).

## 11. Como entra (fase 2)

Cada PR pequeno e publicável sozinho, nesta ordem. A coluna "Depende de" diz o PR de outra sessão que precisa
estar na master antes.

| PR | O quê | Depende de | Banco |
|---|---|---|---|
| F1 | Parte 1: movimentos e saldo numa regra só; Contas bancárias e Realizado passam a usá-la; sai o aviso | P0 do pagar | Não |
| F2 | Parte 2: Extrato, lista com filtros, totais, saldo, Nova ▾ (receita e despesa), Exportar, Imprimir, Personalizar colunas | F1; a célula do resumo (PR 6 do receber; se o F2 vier antes, ele cria a peça comum e o PR 6 a usa) | Não |
| F3 | Parte 3: transferência entre contas, no Nova ▾, no extrato e no saldo | F2 | Sim |
| F4 | Parte 4.1: fluxo diário no lugar das abas, com filtro por conta e Exportar | F3 | Não |
| F5 | Parte 2: ações da linha e em lote no extrato | lote comum (PR 7 do receber, P7 do pagar) | Não |
| F6 | Parte 4.2: fluxo mensal por categoria, previsto e realizado | PR 2 do receber (plano) | Não |
| F7 | Parte 4.3: análise por categorias | print | Não |
| F8 | Parte 5: Visão de competência | PR 1 do receber, P1 do pagar | Não |
| F9 | Parte 6: contas financeiras como no Conta Azul | prints | A ver |
| F10 | Parte 7: importar OFX e tela de conciliação | F2, prints | Sim |
| F11 | Parte 7: conciliação no extrato (ícone, filtro, desfazer) | F10 | Não |
| F12 | Parte 8: menu na ordem do Conta Azul | F2, F4, F8 | Não |

F1 a F4 não dependem de nenhum print que falta.
