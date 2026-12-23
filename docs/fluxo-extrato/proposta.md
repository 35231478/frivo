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
| 6 | Contas financeiras: lista, cadastro em passos e detalhe da conta como no Conta Azul | Sim (tipo e modalidade) |
| 7 | Conciliação bancária lado a lado, com extrato OFX | Sim |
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
| Cadastro, passo 1: tipo (`#conta-nova`) | ![](prints/rascunho-conta-nova-1366.png) | <img width="240" src="prints/rascunho-conta-nova-390.png"> |
| Cadastro, passo 2: dados (`#conta-nova-dados`) | ![](prints/rascunho-conta-nova-dados-1366.png) | <img width="240" src="prints/rascunho-conta-nova-dados-390.png"> |
| Detalhe da conta: conciliação (`#conta`) | ![](prints/rascunho-conta-1366.png) | <img width="240" src="prints/rascunho-conta-390.png"> |
| Detalhe da conta: movimentações (`#conta-movimentacoes`) | ![](prints/rascunho-conta-movimentacoes-1366.png) | <img width="240" src="prints/rascunho-conta-movimentacoes-390.png"> |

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
futuro soma também o previsto até ele, menos o que está em aberto e já venceu (pergunta 1, conferida no print de
10/12: o Conta Azul não conta o que está em aberto de parcela vencida).

**Onde muda já, no PR F1:**

- Contas bancárias: a coluna Saldo, o "Saldo das contas ativas" e o "Saldo hoje" da gaveta passam a descontar
  os pagamentos (com o P0 do pagar, cada pagamento tem conta) e usam a regra acima. Sai o aviso "Os pagamentos
  ainda não saem do saldo" e sai a fórmula escrita da gaveta.
- Fluxo › Realizado passa a usar os mesmos movimentos (até a Parte 4 substituir a tela).
- Nenhum número de hoje é gravado: o saldo continua calculado na hora.

**Como o F1 entrou (antes das respostas e do P0).**

- **Pergunta 1** (vencida em aberto) não entra no F1: o F1 só mexe no saldo de hoje e no Realizado, que são só o
  que já aconteceu. Ela vale a partir do F2.
- **Pergunta 2** (movimentos sem conta) segue a sugestão: "(Em branco)" ao lado do "Saldo das contas ativas", com o
  total das duas coisas, só enquanto houver movimento sem conta. O "(Em branco)" conta a partir da data de saldo
  inicial mais antiga das contas da empresa (antes disso, o saldo inicial de cada conta já tem o que aconteceu); sem
  nenhuma data, desde o primeiro movimento. A regra fica num lugar só (`inicioDoEmBranco`, em
  `lib/financeiro/movimentos.ts`): se a resposta for outra, muda ali.
- **P0 do pagar.** Até ele entrar, todo pagamento fica em "(Em branco)". Quando o pagamento passar a guardar a
  conta, o P0 troca uma linha em `lib/financeiro/movimentos-server.ts` (`contaDoPagamento` e o campo no select do
  pagamento); a regra e as telas não mudam. Nenhum arquivo do contas a pagar é tocado pelo F1.
  **Entrou (P0, 10/12):** o pagamento leva a conta gravada nele; os de antes do P0 seguem em "(Em branco)".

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
| Importar ▾ | As do Conta Azul: "Com ajuda da IA" e "Por planilha manualmente". Entra quando o Frivo tiver a importação de lançamentos por planilha; a importação de extrato do banco (OFX) é da Parte 7 |
| Período | `BarraPeriodo` da casa, pela data do movimento |
| Pesquisar | Descrição, cliente ou fornecedor, número da conta, código de referência |
| Conta | Seletor do cadastro: "Selecionar todas", "(Em branco)" e cada conta, com busca e "Aplicar" (o mesmo do fluxo e das listas de receber e pagar) |
| Mais filtros | Os 16 do Conta Azul, na ordem dele: Baixa, Categoria, Centro de custo, Cliente/Fornecedor, Forma de pagamento, Origem do lançamento, Previsão de pagamento/recebimento, Recorrência, Situação, Situação do agendamento, Situação da conciliação, Tipo, Valor em aberto, Valor pago/recebido, Vencimento original, Data de cadastro. Cada um entra quando o dado existir: agendamento com o P7 do pagar, conciliação com a Parte 7, recorrência com o PR 4 do receber |
| Totais | Receitas em aberto, Receitas realizadas, Despesas em aberto, Despesas realizadas, Total do período (a soma das quatro, despesas com sinal). Transferência não entra nos totais: não é receita nem despesa. Cada total filtra a lista ao clicar, como os cards das listas |
| Uma linha por movimento | Cada recebimento e pagamento é uma linha realizada; o que falta de uma conta em aberto é uma linha em aberto. A conta paga em parte aparece duas vezes: o pagamento, na data dele, e o saldo, na data prevista. Transferência: duas linhas, a saída (negativa) e a entrada (positiva); com todas as contas, se anulam no saldo (print de 10/12) |
| Data | Realizada: a data do dinheiro. Em aberto: a previsão, senão o vencimento |
| Resumo do lançamento | A célula comum das listas de receber e pagar: em cima "N/M - descrição" (N/M só na parcela); embaixo a etiqueta da categoria ("2 categorias" quando houver rateio) e o cliente ou fornecedor. Passar o mouse mostra os três. Transferência: a descrição dela e a etiqueta "Transferência de Saída" ou "Transferência de Entrada" |
| Situação | Recebido, Pago, Em aberto, Transferido. A em aberto que já venceu: Vencido (o selo das listas do Frivo; o print não mostra uma vencida) |
| Valor | Despesa e transferência de saída com sinal de menos, em vermelho, como no Conta Azul |
| Saldo | Corre na ordem da data, a partir do saldo do dia anterior ao período (Parte 1): saldo inicial mais receitas menos despesas. Linha em aberto: o saldo projetado, em cinza. O que está em aberto e já venceu não entra no saldo, como diz o ⓘ do Conta Azul (pergunta 1) |
| Ícones | Conciliada (Parte 7) e comprovante, só quando houver |
| ⊕ Personalizar colunas | As 14 do Conta Azul, 5 marcadas: Data, Resumo do lançamento, Situação, Valor (R$), Saldo (R$); depois Origem do lançamento, Descrição, Cliente/Fornecedor, Recorrência, Categoria, Centro de Custo, Tipo, Forma de pagamento, Código de referência. A conta não é coluna |
| Rodapé | "Totais do período", as datas do período e "Valor total do período (R$)" (o mesmo Total do período) |
| ⓘ | Só no Total do período, no Resumo e no Saldo, com texto do Frivo |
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

**Como o F2 entrou (com as respostas de 09/12 e os prints de 10/12).**

- **Regra pura em `lib/financeiro/extrato.ts`**, servidor em `extrato-server.ts`: uma função (`extratoDaEmpresa`)
  para a tela, o Exportar (`/api/financeiro/extrato/exportar`) e o Imprimir (`/financeiro/extrato/imprimir`). As
  linhas realizadas são os movimentos do F1; as em aberto são o que falta de cada conta a receber (Previsto, A
  receber, Atrasado; a parcelada pelas parcelas, a excluída fora) e a pagar (Em aberto, Pago parcial, Vencido),
  pelo vencimento (a previsão ainda não existe). Conta sem vencimento fica fora do extrato.
- **Pergunta 1.** A sugestão dizia "se o Conta Azul faz de outro jeito, seguimos o de lá", e o ⓘ do Saldo no extrato
  dele diz que o que está em aberto de parcela vencida não entra. Então a vencida em aberto aparece na data dela,
  com o selo Vencido, conta no total "em aberto" do período e não mexe no saldo. O que está em aberto e não venceu
  soma no saldo projetado. A regra fica num lugar só (`entraNoSaldo`).
- **Saldo.** Corre na ordem das linhas a partir do saldo do dia anterior ao período, com a regra do F1; o saldo
  final bate com `saldosNoDia` no último dia (o teste confere). Num período futuro, o saldo de partida já conta o
  que está em aberto até lá. Quando a data do saldo inicial de uma conta cai no período, ele vira uma linha "Saldo
  inicial", fora dos totais. Os filtros da lista (busca, Mais filtros, totais) só escondem linhas: o saldo de cada
  uma é sempre o da conta.
- **Conta.** O seletor mostra "Selecionar todas", "(Em branco)" e as contas ativas, como o "Saldo das contas
  ativas" do F1. Sem filtro, o que passou por conta inativada continua no mês dele, como no Conta Azul (23/12/2026).
- **Mais filtros** com dado hoje, na ordem do Conta Azul: Categoria, Centro de custo, Cliente/Fornecedor, Situação,
  Tipo. Os outros entram com o dado (agendamento no P7 do pagar, conciliação na Parte 7, recorrência no PR 4 do
  receber) ou num PR pequeno depois (Baixa, Forma de pagamento, Origem, valores, Vencimento original, Data de
  cadastro).
- **Personalizar colunas** é o menu "Colunas" da tabela da casa (`TabelaPro`), com as colunas do Conta Azul que o
  Frivo já tem: as 5 marcadas e, escondidas, Descrição, Cliente/Fornecedor, Categoria, Centro de custo, Tipo e
  Código de referência (o número da conta no Frivo). Origem do lançamento, Recorrência e Forma de pagamento entram
  com o dado. O Exportar leva as mesmas colunas e a conta.
- **Fora do F2:** Transferência no Nova ▾ (F3), Relatórios ▾ e Importar ▾ (vazios até ter o que pôr), ações da
  linha e em lote (F5), ícones de conciliação e comprovante (Parte 7). A célula do resumo é
  `components/financeiro/resumo-lancamento.tsx`, pronta para o PR 6 do receber usar. O lugar do item no menu
  (hoje em Tesouraria) muda no F12. O rascunho (`rascunho/index.html`) já deixa a vencida fora do saldo; no
  resto, ele é de antes dos prints de 10/12, e vale o texto desta proposta.

**Como o F5 entrou (ações da linha e em lote).**

- **Marcar:** cada lançamento tem a caixa, e a página inteira se marca pelo cabeçalho. O saldo inicial não se marca.
  Com algum marcado, aparece a barra das listas ("N registros selecionados", Limpar, Ações em lote ▾). O print do
  Conta Azul mostra a contagem em cima da tabela; o Frivo usa a barra das listas de receber e pagar, para ser um
  jeito só.
- **Ações em lote**, na ordem do Conta Azul. Em todas, o resumo antes de confirmar diz quantas entram e quais ficam
  de fora, com o motivo:
  - **Definir como quitado:** data e conta, sendo a conta vazia a de cada lançamento. É o mesmo lote de Contas a
    receber e de Contas a pagar ("baixar").
  - **Definir como em aberto:** o estorno de cada lista, com o motivo, que fica no histórico.
  - **Alterar data prevista:** o vencimento da conta em aberto (o mesmo lote, "vencimento").
  - **Alterar conta:** a conta da conta em aberto, ou do recebimento ou pagamento já feito. É assim que a equipe tira
    os movimentos do "(Em branco)" (pergunta 2). Fica de fora a baixa antiga sem registro do recebimento.
  - Transferência e saldo inicial ficam de fora das quatro. Sem a permissão de Contas a receber, as receitas também.
  - A rota é `/api/financeiro/extrato/lote`, com a permissão Fluxo de caixa. As regras estão em
    `lib/financeiro/extrato-acoes.ts` e o servidor em `extrato-lote-server.ts`; os dois só mandam cada linha para a
    regra da lista dela.
- **Ações da linha:** Editar lançamento abre a conta, que é onde o Frivo edita e mostra os detalhes. Excluir
  lançamento pede o motivo e segue a regra de cada lista: a receita é excluída e a despesa, cancelada.
- **Fica para depois:**
  - "Marcar como agendado" e "Desmarcar como agendado" entram com o agendamento do pagar (P7);
  - Clonar lançamento entra com o formulário comum de receita e despesa (PR 1 do receber);
  - Desfazer conciliação e Ver comprovante entram com a conciliação e o anexo;
  - "Ver detalhes do lançamento" no Frivo é a própria conta, que o Editar já abre.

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

**Como o F3 entrou.**

- **Banco:** `prisma/sql/2027-05-17_transferencias_contas.sql` (só aditivo, idempotente, roda antes do merge), com
  `transferencias_contas` e dois CHECKs: valor maior que zero e contas diferentes. O rascunho da fase 1 saiu de
  `docs/fluxo-extrato/sql`. Conta com transferência (mesmo excluída) não se exclui: inativa, e a mensagem diz por quê.
- **Regras** em `lib/financeiro/transferencias.ts` (o formulário, a rota e os testes usam as mesmas mensagens) e o
  servidor em `transferencias-server.ts`, sempre com `empresaId`. A rota é `/api/financeiro/transferencias` (POST) e
  `/[id]` (GET, PUT, DELETE), com a permissão Fluxo de caixa.
- **Movimentos.** Cada transferência não excluída vira dois movimentos do F1 (saída na origem, entrada no destino),
  então o saldo das contas, o extrato e, depois, o fluxo novo saem da mesma lista. O Realizado antigo do fluxo
  (até o F4) deixa a transferência de fora: ele só soma receitas e despesas.
- **Extrato.** Duas linhas "Transferido", com a descrição, a etiqueta "Transferência de Saída" ou "Transferência de
  Entrada" no lugar da categoria e a outra conta ao lado. Fora dos cinco totais e dos cards. No Mais filtros, o
  Tipo ganhou "Transferência" e a Situação "Transferido"; Cliente/Fornecedor não mostra transferência. Exportar e
  Imprimir levam o mesmo.
- **Nova ▾ › Transferência (Alt+T)** abre a gaveta. Clicar na linha da transferência abre a mesma gaveta para
  editar. As ações da linha (a coluna no fim da tabela) entram agora só para a transferência: Editar transferência
  e Excluir transferência. "Ver detalhes da transferência" e "Desfazer conciliação" entram com as ações das outras
  linhas (F5) e com a conciliação (Parte 7).
- **Data** até hoje: a transferência é dinheiro que já se mexeu, e entra no extrato como realizada. O Conta Azul
  pode deixar agendar; se a equipe usar, entra depois, como em aberto.
- **Anexar arquivos** fica para o anexo comum (PR 5 do receber), como estava previsto.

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
  diante, o previsto. Hoje: o realizado e o que ainda vence hoje. O que está em aberto e já venceu fica fora,
  como no extrato (pergunta 1).
- O saldo final do dia anterior ao mês é o saldo das contas filtradas naquele dia (Parte 1).
- Clicar num dia abre o extrato daquele dia com o mesmo filtro de conta.
- Filtrar por conta: o seletor comum ("Selecionar todas", "(Em branco)", cada conta, Aplicar). Com uma conta, a
  transferência aparece só do lado dela.
- Acessar relatório avançado ▾: Análise por categorias (4.3). Exportar ▾: as opções do Conta Azul (print
  pendente; a sugestão é PDF e planilha).
- Tela vazia (mês sem nenhum movimento): "Nenhuma movimentação em dezembro de 2026." e o Nova ▾. Sem
  "Gerar relatório": o Frivo calcula na hora. Fica escrito como diferença.
- Gráfico: uma barra por dia, entradas para cima e saídas para baixo, no mesmo eixo do saldo (um eixo só). A
  transferência usa a cor do lado dela só no contorno (barra vazada), para não depender só da cor. Passar o mouse mostra os cinco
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

**Como o F6 entrou (o mensal).**

- **Endereço:** `/financeiro/fluxo-caixa?visao=mensal&ano=2026` (com `contas=` e `ver=previsto|realizado`). O par
  Diário | Mensal fica nas duas telas e leva o filtro de conta. O extrato ganhou Relatórios ▾ › Fluxo de caixa
  mensal.
- **Realizado:** as linhas realizadas do extrato do ano, as mesmas do diário. O saldo realizado de cada mês é o
  saldo das contas, e o de dezembro bate com o de hoje.
- **Previsto:** as contas pela data de previsão (sem ela, a de vencimento) e pelo valor, pagas ou não. Ficam fora a cancelada, a perda (como no F4),
  a renegociada e o lançamento parcelado; as parcelas entram. A conta é a da receita ou da despesa. O saldo
  previsto parte do mesmo saldo real de 31/12 do ano anterior e corre com o previsto.
- **Categorias:** as de hoje numa lista só, em ordem alfabética, com "Sem categoria" no fim. Os grupos do plano
  entram com o PR 2 do receber.
- **Linhas:** Saldo do mês anterior, Total de recebimentos (abre as categorias), Saldo inicial, Total de pagamentos
  (abre as categorias), Transferências de entrada, Transferências de saída e Saldo final do mês. O fim da tabela
  não veio no print; as transferências e o saldo final estão ali para o saldo bater com o diário. Uma coluna
  "Total 2026" soma o ano.
- **Filtros:** ano, conta e Mostrar (Previsto e Realizado, Previsto, Realizado) mudam a tela na hora, como o resto
  do Frivo. Sem o botão "Filtrar relatório": um jeito só.
- **Gráfico:** barras de recebimentos e pagamentos (previsto vazado, realizado cheio) e as linhas do saldo previsto
  (tracejada) e realizado, num eixo só.
- **Exportar:** planilha com as categorias abertas e os mesmos números da tela.

### 4.3 Análise por categorias

O relatório avançado do diário. O print do Conta Azul ainda não veio; entrou pelo rascunho e se ajusta quando vier.

**Como o F7 entrou (pelo rascunho, sem print).**

- **Endereço:** `/financeiro/fluxo-caixa/categorias` (com `mes=` ou `de=`/`ate=`, `contas=` e `lado=previsto`).
  No diário: Acessar relatório avançado ▾ › Análise por categorias, com o mesmo período e as mesmas contas.
- **Realizado (o padrão):** as receitas e despesas realizadas do período, as mesmas linhas do extrato. Ficam fora
  a transferência e o saldo inicial, que não são receita nem despesa.
- **Previsto:** as contas pela data de previsão (sem ela, a de vencimento) e pelo valor, como no mensal; a cancelada fica fora.
- **Tela:** os números Receitas, Despesas e Resultado; depois uma lista de receitas e outra de despesas, a maior
  primeiro, com valor, parte do total (barra e %) e quantidade. "Sem categoria" vai no fim do empate.
- **Clique na categoria:** abre o extrato com a categoria, o período e as contas; no realizado, só o realizado.
- **Exportar:** planilha com as mesmas linhas da tela e o resultado.

### 4.4 O que sai e para onde vai

| Hoje | Vai para |
|---|---|
| Aba Realizado (lista de entradas e saídas) | Extrato, filtrado nas realizadas |
| Aba Previsto, lista por semana | Extrato, filtrado nas em aberto |
| Cards Previsto no mês, A receber, Recebido, Atrasado, A pagar | Totais do extrato e cards das listas de receber e pagar |
| Saldo previsto | O saldo projetado do último dia do diário |
| A faturar, Perdas do mês | Pergunta 3 (sugestão: ficam no Painel financeiro, onde já estão) |
| Gráfico de 6 meses | O gráfico do mensal |

**Como o F4 entrou (o diário).**

- **Uma conta só.** `lib/financeiro/fluxo-diario.ts` soma por dia as linhas do extrato (F2) que mexem no saldo.
  O servidor (`fluxoDiarioDaEmpresa`) chama o mesmo `extratoDaEmpresa` com o mês e o filtro de conta, então o
  saldo de cada dia, o do extrato e o das contas são o mesmo número. A vencida em aberto fica fora, como no extrato.
- **Saldo inicial** de conta cadastrada no mês entra no saldo do dia dela, sem coluna própria (o diário do Conta
  Azul tem só as quatro colunas). No mensal ele tem a linha "Saldo inicial" (4.2).
- **Links antigos.** `?mes=12&ano=2026` e `?aba=realizado` abrem o diário do mesmo mês. Clicar num dia abre o
  extrato daquele dia (`periodo=hoje&ref=`), com o mesmo filtro de conta.
- **Exportar ▾**: Planilha (CSV, com o saldo do mês anterior, os dias e o total) e PDF (página de impressão). As
  duas saem da mesma conta da tela.
- **Nova ▾** (Receita, Despesa, Transferência, com Alt+R, D e T) virou um componente só, usado pelo extrato e pela
  tela vazia do fluxo.
- **Quem vê:** a permissão Fluxo de caixa, como o extrato. Quem tem só Contas a receber não abre o fluxo.
- **O que saiu:** as abas Previsto e Realizado, os cards e o gráfico de 6 meses (tabela 4.4). "Saldo previsto",
  "A faturar" e "Perdas do mês" ficam no Painel financeiro (pergunta 3); a dica do Saldo previsto no Painel não
  fala mais do fluxo.
- **Fica para depois:** o par Diário | Mensal entra com o mensal (F6); Acessar relatório avançado ▾ entra com a
  Análise por categorias (F7). Sem "Gerar relatório": o Frivo calcula na hora.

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

**Como o F8 entrou.**

- **Endereço e menu:** `/financeiro/competencia`, "Visão de competência" no grupo Tesouraria, logo abaixo do extrato
  (o lugar final vem no F12). Mesma permissão do extrato.
- **Topo:** Nova ▾ (Receita, Despesa, Transferência), Relatórios ▾, Exportar e Imprimir. O Importar ▾ não entrou: o
  extrato também não tem.
- **Filtros:** o período (a mesma barra do extrato, que abre no mês com ‹ ›), "Pesquisar no período selecionado" e
  Mais filtros com categoria, centro de custo, cliente/fornecedor e origem do lançamento.
- **Linhas:** a avulsa ("1x"); o lançamento parcelado uma vez só ("3x", com o valor cheio); cada ocorrência da
  repetição, com o ícone (despesa recorrente e mensalidade de contrato). Ficam fora a cancelada, a excluída e a
  renegociação: vale a cobrança original, como no total do receber.
- **Data:** receita na competência, senão no vencimento. Despesa na competência (P1 do pagar); sem ela, com mês de
  referência, o dia do vencimento dentro daquele mês; sem os dois, o vencimento.
- **Despesa parcelada (P1 do pagar):** uma linha só, a da 1ª parcela, que é o lançamento: "3x", o número sem o "/1"
  e a soma das parcelas não canceladas. A duplicata da nota de compra não é lançamento parcelado e segue uma por uma.
- **Origem:** Venda (receita de medição, fatura, orçamento, contrato ou obra), Compra (despesa de nota ou pedido de
  compra) e Lançamento financeiro. A origem do Frivo com link fica no fim do resumo.
- **Seleção:** "N registros selecionados", Limpar e Excluir lançamento(s). A exclusão vai um por um, pela regra da
  lista de cada um, com o motivo. O rodapé mostra os lançamentos selecionados e o valor total do período.
- **Sem dado para mostrar:** a coluna do comprovante e o topo preso ao rolar não entraram. O Frivo não guarda anexo
  nas contas.

## Parte 6. Contas financeiras

A tela "Contas bancárias" vira "Contas financeiras" (pergunta 5), com as três telas do Conta Azul: lista,
cadastro em passos e detalhe da conta.

**Lista** (`/financeiro/contas-financeiras`), na ordem do Conta Azul:

| Peça | Como fica |
|---|---|
| Topo | Nova conta financeira e "Configurar conciliação" (Parte 7, entra com ela) |
| Busca | Pesquise pelo nome da conta |
| Banco ↕ | O nome curto do banco (o Frivo não tem logotipos); vazio onde não há banco |
| Nome da conta ↕ | O nome e o selo Padrão |
| Tipo de conta | O tipo do cadastro. Conta antiga, sem tipo, fica com a célula vazia até alguém editar; nada é gravado sozinho |
| Conciliações ↕ | "N pendências" (amarelo) ou "Sem pendências" (verde), contadas das linhas do banco pendentes em todos os meses. Vazio na conta que nunca importou extrato. Entra com a Parte 7 |
| Extrato bancário | "Importar", na conta que tem banco. Entra com a Parte 7 |
| Saldo atual (R$) | O que o Frivo já mostra hoje, agora pela regra da Parte 1 (pergunta 7) |
| Editar, Excluir | Editar abre o cadastro. Excluir segue a regra de hoje: só sem movimento; com movimento, o botão diz por que e oferece Inativar |
| Fim da lista | "(Em branco)" com os movimentos sem conta, enquanto houver, e "Saldo de todas as contas", para bater com o "Selecionar todas" do extrato e do fluxo (pergunta 7) |
| Clique na linha | Abre o detalhe da conta |

No celular, cada conta vira um cartão com banco e tipo em cima, o nome, Importar e o saldo.

**Cadastro.** A gaveta de cadastro de hoje (`lib/cadastros`) passa a ter os três passos do Conta Azul, um
abaixo do outro; o passo feito fecha, mostra o que foi escolhido e "Editar". Salvar só acende no fim.

1. **Escolha o tipo de conta**: Conta corrente, Conta Caixinha, Cartão de crédito e, em "Outras opções",
   Investimento, Conta poupança, Conta recebimento, Aplicação automática, Outras contas. Sem as frases de ajuda
   do Conta Azul.
2. **Preencha os dados**, conforme o tipo (prints de 10/12):
   - **Conta corrente**: Banco\*, Agência (sem dígito)\*, Conta (com dígito)\*, Nome da conta\*, Modalidade da
     conta\* (Conta empresarial PJ, Conta pessoal PF) e "Use esta conta como padrão ao criar receitas e despesas".
   - **Conta Caixinha**: só "Nome da conta caixinha"\*. Provavelmente é o tipo da conta "Dinheiro Espécie", que
     aparece como "Dinheiro" na lista do Conta Azul (o cadastro dela não foi aberto; não confirmado).
   - **Cartão de crédito**: Nome do cartão\*, Últimos 4 números do cartão\*, Bandeira do cartão\*, Emissor do
     cartão\*, Conta padrão para pagamento\* (uma conta da empresa, com busca), Dia do fechamento\* e Dia do
     vencimento\*. São campos novos no banco (SQL só aditivo, em arquivo separado); a tela de faturas continua
     para depois (pergunta 8).
   - **Os outros tipos** (Investimento, Conta poupança, Conta recebimento, Aplicação automática, Outras contas):
     sem print; pedem o Nome da conta, com o Banco opcional.
3. **Informe o saldo**: "Início dos lançamentos no Frivo"\* (uma data até hoje) e "Saldo final da conta no dia
   anterior"\*. São os dois campos que o Frivo já tem, só com o nome do Conta Azul: o saldo inicial vale no começo
   do dia da data, e os movimentos dessa data em diante somam nele (a regra da Parte 1). Na conta corrente, o
   Conta Azul põe antes a escolha entre busca automática e manual ("Defina a forma de cadastro"); essa escolha
   fica de fora (pergunta 4), e o passo é o mesmo "Informe o saldo" dos outros tipos.

"Emite boleto" (Inter), o que o Frivo tem a mais, continua na edição da conta já criada. Banco, agência e conta
passam a ser obrigatórios na conta corrente nova; a conta antiga não muda, e quem a editar preenche o que falta.

**Detalhe da conta** (`/financeiro/contas-financeiras/[id]`), como no Conta Azul:

- título "Contas financeiras / (nome da conta)";
- o seletor de conta (troca sem voltar à lista), **Ações da conta ▾** (print de 10/12: Editar conta e
  integração, Editar saldo inicial da conta, Importar extrato (.OFX), Configurar conciliação, Ver lançamentos
  arquivados, Configurar boletos; cada um entra com a sua parte: os dois primeiros no F9, os da conciliação na
  Parte 7, Configurar boletos na conta do Inter que emite boleto), **Análise por categorias** (a da Parte 4.3, já filtrada na conta) e o mês ‹ Dezembro de 2026 ›;
- embaixo, à esquerda, "Última importação" e "Último lançamento importado", da Parte 7, só em conta que já
  importou; à direita, **Saldo atual no Frivo** (Parte 1) e **Valor pendente de conciliação** (Parte 7);
- duas abas: **Conciliações pendentes** (Parte 7; antes dela, a aba não aparece) e **Movimentações**, que é o
  extrato da Parte 2 travado na conta, com as mesmas colunas, ações e saldo.

**Cartão de crédito.** O Conta Azul tem uma tela só de faturas para o cartão. O F9 traz o cartão só como tipo
(as despesas pagas no cartão saem dele, e o saldo fica negativo até a fatura ser paga por transferência). A tela
de faturas fica para depois, com prints (pergunta 8).

**O que fica diferente, e por quê.** Logotipo do banco (o Frivo não tem os arquivos); "Automação ativa",
"Automatizar" e a busca automática (Open Finance, pergunta 4); a lista mostra o saldo (pergunta 7).

**Como o F9 entrou.**

- **Banco:** dois arquivos em `prisma/sql` (só aditivos, idempotentes, rodam antes do merge):
  `2027-05-20_contas_financeiras.sql` (tipo e modalidade da conta, com CHECK) e
  `2027-05-20_contas_financeiras_cartao.sql` (os campos do cartão: final, bandeira, conta que paga a fatura, dia do
  fechamento e do vencimento, com CHECKs e a ligação com a conta que paga). O rascunho saiu de `docs/fluxo-extrato/sql`.
  Nenhuma conta muda sozinha: a antiga fica sem tipo até alguém editar.
- **Regras** em `lib/financeiro/contas-financeiras.ts` (os campos de cada tipo, as mensagens, a limpeza do que não
  vale para o tipo) e o servidor em `contas-financeiras-server.ts`, sempre com `empresaId`. A gravação continua no
  cadastro de sempre (`/api/cadastros/contas-bancarias`), que agora confere a conta pelo tipo: o cartão só aceita
  uma conta ativa da mesma empresa, que não seja cartão, para pagar a fatura. Conta que paga fatura de cartão não
  se exclui (a mensagem diz por quê).
- **Emissor do cartão** é o banco da conta (o mesmo campo do Banco), como no Conta Azul.
- **Conta antiga**, ao editar, já vem com o tipo sugerido (Conta corrente se tem banco, senão Outras contas) e
  abre no que falta; só grava quando alguém salva.
- **Aba Inativas** da lista continua (o Conta Azul não mostra; sem ela a conta inativada sumiria de vez). Aparece
  só quando há conta inativa.
- **Detalhe da conta:** o topo e a aba Movimentações (o extrato da Parte 2 travado na conta, com o mesmo mês,
  filtros, Exportar e Imprimir). Ficam para as suas partes: Conciliações pendentes, Importar extrato, Configurar
  conciliação e Ver lançamentos arquivados (F10, feito), Análise por categorias (F7).
- **Menu:** o item "Contas bancárias" virou "Contas financeiras" com o endereço novo; o endereço antigo leva para o
  novo. O resto do menu fica com a Parte 8 (F12).

## Parte 7. Conciliação bancária

A tela é a aba **Conciliações pendentes** do detalhe da conta (Parte 6), lado a lado como no Conta Azul.

**De onde vem o extrato do banco.** Arquivo OFX, que todo banco exporta (pergunta 4), pelo "Importar" da lista de
contas. A importação lê data, valor, descrição, documento e o identificador de cada linha (`FITID`). Linha
repetida (mesmo identificador na mesma conta) não entra duas vezes. O arquivo não é guardado; só as linhas.
"Última importação" e "Último lançamento importado" saem daí.

**A tela**, na ordem do Conta Azul:

| Peça | Como fica |
|---|---|
| Aviso | Quando sobrou linha pendente em mês anterior: "Existe(m) N lançamento(s) do banco não conciliado(s) em (mês)", com "Ver conciliações pendentes", que leva ao mês |
| Busca | Pesquise o lançamento do banco (descrição ou valor), Limpar filtros. À direita, Ver lançamentos arquivados |
| Contadores | Todos, Recebimentos, Pagamentos: quantas linhas pendentes no mês. Também filtram |
| Barra | Selecionar lançamentos ▾, Conciliar, Editar, Desvincular, Arquivar (acendem com seleção), Ordenar ▾ |
| Colunas | Lançamentos do banco, à esquerda; Lançamentos do Frivo, à direita; Conciliar no meio de cada par |
| Cartão do banco | Seleção, data e dia da semana, valor (entrada verde, saída vermelha), a descrição do banco, o documento, a origem ("Arquivo OFX") e Arquivar |
| Cartão do Frivo | Um dos três jeitos abaixo |

O Conta Azul mostra "Cliente" e "CPF" de quem pagou; o arquivo OFX não traz isso, então a linha não aparece (seria
"Informação não recebida" em toda linha).

**Os três jeitos do cartão do Frivo:**

1. **Lançamento encontrado.** O Frivo procura sozinho: mesmo valor, mesma conta, ainda não conciliado, com a
   data igual (correspondência exata) ou até 5 dias de distância (aproximada), cada uma ligada ou não em
   Configurar conciliação › Preferências. Vale recebimento, pagamento, transferência e também conta em aberto: aí Conciliar dá a
   baixa na data e na conta do banco, pela mesma função de baixa do Contas a receber e do Contas a pagar, e o
   cartão avisa ("Ao conciliar: recebido em 07/12/2026"). Se houver mais de um, vem o de data mais perto;
   "Buscar outro" troca. Não houve print de um par já achado: o cartão segue o
   rascunho.
2. **Novo lançamento** e **Nova transferência**, as duas abas do Conta Azul (print de 10/12), quando nada foi
   encontrado, com "Buscar lançamento" no canto. Novo lançamento: Descrição\* (vem a do banco), Categoria\*, Cliente (entrada) ou Fornecedor (saída) e Centro de
   custo; "Repetir lançamento"; "Completar informações" abre a Nova receita ou a Nova despesa (PRs do receber e do
   pagar) já com data, valor, conta e esses campos. Nova transferência: a outra conta; cria a transferência da
   Parte 3, e na outra conta a linha do banco dela acha essa transferência como par. Valor, data e conta nunca
   são digitados aqui: vêm da linha do banco.
3. **Buscar lançamento** (print de 10/12): uma janela "Escolha os lançamentos para conciliar com o valor do
   banco". Em cima, a linha do banco (pagamento ou recebimento, valor, data no extrato e descrição). Filtros:
   Período do vencimento (vem com 3 dias antes e depois da data do banco), Pesquisar, Conta (vem a conta, e dá
   para tirar e buscar nos "(Em branco)"), Mais filtros (vem "Tipo de lançamento: Pagamentos, Transferência de
   saída" na saída; o contrário na entrada) e Novo ▾. A lista: seleção, Vencimento, Pago/Recebido, Descrição,
   Conta, Situação, Valor. Embaixo: Valor do lançamento bancário, Valor selecionado e Diferença, "Revisar
   valores (N)" e Conciliar, que só acende com a diferença zerada. Pode ligar mais de um (um depósito que paga
   duas contas). Ligar um "(Em branco)" grava a conta nele: é a pessoa que escolhe, na hora.

**Sugestão** (o ícone do Conta Azul ao lado do campo): a Descrição vem do banco; a Categoria vem da última
conciliação da mesma descrição do banco, na mesma empresa. Nada é gravado até Conciliar.

**Arquivar** é o "ignorar" (tarifa já lançada de outro jeito, por exemplo): a linha sai das pendentes e vai para
"Ver lançamentos arquivados", de onde volta. **Lançamentos arquivados** (print de 10/12) é uma janela: aviso
quando há arquivados em outros meses (com o atalho para eles), a conta e o tipo dela, uma frase nossa dizendo que
restaurar uma linha repetida mexe no saldo e que a restaurada volta para as pendentes; Período (mês), Pesquisar e
Limpar filtros; seleção com Restaurar e Excluir; colunas Data, Origem, Descrição, Valor e Situação. O Conta Azul
também arquiva sozinho a linha que parece repetida; no Frivo, a linha com o mesmo identificador do banco nem entra. **Desvincular** desfaz a conciliação: a linha volta para pendente,
o lançamento fica, e fica guardado quem e quando. O mesmo pelo "Desfazer conciliação" do extrato. **Editar** a
linha do banco: não houve print; fica fora do F10 até ter.

**Valor pendente de conciliação**: a soma, com sinal, das linhas do banco pendentes no mês. Calculado, nunca
guardado.

**No extrato** (Parte 2): o ícone de conciliada na linha e o filtro "Situação da conciliação" no Mais filtros.

**Inter.** O boleto do Inter já cai sozinho na conta certa: na conciliação, ele é achado pela regra do jeito 1.
Ler o extrato pela API do Inter (sem arquivo) fica para depois: precisa do escopo de extrato no aplicativo de cada
empresa no Inter.

**Fora.** Open Finance (a busca automática do Conta Azul, "Automatizar", "Automação ativa"): exige um provedor
autorizado pelo Banco Central e contrato.

**Configurar conciliação** (print de 10/12), com duas abas:

- **Automações**: regras por tipo (Despesa ou Receita). Quando o texto da linha do banco tiver o que a regra diz,
  o lançamento novo já vem com a categoria, a descrição e o resto da regra. "Nova automação" cria uma.
- **Preferências**: a conciliação sozinha, com liga e desliga para cada jeito: correspondência exata (mesmo valor
  e mesma data de vencimento) e correspondência aproximada (mesmo valor, vencimento até 5 dias antes ou depois).
  As regras do jeito 1 desta parte ficam presas a essas duas chaves.

As regras e as chaves são por empresa (SQL só aditivo, em arquivo separado).

**Como o F10 entrou.**

- **Banco:** dois arquivos em `prisma/sql` (só aditivos, idempotentes, rodam antes do merge, nesta ordem):
  `2027-05-21_conciliacao_bancaria.sql` (as tabelas `extrato_importacoes`, `extrato_itens` e `conciliacoes`, com a
  trava de linha repetida por conta, a trava de um lançamento do Frivo ligado a uma linha só, e a conta com extrato
  que não se apaga) e `2027-05-21_conciliacao_preferencias.sql` (as duas chaves de Preferências, por empresa).
  O rascunho saiu de `docs/fluxo-extrato/sql`. Nada existente muda.
- **Regras** puras em `lib/financeiro/ofx.ts` (a leitura do arquivo: o OFX antigo dos bancos brasileiros e o novo,
  com acento) e `lib/financeiro/conciliacao.ts` (o lançamento encontrado, contadores, busca, ordem, avisos); o
  servidor em `conciliacao-server.ts`, sempre com `empresaId`. As rotas ficam em `/api/financeiro/conciliacao`, com
  a permissão do extrato (Fluxo de caixa).
- **Conciliar a conta em aberto** dá a baixa pela mesma função do Contas a receber e do Contas a pagar, na data e na
  conta do banco. O valor do banco precisa quitar o que falta.
- **Novo lançamento** cria a receita (o Cliente é obrigatório, como em todo o Frivo) ou a despesa (o Fornecedor é
  opcional), já recebida ou paga e conciliada. **Nova transferência** cria a transferência da Parte 3.
- **Linha que volta:** se o lançamento ligado for estornado ou excluído depois, a linha do banco volta sozinha para
  as pendentes. A ligação velha fica guardada como desfeita.
- **Excluir** na janela de arquivados vale só para linha arquivada. A conta com extrato importado não se exclui
  (inative).
- **Lista de contas:** colunas Conciliações ("N pendências" ou "Sem pendências"; vazia enquanto a conta não
  importou) e Extrato bancário ("Importar", que abre a conta já com a janela de importar).
- **A aba** abre em Conciliações pendentes quando a conta já importou extrato; senão, em Movimentações.
- **Ficam para o F11:** Buscar lançamento e Buscar outro, a barra de lote (Selecionar, Conciliar, Desvincular,
  Arquivar), Editar, Desvincular, a sugestão de categoria e a aba Automações de Configurar conciliação, e no
  extrato o ícone, o filtro e o Desfazer conciliação. **Fora por enquanto:** "Completar informações" e "Repetir
  lançamento" do Novo lançamento.

**Como o F11 entrou.**

- **Banco:** um arquivo em `prisma/sql`, só aditivo e idempotente, roda depois dos dois do F10:
  `2027-05-22_conciliacao_automacoes.sql` (a tabela `conciliacao_automacoes`, por empresa). Nada existente muda.
- **Pesquisar lançamento** (o "Buscar lançamento" do Conta Azul, no lado sem par) e **Pesquisar outro** (no
  lançamento encontrado) abrem a janela do Conta Azul. No Frivo é "Pesquisar" no lugar de "Buscar", pelo
  glossário. A janela tem a linha do banco em cima, o período de 3 dias antes e depois, Pesquisar, a lista com Recebido/Pago ou
  vencimento, Descrição, Conta ("(Em branco)" na conta sem conta), Situação e Valor, e embaixo Valor do lançamento
  bancário, Valor selecionado e Diferença. Dá para marcar mais de um; o Conciliar só libera com a diferença zerada
  e concilia ali mesmo (as contas em aberto ganham a baixa, como no F10). "Mais filtros" e "Novo" da janela ficam
  de fora.
- **Sugestão:** o Novo lançamento já vem com a descrição, a categoria, o cliente ou fornecedor e o centro de custo
  da automação que casa (a de texto mais comprido ganha); sem automação, com a categoria da última conciliação da
  mesma descrição do banco (sem os números: data, id do Pix). Aparece "Sugerida pela automação" ou "Sugerida pela
  última conciliação…" embaixo da categoria. Nada é lançado sozinho.
- **Automações** é a segunda aba de Configurar conciliação: Tipo, "Quando a descrição do banco contiver",
  Descrição, Categoria, Cliente ou Fornecedor, Centro de custo e Ativa; criar, editar e excluir. Vale para todas
  as contas da empresa.
- **Barra de lote:** a caixa de cada linha e "Selecionar lançamentos" (todas as da tela), com Conciliar (os que têm
  lançamento encontrado, cada um na sua vez; o que não der volta com o motivo e não segura os outros), Desvincular
  e Arquivar.
- **Desvincular** na tela de pendentes faz o que o Conta Azul faz: tira o lançamento encontrado do par (fica o Novo
  lançamento e o Pesquisar lançamento). Nada é gravado, porque o par ainda não estava conciliado.
- **Desfazer conciliação** (o desvincular do que já foi conciliado) fica no menu da linha do extrato: a linha do
  banco volta para as pendentes, a ligação fica guardada como desfeita (quem e quando) e o lançamento do Frivo fica
  como está (a baixa feita ao conciliar não se desfaz sozinha; quem quiser estorna no lançamento).
- **Extrato:** o ícone de corrente ao lado da situação do lançamento conciliado (na transferência, só do lado da
  conta que tem a linha do banco) e o filtro "Situação da conciliação" (Conciliados, Não conciliados) em Mais
  filtros.
- **Editar** da linha do banco fica de fora: não há print do Conta Azul (pergunta nova, igual ao Conta Azul quando
  vier).

## Parte 8. Menu, identidade e vocabulário

**Menu.** A ordem do Conta Azul para o que existe nos dois (pergunta 5). Entra por último, quando as telas
novas já existirem, num PR só de menu.

**Como o F12 entrou.** O Financeiro virou uma lista só, sem os grupos Recebimentos, Pagamentos, Tesouraria, Fiscal
e Pessoal:

1. Painel financeiro
2. Contas bancárias (o nome muda para "Contas financeiras" com o F9)
3. Visão de competência
4. Contas a pagar, e logo depois Despesas de campo e Pedidos de compra
5. Contas a receber, e logo depois Medições e Faturamento de contratos
6. Extrato de movimentações
7. Fluxo de caixa
8. Cadastros (recolhido): Categorias financeiras e Fornecedores
9. Notas fiscais, Dados fiscais (NFS-e) e Custo de pessoal

Os endereços e as permissões de cada item não mudaram. Cadastros fica antes dos itens só do Frivo porque, no
Conta Azul, ele fecha a lista dele.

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
merge. Os rascunhos estavam em `sql/` nesta pasta, um arquivo por PR; os feitos já estão em `prisma/sql`:

| PR | Arquivo (rascunho) | O que entra |
|---|---|---|
| F3 | `prisma/sql/2027-05-17_transferencias_contas.sql` (feito) | `transferencias_contas` (nova) |
| F9 | `prisma/sql/2027-05-20_contas_financeiras.sql` e `..._cartao.sql` (feito) | `contas_bancarias.tipo` e `modalidade` (TEXT com CHECK) e os campos do cartão |
| F10 | `prisma/sql/2027-05-21_conciliacao_bancaria.sql` e `..._conciliacao_preferencias.sql` (feito) | `extrato_importacoes`, `extrato_itens`, `conciliacoes` e `conciliacao_preferencias` (novas) |
| F11 | `prisma/sql/2027-05-22_conciliacao_automacoes.sql` (feito) | `conciliacao_automacoes` (nova) |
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
| F9 | Parte 6: lista, cadastro em passos e detalhe da conta (aba Movimentações) | F2 | Sim |
| F10 | Parte 7: importar OFX, aba Conciliações pendentes, lançamento encontrado, novo lançamento e nova transferência, Arquivar | F3, F9 | Sim |
| F11 | Parte 7: Buscar lançamento, sugestão de categoria, a barra de lote, Desvincular, e no extrato o ícone, o filtro e o desfazer | F10 | Não |
| F12 | Parte 8: menu na ordem do Conta Azul | F2, F4, F8 | Não |

F1 a F4 não dependem de nenhum print que falta. F9 a F11 já têm o principal; os prints que faltam (perguntas) só
acertam detalhes.
