# Fluxo de caixa, extrato, competência e contas financeiras: diagnóstico

Fase 1, só documento. O Frivo de hoje, tela por tela e campo por campo, contra o que o Conta Azul faz no
Fluxo de caixa (diário e mensal), no Extrato de movimentações, na Visão de competência e nas Contas
financeiras. Regra desta fase (Edione, 09/12): seguir o Conta Azul de perto, com a mesma ordem, os mesmos
campos, o mesmo caminho e as mesmas opções, com a identidade do Frivo. As melhorias próprias ficam para depois
do financeiro concluído. O como está em `proposta.md`.

Prints do Frivo com a empresa de demonstração (dados fictícios, `scripts/vendas/seed-demo.ts`), banco local,
master `bda6c938`. Nenhum print do Conta Azul entra aqui.

Legenda da última coluna: **Já tem** = o Frivo já resolve; **Tela** = só tela; **Banco** = precisa de coluna
ou tabela nova (sempre aditiva); **Outra** = depende de outra sessão do financeiro (Contas a receber, PR #654;
Contas a pagar, PR #661); **Fora** = não entra (motivo ao lado); **Print** = falta print do Conta Azul para
seguir de perto (`perguntas.md`).

## 1. O que o Frivo tem hoje, em uma página

| Peça | Onde | O que faz |
|---|---|---|
| Fluxo de caixa | `app/(dashboard)/financeiro/fluxo-caixa/page.tsx`, `lib/financeiro/fluxo-caixa.ts`, `lib/financeiro/fluxo-caixa-server.ts` | Um mês por vez, em duas abas. **Previsto**: contas a receber do mês pelo vencimento, contas a pagar em aberto, orçamentos a faturar e perdas, em 8 cards, um gráfico de 6 meses e a lista por semana. **Realizado**: recebimentos e pagamentos do mês pela data do dinheiro, em 3 cards e uma lista |
| Painel financeiro | `app/(dashboard)/financeiro/page.tsx`, `lib/financeiro-server.ts` | Cards do mês corrente (a receber, recebido, vencidos, a pagar, saldo previsto), gráfico Entradas × Saídas e alertas do dia |
| Contas bancárias | `app/(dashboard)/financeiro/contas-bancarias/page.tsx`, `components/cadastros/telas/contas-bancarias.tsx`, `lib/financeiro/contas-bancarias-server.ts` | Cadastro: nome, banco (lista do Banco Central), agência, conta, saldo inicial e a data dele, conta padrão, emite boleto. Saldo de cada conta e das ativas |
| Conta do dinheiro no recebimento | `conta_receber_recebimentos.conta_bancaria_id` | Cada recebimento diz em que conta caiu. O boleto do Inter cai sozinho na conta da integração |
| Conta do dinheiro no pagamento | não existe | `pagamentos_conta_pagar` guarda só o texto `banco`. Entra com a conta de pagamento do PR P0 do Contas a pagar (#661) |
| Transferência entre contas | não existe | |
| Extrato de movimentações | não existe | O mais perto é a aba Realizado do fluxo de caixa |
| Conciliação bancária | não existe | "Conciliação" no código é a conferência da nota de compra com o pedido (Estoque). A varredura já registrou (`docs/varredura/financeiro-portais-relatorios.md`) |
| Importar extrato do banco (OFX) | não existe | A integração do Inter só pede os escopos de boleto e webhook (`lib/inter-api.ts`), não o de extrato |
| Data de competência | não existe | `ref_ano`/`ref_mes` existem só na previsão de contrato (receber) e na repetição (pagar). Entra com o PR 1 do receber e o P1 do pagar |
| Visão de competência | não existe | |

### Caixa e competência, hoje

O Frivo não separa os dois regimes. Cada tela usa uma data:

| Tela | Data que usa | Regime |
|---|---|---|
| Fluxo › Previsto, cards e lista | vencimento da conta | nenhum dos dois: é "o que vence no mês" |
| Fluxo › Previsto, card "Recebido" | o que já entrou das contas que vencem no mês, **em qualquer data** | mistura: o dinheiro de novembro de uma conta que vence em dezembro aparece em dezembro |
| Fluxo › Realizado | data de cada recebimento e pagamento | caixa |
| Painel › "Recebido este mês" | data do recebimento | caixa |
| Painel › "A receber este mês" | vencimento | nenhum dos dois |
| Contas bancárias › saldo | data do recebimento, só entradas | caixa, pela metade |

No Conta Azul a regra é uma por tela: o **Fluxo de caixa** e o **Extrato** são caixa (data do pagamento e do
recebimento; o que ainda não foi pago, pela data prevista); a **Visão de competência** é competência (a data em
que a receita ou despesa aconteceu, sem olhar quando o dinheiro entra).

## 2. O menu Financeiro

![Menu Financeiro](prints/antes-menu-financeiro-1366.png)

O Conta Azul põe tudo numa lista só, por tarefa: Extrato da Conta PJ, Outras contas, Visão de competência,
Contas a pagar, DDA, Contas a receber, Inadimplentes, Extrato de movimentações, Fluxo de caixa, Histórico e
Cadastros (recolhido). A estrela ao lado do item fixa o item nos favoritos. O Frivo agrupa: Visão geral
(Painel financeiro, Fluxo de caixa), Recebimentos, Pagamentos, Tesouraria (Contas bancárias), Fiscal e Pessoal.

| Item do Conta Azul | Frivo hoje | |
|---|---|---|
| Extrato da Conta PJ | Não existe | Fora: é a conta digital do próprio Conta Azul |
| Outras contas (contas financeiras) | Tesouraria › Contas bancárias | Já tem, diferente (seção 6; nome e lugar: pergunta 5) |
| Visão de competência | Não existe | Tela + Outra (competência) |
| Contas a pagar, Contas a receber | Pagamentos › / Recebimentos › | Já tem |
| DDA | Não existe | Fora desta sessão (é do Contas a pagar e depende do banco) |
| Inadimplentes | Não existe | Fica para depois (resposta 8 do receber) |
| Extrato de movimentações | Não existe | Tela + Banco |
| Fluxo de caixa | Visão geral › Fluxo de caixa | Já tem, diferente (seções 3 e 4) |
| Histórico | Só por conta, na gaveta | Fora (mesmo motivo do receber) |
| Favoritos (estrela) | Não existe no menu | Fora: é do menu inteiro, não do financeiro. Fica escrito |
| (não tem) | Painel financeiro, Medições, Faturamento de contratos, Despesas de campo, Fornecedores, Notas fiscais, Dados fiscais, Custo de pessoal | O Frivo a mais: ficam (pergunta 5) |

## 3. Fluxo de caixa diário

| Previsto, 1366 | Previsto, 390 |
|---|---|
| ![Fluxo, Previsto](prints/antes-fluxo-previsto-1366.png) | <img width="240" src="prints/antes-fluxo-previsto-390.png"> |

| Realizado, 1366 | Realizado, 390 |
|---|---|
| ![Fluxo, Realizado](prints/antes-fluxo-realizado-1366.png) | <img width="240" src="prints/antes-fluxo-realizado-390.png"> |

O Conta Azul abre o Fluxo de caixa no **diário**: um mês, dia a dia, com o saldo de cada dia. Até hoje mostra o
que entrou e saiu de verdade; de hoje em diante, o que está previsto, em cinza, e o saldo segue projetado até o
fim do mês. O Frivo não tem visão por dia nem saldo: tem o mês em cards, separado em duas abas.

### 3.1 Topo e filtros

| O que o Conta Azul tem | Frivo hoje | Falta | |
|---|---|---|---|
| "Acessar relatório avançado ▾" com "Análise por categorias" | Não existe | O botão, com o relatório (Parte 4) | Tela + Print |
| "Exportar ▾" | Não existe | O botão (opções: print pendente) | Tela + Print |
| Ajuda rápida (link para o tutorial deles) | ⓘ com texto longo no título e no período | Fora: texto de ajuda deles. O ⓘ do Frivo sai (seção 9) | Fora |
| Mês com setas e seletor | `FluxoPeriodo`: setas e mês | Nada | Já tem |
| Diário \| Mensal | Abas Previsto \| Realizado | Diário \| Mensal; Previsto e Realizado viram as duas formas de ler cada um | Tela |
| Filtrar por conta (busca, "Selecionar todas", "(Em branco)", cada conta, Aplicar) | Não existe | O filtro. "(Em branco)" é o movimento sem conta: no Frivo, todo pagamento de hoje e os recebimentos antigos | Tela + Outra (P0) |
| Tela vazia com "Gerar relatório", "Novo registro ▾" e dica de categorias | Não tem tela vazia própria | O Frivo calcula na hora, sem "Gerar relatório". Vazio: uma linha e o "Nova ▾" | Tela |

### 3.2 Gráfico

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Uma barra por dia do mês: recebimentos e transferências de entrada para cima, pagamentos e transferências de saída para baixo | Barras por mês, 6 meses: previsto, recebido e a faturar. Sem saídas, sem eixo de valores | Tela |
| Linha do saldo no fim de cada dia, no mesmo eixo | Não existe | Tela |
| Eixo de valores (em mil) e dias no eixo de baixo | Sem eixo; valor só no `title` da barra | Tela |
| Legenda embaixo: Recebimentos, Pagamentos, Transferências de entrada, Transferências de saída, Saldo | Previsto, Recebido, A faturar | Tela |

A varredura já pedia eixo e saídas (PROP-FN4).

### 3.3 Tabela por dia

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Uma linha por dia do mês, inclusive os dias sem movimento | Lista por semana (Previsto) ou por movimento (Realizado) | Tela |
| Colunas: Data, Recebimentos, Pagamentos, Transferências (entrada), Transferências (saída), Saldo final | Nome, número, vencimento, situação e valor de cada conta | Tela |
| O dia de hoje em negrito; os dias seguintes em cinza (previsto) | Não existe | Tela |
| Saldo final do dia: o do dia anterior mais as entradas menos as saídas; o primeiro dia parte do saldo das contas no fim do mês anterior | Não existe: o Frivo não tem saldo do dia. O saldo de conta existe, mas só soma entradas (seção 6) | Tela + Outra (P0) |
| Transferências: com todas as contas, a entrada e a saída aparecem iguais e se anulam; com uma conta, só o lado dela | Não existe transferência | Banco |

### 3.4 O que o Frivo tem no fluxo e o Conta Azul não

| Peça do Frivo | Onde vai |
|---|---|
| Card e barra "A faturar (orçamentos aprovados)" e a lista "A faturar em …" | Ainda não é conta. Pergunta 3 |
| Card "Perdas do mês" | Pergunta 3 |
| Card "Saldo previsto" (a receber + atrasado + a faturar − a pagar) | O saldo projetado do diário passa a ser o número. Pergunta 3 |
| Selo de situação de cada conta (A vencer, Vencido 3 dias) | Fica no Extrato, que é onde a conta aparece (seção 5) |

### 3.5 Achados de regra

1. **O card "Recebido" do Previsto não é do mês.** Soma o que entrou das contas que vencem no mês, em qualquer
   data. A mesma conta pode estar em "Recebido" de dezembro com o dinheiro de novembro.
2. **Vencida em aberto.** No Previsto entra em "Atrasado" do mês do vencimento e some do mês seguinte. No
   diário do Conta Azul não dá para ver pelo print onde ela entra (pergunta 1).
3. **Duas regras de "recebido".** O Realizado tira o recebimento de conta cancelada ou excluída e soma a
   recebida antiga (sem linha de recebimento); o saldo da conta bancária faz o contrário nos dois casos
   (seção 6). O mesmo dinheiro dá dois números.
4. **No celular** a lista por semana empurra os números para baixo da dobra; a tabela por dia precisa de um
   formato de cartão (seção 9).

## 4. Fluxo de caixa mensal

O Conta Azul tem o mensal em Relatórios, com o mesmo par Diário \| Mensal no topo.

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Ano (seletor) | Mês | Tela |
| Filtrar por conta | Não existe | Tela |
| "Previsto e Realizado" ▾ (Previsto e Realizado, Previsto, Realizado) e o botão "Filtrar relatório" | Abas Previsto \| Realizado | Tela |
| Exportar | Não existe | Tela + Print |
| Gráfico de 12 meses: recebimentos previstos e realizados (verde claro e verde), pagamentos previstos e realizados (rosa e vermelho, para baixo), linhas de saldo previsto e saldo realizado | 6 meses, sem pagamentos | Tela |
| "Expandir/Recolher ▾" | Não existe | Tela |
| Tabela por **categoria**, com cada mês em duas colunas, Previsto e Realizado, e rolagem lateral | Não existe | Tela + Outra (PR 2 do receber) |
| Linhas: Saldo do mês anterior; Total de recebimentos e, dentro, os grupos do plano de receitas (abrem as categorias); Saldo inicial; Total de pagamentos e os grupos de despesas | Não existe. O Frivo não tem grupos de categoria nem tipo (receita × despesa) | Outra (PR 2 do receber) |
| Barra verde à esquerda do bloco de recebimentos e vermelha no de pagamentos | Não existe. O padrão visual do Frivo proíbe a faixa colorida à esquerda, com exceções registradas | Pergunta 3 do pagar decide a mesma coisa para a lista; a resposta vale aqui |
| "Saldo inicial" como linha do bloco de recebimentos: o saldo com que cada conta foi cadastrada, no mês da data dele | É campo do cadastro da conta (`saldo_inicial`, `saldo_inicial_em`) | Tela: a linha vem do cadastro, sem lançamento novo |
| O fim da tabela (resultado, saldo final) | | Print |

## 5. Extrato de movimentações

O Conta Azul junta numa lista só, pela data, tudo o que entra e sai: receitas e despesas, em aberto e
quitadas, e transferências, com o saldo correndo linha a linha. É a tela do dia a dia do financeiro. O Frivo
não tem: receitas ficam em Contas a receber, despesas em Contas a pagar, e só a aba Realizado do fluxo junta as
duas, sem o que está em aberto, sem saldo e sem filtro.

### 5.1 Topo

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| **Nova ▾**: Receita (Alt+R), Despesa (Alt+D), Transferência (Alt+T) | "Nova conta" em cada lista; transferência não existe | Tela + Banco (transferência) |
| **Relatórios ▾**: Fluxo de caixa mensal, Relatórios financeiros | Não existe | Tela (relatórios financeiros: outra sessão) |
| Exportar, Imprimir | Só o CSV em cada lista | Tela |
| **Importar ▾** ("importe várias receitas ou despesas de uma vez") | Não existe | Print (opções) |

### 5.2 Filtros e totais

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Período ‹ mês › | Não existe nesta tela; `BarraPeriodo` existe nas listas | Tela |
| Pesquisar no período selecionado | Não existe aqui | Tela |
| Conta: "Selecionar todas" ou algumas | Não existe | Tela + Outra (P0) |
| Mais filtros: Baixa, Categoria, Centro de custo, Cliente/Fornecedor, Forma de pagamento, Origem do lançamento, Previsão de pagamento/recebimento, … (rola), Recorrência, Situação, Situação do agendamento, Situação da conciliação, Tipo, Valor em aberto, Valor pago/recebido | Não existe aqui. Os filtros de cada lista cobrem parte | Tela + Print (o meio da lista) |
| Limpar filtros | | Tela |
| Faixa de totais: Receitas em aberto, Receitas realizadas, Despesas em aberto, Despesas realizadas, Total do período (ⓘ). O total é a soma das quatro com sinal | Não existe | Tela |

### 5.3 A lista

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| "N registro(s) selecionado(s)" e "Ações em lote ▾" em cima da tabela | Não existe aqui | Tela |
| "Pagar pelo CA de Bolso" | | Fora: é do banco do Conta Azul |
| Colunas: Data (ordena), Resumo do lançamento (ⓘ), Situação, Valor (despesa em vermelho, com sinal), Saldo (ⓘ) | Não existe | Tela |
| Resumo: descrição em cima; etiqueta da categoria e cliente ou fornecedor embaixo | A mesma célula está nas propostas do receber e do pagar | Outra (peça comum da lista, PR 6 do receber) |
| Situação: "Pago" e "Recebido" com o visto | O Frivo tem os selos de situação das duas listas | Já tem |
| Ícones no fim da linha: conciliada e comprovante | Não existe | Banco (conciliação) |
| **Personalizar colunas** pelo ⊕ no cabeçalho: "5/14 colunas selecionadas", com arrastar para ordenar | O botão "Colunas" das listas, sem ordenar | Tela + Print (as 14) |
| Saldo linha a linha | Não existe | Tela |

### 5.4 Ações da linha e em lote

| O que o Conta Azul faz | Frivo hoje | |
|---|---|---|
| Linha: Editar lançamento | Editar, em cada lista | Já tem (abre o da receita ou o da despesa) |
| Linha: Desfazer conciliação | Não existe | Banco (conciliação) |
| Linha: Ver comprovante | O pagamento guarda o comprovante; o recebimento não | Tela |
| Linha: Ver detalhes do lançamento | Gaveta da conta a receber, ficha da conta a pagar | Já tem |
| Linha: Clonar lançamento | Não existe | Tela |
| Linha: Excluir lançamento | Excluir, em cada lista | Já tem |
| Lote: Definir como quitado, Definir como em aberto | "Dar como recebido" e "Dar como pago"; o desfazer só na linha | Outra (lote comum, PR 7 do receber e P7 do pagar) |
| Lote: Marcar e Desmarcar como agendado | Não existe | Outra (pergunta 5 do pagar) |
| Lote: Alterar data prevista | Não existe | Outra (previsão: PR 6 do receber, P6 do pagar) |
| Lote: Alterar conta | Não existe | Outra (P0 e lote comum) |

## 6. Contas financeiras (no Frivo, Contas bancárias)

| Lista, 1366 | Lista, 390 |
|---|---|
| ![Contas bancárias](prints/antes-contas-bancarias-1366.png) | <img width="240" src="prints/antes-contas-bancarias-390.png"> |

| Gaveta, 1366 | Gaveta, 390 |
|---|---|
| ![Gaveta da conta](prints/antes-conta-bancaria-gaveta-1366.png) | <img width="240" src="prints/antes-conta-bancaria-gaveta-390.png"> |

No Conta Azul, Contas financeiras (menu "Outras contas") tem quatro telas: a lista, o cadastro em três passos,
o detalhe da conta e, dentro do detalhe, a conciliação lado a lado.

### 6.1 Lista

Topo: **Nova conta financeira** (botão principal) e **Configurar conciliação**. Embaixo, a busca "Pesquise pelo
nome da conta". A tabela, uma linha por conta:

| Coluna do Conta Azul | Frivo hoje | |
|---|---|---|
| Banco (logotipo do banco, ordenável) | Nome do banco em texto | Diferente: o Frivo não tem logotipos. Fica o nome curto do banco |
| Nome da conta (ordenável), com a situação da busca automática embaixo ("Automação ativa: Open Finance", "Automação de extrato disponível", "Automação indisponível") | Nome, e o selo "Padrão" | Já tem o nome. A situação da automação fica de fora (é do Open Finance, pergunta 4) |
| Tipo de conta (Corrente, Cartão de crédito, Dinheiro, Investimento…) | Não existe | Banco |
| Conciliações (ordenável): "N pendências" em amarelo, "Sem pendências" em verde, vazio onde não há extrato | Não existe | Banco (Parte 7) |
| Extrato bancário: "Importar" (e "Automatizar" onde o banco permite) | Não existe | Tela + Banco (Parte 7). "Automatizar" fica de fora |
| Editar, Excluir | Editar pelo clique na linha; Excluir só sem movimento, senão Inativar | Já tem. Ver a regra de Excluir na proposta |
| (não tem) Saldo | Saldo de hoje de cada conta e o total das ativas | O Frivo a mais (pergunta 7) |

A lista do Conta Azul não mostra saldo. O saldo de cada conta aparece no detalhe ("Saldo atual").

### 6.2 Cadastro (Nova conta financeira)

Janela "Cadastrar conta financeira" com três passos, um abaixo do outro. O passo feito fecha e mostra
"Editar"; Salvar só acende no fim.

1. **Escolha o tipo de conta.** Três em destaque: Conta corrente, Conta Caixinha, Cartão de crédito. Em "Outras
   opções": Investimento, Conta poupança, Conta recebimento, Aplicação automática, Outras contas. Cada tipo tem
   um ícone e uma frase de ajuda. Botão Continuar.
2. **Preencha os dados** (conta corrente): Banco\*, Agência (sem dígito)\*, Conta (com dígito)\*, Nome da conta\*,
   Modalidade da conta\* (Conta empresarial PJ ou Conta pessoal PF) e a caixa "Use esta conta como padrão ao
   criar receitas e despesas". Botão Continuar.
3. **Defina a forma de cadastro**\*: fechado no print. Pelo nome, é onde se escolhe entre busca automática e
   manual, e onde deve estar o saldo inicial (o passo 2 não tem saldo).

| Campo do Conta Azul | Frivo hoje | |
|---|---|---|
| Tipo de conta (8 tipos) | Não existe: toda conta é bancária | Banco (F9) |
| Banco\* | Banco, opcional, da lista do Banco Central | Já tem (passa a obrigatório para conta corrente) |
| Agência (sem dígito)\* | Agência, opcional | Já tem (idem) |
| Conta (com dígito)\* | "Conta com dígito", opcional | Já tem (idem) |
| Nome da conta\* | Nome\* | Já tem |
| Modalidade da conta\* (PJ, PF) | Não existe | Banco (F9) |
| Usar como padrão ao criar receitas e despesas | "Conta padrão" (hoje vale para as cobranças) | Já tem. Com o P0 do pagar, vale também para despesa |
| Forma de cadastro, saldo inicial | Saldo inicial e data, opcionais | Já tem os campos. O passo 3 aberto: Print |
| Campos dos outros tipos (Caixinha, cartão…) | Não existe | Print |
| (não tem) | Emite boleto (Inter) | O Frivo a mais: fica, depois de criada a conta |

### 6.3 Detalhe da conta

Título "Contas financeiras - (nome da conta)". Na faixa de cima: o seletor de conta (troca de conta sem
voltar à lista), **Ações da conta ▾**, **Análise por categorias** e o mês (‹ Dezembro de 2026 ›). Embaixo, à
esquerda, "Data da última atualização" e "Data do último lançamento importado" (com um aviso de que a busca
automática pode levar até 48 horas); à direita, **Saldo atual** e **Valor pendente de conciliação**.

Duas abas: **Conciliações pendentes** (a primeira, aberta) e **Movimentações**.

| Peça | Frivo hoje | |
|---|---|---|
| Detalhe da conta | Gaveta de edição; não há tela da conta | Tela (F9) |
| Seletor de conta, mês | Não existe | Tela |
| Ações da conta ▾ | Não existe | Print (o menu aberto) |
| Análise por categorias | Não existe | Parte 4.3, Print |
| Data da última importação e do último lançamento importado | Não existe | Banco (Parte 7): sai das importações |
| Saldo atual | Saldo de hoje na lista | Já tem o número (Parte 1) |
| Valor pendente de conciliação | Não existe | Parte 7: soma das linhas do banco pendentes |
| Aba Movimentações | Não existe | Tela: o extrato filtrado na conta (Parte 2). Print da aba aberta |

### 6.4 Conciliação lado a lado

Na aba Conciliações pendentes:

- um aviso quando sobrou linha sem conciliar em mês anterior ("Existem N lançamentos bancários que não foram
  conciliados em (mês)"), com o botão "Ver conciliações pendentes";
- a busca "Pesquise o lançamento bancário" (descrição ou valor), "Limpar filtros" e, à direita, "Ver lançamentos
  arquivados";
- três contadores que também filtram: Todos, Recebimentos, Pagamentos;
- a barra de lote: Selecionar lançamentos ▾, Conciliar, Editar, Desvincular, Arquivar (acendem com seleção) e
  Ordenar ▾;
- duas colunas: **Lançamentos do banco** à esquerda e **Lançamentos da Conta Azul** à direita, com o botão
  **Conciliar** no meio de cada par.

O cartão do banco: caixa de seleção, data e dia da semana, valor (verde entrada, vermelho saída), descrição do
banco, Cliente e CPF ("Informação não recebida" quando o banco não manda), a origem ("Integração bancária") e o
botão Arquivar.

O cartão da direita: duas abas, **Novo lançamento** e **Nova transferência**, e o link **Buscar lançamento**. No
Novo lançamento: Descrição\* (vem a do banco), Categoria\*, Fornecedor (saída) ou Cliente (entrada) e Centro de
custo. Descrição e Categoria vêm preenchidas com um ícone de sugestão. Embaixo, "Repetir lançamento" e
"Completar informações".

| Peça | Frivo hoje | |
|---|---|---|
| Linhas do extrato do banco | Não existe | Banco (F10) |
| Conciliar uma linha com um lançamento | Não existe. O mais perto: o boleto do Inter, que já dá baixa na conta certa | Banco (F10) |
| Novo lançamento a partir da linha do banco | Não existe | Tela: a mesma Nova receita e Nova despesa (PRs do receber e do pagar) |
| Nova transferência a partir da linha | Não existe | Parte 3 |
| Buscar lançamento | Não existe | Tela |
| Sugestão de descrição e categoria | Não existe | Tela: pela última conciliação da mesma descrição |
| Arquivar, Ver lançamentos arquivados | Não existe | Banco (situação ARQUIVADO) |
| Desvincular | Não existe | Banco (desfazer, com quem e quando) |
| Editar (linha do banco) | Não existe | Print: o que dá para editar |
| Repetir lançamento, Completar informações | Repetir existe no pagar; formulário completo existe | Outra (receber e pagar) |
| Cliente e CPF de quem pagou | Não existe | Fora: o arquivo OFX não traz; só a busca automática |
| Como fica o cartão da direita quando o Conta Azul acha o lançamento sozinho | | Print |
| Configurar conciliação (botão da lista) | | Print |

### 6.5 O saldo das contas no Frivo de hoje

| Peça | Frivo hoje | |
|---|---|---|
| Saldo de hoje | **Só soma entradas.** Pagamentos não saem do saldo; a tela avisa ("contas a pagar não guardam a conta de saída") | Outra (P0) + Tela |
| Saldo sem saldo inicial | Sem data de saldo inicial, o saldo é a soma de todos os recebimentos desde sempre (na demonstração, R$ 144.510,00 numa conta que nunca pagou nada) | Tela: o mesmo cálculo do fluxo |
| Saldo de conta cancelada | Conta o recebimento de conta a receber cancelada ou excluída, e não conta a recebida antiga sem linha de recebimento. O Realizado faz o contrário | Tela: uma regra só (proposta, Parte 1) |
| Transferência entre contas | Não existe | Banco (Parte 3) |

## 7. Visão de competência

O Conta Azul lista os **lançamentos** (a venda ou a despesa inteira, não cada parcela) pela data de
competência: o mês em que a receita ou a despesa aconteceu, sem olhar quando o dinheiro entra.

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Topo: Nova ▾, Relatórios ▾, Importar ▾, Exportar, Imprimir | | Tela (os mesmos do Extrato) |
| Competência ‹ mês ›, Pesquisar no período, Mais filtros | | Tela + Print (Mais filtros) |
| Totais: Receitas, Despesas (com sinal), Total do período (ⓘ) | | Tela |
| "N registro(s) selecionado(s)", "Editar lançamento(s)", "Excluir lançamento(s)" | | Tela + Print |
| Colunas: Competência (ordena), Origem do lançamento (ⓘ, ordena: Venda, Lançamento financeiro…), Resumo do lançamento (com o ícone de repetição na venda recorrente), Cond. pagto (1x, 3x), Valor (ordena), comprovante, Ações | | Tela |
| Rodapé: "Totais do período" com as datas, "Lançamentos selecionados (R$)" e "Valor total do período (R$)" | O painel de totais das listas é parecido | Tela |
| Paginação: registros por página, páginas numeradas, "Mostrando 1 – 10 de N registros", "Ir para página" | As listas do Frivo têm "por página" e setas | Tela |
| Ao rolar, o topo fica preso com a busca, o mês, "Voltar ao topo" e a página | Não existe | Tela |
| Data de competência | **Não existe**. `ref_ano`/`ref_mes` na previsão de contrato e na repetição do pagar | Outra (PR 1 do receber, P1 do pagar) |
| Lançamento com parcelas | Receber tem o lançamento (`lancamento_id`) e as parcelas; pagar ganha no P1 | Outra |

## 8. Transferência entre contas

O Conta Azul abre uma gaveta "Nova transferência entre contas": conta de origem, conta de destino, descrição,
data da transferência (hoje, já preenchida), valor e anexar arquivos; Cancelar e Salvar no rodapé. Em cima, o
saldo disponível da conta digital deles (fora). O que está abaixo do anexo não aparece no print.

No Frivo não existe. Hoje, quem passa dinheiro de uma conta para outra não tem onde registrar; a saída de uma e a
entrada na outra não aparecem em lugar nenhum, e o saldo das duas fica errado.

## 9. Padrão visual e vocabulário

| Achado | Onde |
|---|---|
| Ícone decorativo ao lado do título (gráfico subindo) | Fluxo de caixa, Painel financeiro |
| ⓘ com parágrafo inteiro no título, no período e em quatro cards | Fluxo de caixa |
| Oito cards de cores diferentes; dois repetem o mesmo número ("Previsto no mês" e "A receber" iguais quando nada foi recebido) | Fluxo › Previsto |
| Título com travessão e rótulo longo: "Previsto vs. Recebido vs. A faturar — últimos 6 meses", "A faturar (orçamentos aprovados)" | Fluxo › Previsto |
| No celular, a primeira tela é título, período, abas e cards; a primeira conta aparece só depois de três rolagens | Fluxo › Previsto, 390 |
| Aviso permanente "Os pagamentos ainda não saem do saldo" | Contas bancárias |
| "Saldo hoje: … (saldo inicial mais o que entrou)": a fórmula escrita na tela | Gaveta da conta |
| Nomes: "Entradas e saídas", "Movimentos", "Previsto", "Realizado", "Saldo do período", "Saldo previsto" | Fluxo. O Conta Azul usa Recebimentos, Pagamentos, Transferências, Saldo final, Previsto e Realizado |

## 10. O que o Frivo já tem a mais

Boleto do Inter que cai sozinho na conta certa (o mais perto de uma conciliação automática que o Frivo tem),
origem com link em cada conta (contrato, medição, OS, orçamento, nota de compra, despesa de campo, veículo,
comissão), orçamentos aprovados a faturar, perdas, renegociação, estorno com histórico e o Painel financeiro.
A proposta não tira nada disso; onde cada peça fica está na pergunta 3.
