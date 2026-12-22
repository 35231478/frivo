# Auditoria de padrão Conta Azul (22/12)

O pedido do Edione: achar o que **já foi feito** diferente do Conta Azul (CA) e corrigir. A referência são os 20 prints do
CA enviados no dia 22/12. Ficam só de referência, fora do repositório e do PR. O que o Frivo tem a mais e é útil continua,
encaixado no desenho do CA, sem copiar cor, logo nem marca.

## Como foi feita

- Um print de cada tela pronta do Frivo em 1440, na demonstração (servidor local, dados fictícios):
  `node docs/financeiro/auditoria-prints.mjs olhar 1440 todas <pasta fora do repositório>`.
- Cada print foi comparado com o do CA, ponto a ponto: o topo e os botões, os filtros, os cartões de total, as colunas e a
  ordem delas, as ações da linha e as em lote, o formulário, o detalhe, o rodapé e o que cada clique faz.
- Os prints de antes e depois de cada correção estão em `docs/financeiro/prints/auditoria/`
  (`node docs/financeiro/auditoria-prints.mjs <antes|depois> 1440,390 <telas>`).

**Gravidade.** *Alta*: muda o que a pessoa faz ou acha, como um botão que falta ou um clique que leva a outro lugar.
*Média*: o mesmo trabalho com outro desenho, como cartões em vez de faixa ou ⋮ em vez de "Ações ▾". *Baixa*: detalhe
visual.

**Proposital.** *Sim*: o Frivo decidiu diferente, e a decisão está escrita. *Não*: ficou diferente sem decisão e é para
igualar. *Do Frivo*: algo que só o Frivo tem e fica.

## Diferenças que valem para várias telas

| # | Diferença | Gravidade | Proposital | Situação |
|---|---|---|---|---|
| G1 | **Botões do topo.** No CA ficam à esquerda, numa faixa embaixo do título. No Frivo ficam à direita, na linha do título | Baixa | Sim: é o topo padrão do Frivo, da sessão Padronizar topos | Fica. Enviado à Padronizar topos para registrar |
| G2 | **"Filtros" ou "Mais filtros".** O CA usa sempre "Mais filtros". O financeiro do Frivo também, mas as listas do operacional (Orçamentos, Contratos, Clientes, Estoque) usam "Filtros" | Baixa | Não | Texto: enviado à Padronizar topos |
| G3 | **Faixa de resumo.** O CA tem uma faixa só, sem ícones, com o rótulo em "(R$)" e o valor colorido, em todas as listas (Extrato, Competência, Notas, Orçamentos, Contratos, Clientes, Produtos, Estoque, Centros de custo). O Frivo tinha a faixa no Contas a receber, no Contas a pagar e em Contratos, e cartões com ícones no Extrato, na Competência e nas Notas fiscais. Clientes, Estoque e Centros de custo não têm faixa (Centros e Categorias usam abas Ativos, Inativos e Todos) | Média | Não | **Corrigido** no Extrato e na Competência (PR do financeiro). Notas, Clientes e Estoque: enviados às sessões donas |
| G4 | **Ações da linha.** O CA usa um botão "Ações ▾" em toda linha de lista. O Frivo usa ⋮ nas listas do financeiro e nas Notas, e ícones na linha nos cadastros (Clientes, Centros de custo, Contas financeiras, Fornecedores) | Média | ⋮: não. As propostas do Extrato e do Contas a receber já pediam o menu do CA. Ícones nos cadastros: sim, é a regra "ícones na linha" (`docs/padronizacao-leva4a.md`) | **Corrigido** no Contas a receber, no Contas a pagar, no Extrato e na Competência. O `MenuAcoes` ganhou o `AcoesComBotao`: a lista que liga muda, e o resto segue com o ⋮. Nos cartões do celular fica o ⋮. Os ícones dos cadastros ficam |
| G5 | **Barra da seleção.** No CA, "0 registro(s) selecionado(s)" e as ações em lote ficam sempre à vista no topo da tabela, apagadas sem nada marcado. O Frivo tinha isso no Contas a receber e no Contas a pagar. No Extrato e na Competência a barra só aparecia flutuando embaixo, depois de marcar | Média | Não | **Corrigido** no Extrato e na Competência. No celular a barra segue flutuando embaixo |
| G6 | **Largura.** As listas do CA ocupam a tela até o limite dele (1606 px, a regra `lib/layout/largura-conteudo`). Categorias, Centros de custo, Contas financeiras, o Painel do financeiro e os formulários de receita e de despesa tinham um limite próprio, mais estreito (1024 a 1152 px) | Média | Não | **Corrigido**: seguem a regra do financeiro, sem esticar além do CA |
| G7 | **Caminho no topo.** "Notas-fiscais" (com hífen) e "Competencia" (sem acento) | Baixa | Não | **Corrigido** em `components/layout/header.tsx`: Visão de competência e Notas fiscais (as mesmas linhas do #1260, da guardiã da linguagem) e mais 13 pastas que viravam texto cru (Notas recebidas, Numeração, Orçamento, Admissão, WhatsApp e outras). Um teste passa por todas as pastas do painel com hífen e falha se alguma aparecer crua |
| G8 | **Vencido na linha.** O CA marca a conta vencida com uma barra vermelha na borda esquerda da linha e deixa a situação ("Em aberto", "Pago parcial"). O Frivo pinta a linha inteira de rosa e troca a situação por "Vencido N dias" | Média | A conferir: o "Vencido N dias" foi pedido (alertas do receber) | Enviado à Paridade financeira (alertas do receber) |

## Por tela

### Contas a receber (`/financeiro/contas-receber`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Nova receita ▾, Relatórios ▾, Importar ▾, Exportar, Imprimir | Os mesmos, na mesma ordem, e Faturar o mês | — | Faturar o mês é do Frivo | Igual |
| Filtros | Vencimento, Pesquisar, Conta, Mais filtros, Limpar filtros | Iguais | — | — | Igual |
| Faixa | Vencidos, Vencem hoje, A vencer, Recebidos, Total do período | Igual | — | — | Igual |
| Lote | "0 registro(s) selecionado(s)", Renegociar, Ações em lote ▾ | Igual | — | — | Igual |
| Colunas | Vencimento, Recebimento, Resumo, Total, A receber, Situação, Forma de recebimento | Iguais, na mesma ordem | — | — | Igual |
| Ações da linha | Ícones de anexo e "Ações ▾" | ⋮ | Média | Não | **Corrigido** (G4) |
| Vencida | Barra vermelha à esquerda | Linha rosa e "Vencido N dias" | Média | A conferir | G8 |
| Abas | — | Todas as contas e Faturas | — | Do Frivo | Fica |

### Contas a pagar (`/financeiro/contas-pagar`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Nova despesa ▾, Relatórios ▾, Importar ▾, Exportar, Imprimir | Os mesmos | — | — | Igual |
| Lote | "0 registro(s)…", Pagar pelo CA de Bolso, Ações em lote ▾ | "0 registros…" e Ações em lote | — | O pagamento pelo banco do CA não se aplica | Igual |
| Ações da linha | "Ações ▾" | ⋮ | Média | Não | **Corrigido** (G4) |
| Vencida | Barra vermelha à esquerda, situação "Pago parcial" | Linha rosa e "Vencido N dias" | Média | A conferir | G8 |

### Extrato de movimentações (`/financeiro/extrato`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Nova ▾, Relatórios ▾, Exportar, Imprimir, Importar ▾ | Iguais, na mesma ordem | — | — | Igual |
| Filtros | Período, Pesquisar, Conta, Mais filtros | Iguais | — | — | Igual |
| Faixa | Receitas em aberto, Receitas realizadas, Despesas em aberto, Despesas realizadas, Total do período, numa faixa | Cinco cartões com ícone e "R$" no valor | Média | Não | **Corrigido** (G3). O Total do período fica marcado sem filtro e, clicado, tira o filtro |
| Lote | "0 registro(s) selecionado(s)" e Ações em lote ▾ sempre à vista | Barra flutuante embaixo, só com algo marcado | Média | Não | **Corrigido** (G5) |
| Colunas | Data, Resumo, Situação, Valor, Saldo | Iguais | — | — | Igual |
| Ações da linha | "Ações ▾" | ⋮ | Média | Não | **Corrigido** (G4) |
| O resto | — | — | — | — | Os cliques foram conferidos na varredura de 11/12 (`docs/financeiro/varredura-fluxo-extrato.md`) |

### Fluxo de caixa diário (`/financeiro/fluxo-caixa`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Acessar relatório avançado ▾, Exportar ▾ | Iguais | — | — | Igual |
| Filtros | Mês, Diário e Mensal, Conta, numa linha | Diário e Mensal, Mês, Conta | Baixa | Não | Fica anotado. A ordem não muda o uso |
| Gráfico | Barras de recebimentos, pagamentos e transferências, e a linha do saldo | Igual, nas cores do Frivo | — | Cores do Frivo | Igual |
| Tabela | Data, Recebimentos, Pagamentos, Transferências (entrada), Transferências (saída), Saldo final, com 0,00 nos dias sem movimento | Iguais. O dia sem movimento fica em branco | Baixa | Sim: limpeza visual (despoluição) | Fica |
| Cliques | — | — | — | — | Conferidos na varredura de 11/12 |

### Visão de competência (`/financeiro/competencia`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Nova ▾, Relatórios ▾, Importar ▾, Exportar, Imprimir | Iguais | — | — | Igual |
| Faixa | Receitas, Despesas, Total do período, numa faixa e clicáveis | Três cartões com ícone, sem clique | Média | Não | **Corrigido** (G3): Receitas e Despesas filtram a lista (`?card=`), e a faixa segue somando tudo |
| Lote | "0 registro(s)…", Editar lançamento(s), Excluir lançamento(s) | Barra flutuante com Excluir | Média | Não | **Corrigido** (G5): a barra no topo, com Excluir lançamento(s). O Editar em lote fica para depois do financeiro 100% (decisão de 11/12) |
| Colunas | Competência, Origem, Resumo, Cond. pagto, Valor | Iguais | — | — | Igual |
| Ações da linha | "Ações ▾" | ⋮ | Média | Não | **Corrigido** (G4) |

### Contas financeiras (`/financeiro/contas-financeiras`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Nova conta financeira, Configurar conciliação | Só Nova conta financeira; o Configurar conciliação ficava dentro de cada conta | Baixa | Não | **Corrigido** (parte 2): Configurar conciliação no topo, a mesma janela (Preferências e Automações) |
| Cartões | Nenhum | Todas as contas, Em bancos, Em caixinha, Cartões de crédito | — | Do Frivo | Fica |
| Colunas | Banco, Nome da conta, Tipo, Conciliações, Extrato bancário (Importar ou Automatizar) | Banco, Nome, Tipo, Situação, Conciliações, Saldo atual; o Extrato bancário existia, escondido no "Colunas" | Média | Saldo é do Frivo. O Extrato bancário escondido: não | **Corrigido**: a coluna Extrato bancário (o Importar de cada conta) fica à vista |
| Ações da linha | Botões Editar e Excluir | Lápis, lixeira e ⋮ | Baixa | Sim: a regra "ícones na linha" do Frivo (`docs/padronizacao-leva4a.md`) | Fica |
| Largura | Até o limite do CA | 1152 px | Média | Não | **Corrigido** (G6) |

### Categorias financeiras (`/financeiro/categorias`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Cadastrar ▾, Configurar categorias padrão | Iguais | — | — | Igual |
| Abas | Categorias de receita, Categorias de despesa | As mesmas, e A classificar | — | A classificar é do Frivo | Fica |
| Situação | — | Ativas, Inativas, Todas | — | Do Frivo | Fica |
| Linha | ⊕ e lápis no grupo | ⊕ e lápis no grupo; lápis e lixeira na categoria | — | — | Igual |
| Largura | Até o limite do CA | 1024 px | Média | Não | **Corrigido** (G6) |

### Centros de custo (`/financeiro/centros-custo`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Situação | Faixa Ativos, Inativos e Todos, com os números | Abas Ativos, Inativos e Todos, com os números | Baixa | Sim: as abas são a peça do cadastro padrão, com a mesma função | Fica |
| Colunas | Código, Nome, Situação | Centro de custo, Contas a pagar | Média | Contas a pagar é do Frivo | **Corrigido** (parte 2): a coluna Situação fica à vista. Código pede coluna nova no banco: fica para quando houver SQL aditivo |
| Ações da linha | "Ações ▾": Editar, Excluir, Inativar | Lápis e Inativar | Média | Ícones: sim ("ícones na linha"). Falta o Excluir: não | **Corrigido** (parte 2): a lixeira exclui o centro que nada usa. Em uso (contas, rateios, repetições, contratos, fornecedores, notas de compra ou regras da conciliação), recusa e diz onde |
| Largura | Até o limite do CA | 1024 px | Média | Não | **Corrigido** (G6) |

### Nova receita e Nova despesa (`/financeiro/contas-receber/nova`, `/financeiro/contas-pagar/nova`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Abertura | Janela de tela cheia por cima da lista, com × | Página, com o caminho no topo | Baixa | Sim: o Frivo abre o formulário em página | Fica |
| Campos | Cliente, Competência, Descrição, Valor; Rateio, Categoria, Centro de custo, Código de referência | Os mesmos, na mesma ordem | — | — | Igual |
| Cliente | Não obrigatório | Obrigatório na receita | Média | Sim: `docs/contas-receber/proposta.md`, item 1.8 (a despesa segue com o Fornecedor opcional) | Fica |
| Retenções na fonte | — | Seção própria | — | Do Frivo | Fica |
| Rodapé | Voltar à esquerda, Salvar ▾ à direita | Igual | — | — | Igual |
| Largura | Até o limite do CA | 1152 px | Média | Não | **Corrigido** (G6) |

### Conta financeira e conciliação (`/financeiro/contas-financeiras/[id]`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Seletor da conta, Ações da conta ▾, Análise por categorias; última atualização, último lançamento importado, Saldo atual e Valor pendente de conciliação | Os mesmos, menos a Análise por categorias; e o Mês | Média | O Mês é do Frivo | **Corrigido** (parte 2): Análise por categorias abre a análise do Fluxo de caixa já nesta conta e neste mês |
| Abas | Conciliações pendentes, Movimentações | Iguais | — | — | Igual |
| Pendentes | Todos, Recebimentos, Pagamentos; Selecionar lançamentos ▾, Conciliar, Editar, Desvincular, Arquivar; Lançamentos do banco ao lado de Novo lançamento e Nova transferência | A conta da demonstração não tem extrato importado: sem print desta aba | — | — | Não conferida nesta auditoria |

### Painel do financeiro (`/financeiro`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Topo | Ocultar valores; "A receber e a pagar ▾" e "Relação de contas a receber/pagar" | Personalizar, Ocultar valores, Novo; sem a Relação | Média | Personalizar faz o papel do ▾ (escolhe as seções) | **Corrigido** (parte 2): "Relação de contas a receber/pagar" acima de A receber e A pagar |
| A receber e A pagar | Vencidos, Vencem hoje (restante do mês), Nova venda, Nova despesa | Iguais, com Nova receita | — | — | Igual |
| Blocos | Contas financeiras, Fluxo de caixa diário, Gráfico de vendas | Saldo em contas, Fluxo de caixa diário, Faturamento | Baixa | Nomes: texto, da sessão Padronizar topos | Fica anotado |

### Nova despesa e Transferência

| Tela | CA | Frivo | Situação |
|---|---|---|---|
| Nova despesa | Fornecedor, Data de competência, Descrição, Valor; Rateio, Categoria, Centro de custo, Código de referência; Repetir; Condição de pagamento; Observações e Anexo; Voltar, Salvar ▾ | Iguais, na mesma ordem, e Obra (do Frivo, fica) | Igual |
| Transferência | Sem print do CA | Gaveta Nova transferência: origem, destino, descrição, data, valor | Sem referência: não conferida ponto a ponto |

### Configurações do financeiro

Sem print do CA. Categorias e Centros de custo, os dois cadastros com print, estão acima.

### Relatórios (`/financeiro/relatorios`)

| Ponto | CA | Frivo | Gravidade | Proposital | Situação |
|---|---|---|---|---|---|
| Largura | Até o limite do CA | 1024 px | Média | Não | **Corrigido** (parte 2, G6) |
| Abas | Favoritos, Padrão, Personalizados, Antigos; Novo relatório personalizado, Agendador | Favoritos e Padrão | Média | O Frivo não tem relatório personalizado nem agendado | Fica anotado: é função nova, não ajuste |

### Estoque e Produtos

As telas de operação do Frivo seguem o padrão Field (topo com busca, Filtros, Mais ações; a auditoria de padrão Field
cuida delas). O CA tem a faixa Disponível, Reservado, Esgotado e Todos, e o "Ações ▾" com Adicionar entrada, Adicionar
saída, Ajuste de custo médio e Ver histórico; o Frivo tem os contadores de alerta e o botão Lançar. Fica como está, com
as diferenças já enviadas à sessão Linha do tempo.

### Fluxo de caixa: filtros

A ordem dos filtros do diário passou a ser a do CA: o mês, Diário|Mensal e a conta (parte 2).

### Detalhe do lançamento (conferido de novo)

O detalhe da receita e o da despesa batem com o print do CA. No servidor local, a primeira abertura fica uns segundos
em "Carregando..." enquanto a rota compila; não é defeito.

### Detalhe do lançamento

Do painel comum (`docs/financeiro/detalhe-do-lancamento.md`), com a sessão Paridade financeira. Os pontos do print do CA
(Informações do lançamento, a tabela das parcelas com Ações ▾, o quadro Valor em aberto / Valor recebido, o rodapé Voltar,
Editar, Informar recebimento) já estão nele. Nada novo aqui.

### Telas de outras sessões (diferenças enviadas, sem editar)

| Tela | Dona | Diferenças |
|---|---|---|
| Notas fiscais de serviço | Portal | Sem botões no topo (CA: Nova venda, Exportar, Imprimir, Mais ações ▾); cartões com ícone (G3: CA "Em aberto (0)", "Emitidas (30)", com a contagem no rótulo); sem barra "0 registro(s) selecionado(s)" com Emitir notas fiscais (G5); ⋮ em vez de "Ações ▾" (G4); caminho "Notas-fiscais" (G7, já corrigido) |
| Orçamentos e vendas | Auditoria de padrão Field (#1261 mexe na lista) | CA: Nova venda de produto, Nova venda de serviço, Novo orçamento, Imprimir; filtro Tipo de negociação (Todos, Vendas, Orçamentos); faixa Cancelados, Previstos, Aprovados, Total; barra com Gerar notas fiscais de serviço, Imprimir, Excluir; colunas Data, Número, Cliente, Valor, Situação, Nota fiscal. O Frivo tem resumo em linha, ícones na linha e não tem a barra nem a coluna Número |
| Contratos | Portal | Faixa igual (Encerrados, Vencidos, Vencendo, Ativos, Todos). Falta Imprimir no topo, a coluna Data de início e a barra "0 registro(s) selecionado(s)"; "Filtros" (G2) |
| Clientes | Portal | CA: Cadastrar cliente, Importar ▾, Imprimir, Exportar ▾; faixa Ativo, Inativo, Todos; barra com Inativar e Excluir; colunas Nome, CPF/CNPJ, E-mail, Telefone, Situação; "Ações ▾". O Frivo tem visitas e avaliação (do Frivo, ficam) e ícones na linha |
| Produtos | Linha do tempo | CA: Novo produto, Novo kit, Importar ▾, Exportar ▾, Imprimir; faixa Ativo, Inativo, Todos; Ações em lote ▾; colunas Produto, SKU, Formato, Valor, Estoque disponível, Situação. O print do Frivo não abriu no servidor local (tempo esgotado); conferir na sessão dona |
| Situação de estoque | Linha do tempo | CA: Novo inventário, Nova movimentação ▾, Cadastro de produto, Exportar ▾; faixa Disponível, Reservado, Esgotado, Todos; colunas com SKU, Reservado, Disponível, Custo total, Preço de venda; "Ações ▾" com Adicionar entrada, Adicionar saída, Ajuste de custo médio, Ver histórico. O Frivo tem o botão "Lançar" na linha e não tem a faixa |
| Relatórios | Contratos | CA: Novo relatório personalizado, Agendador de relatórios; abas Favoritos, Padrão, Personalizados, Antigos; largura até o limite (o Frivo usa 1024 px) |

Na parte 2, Notas fiscais de serviço (#1273), Clientes (#1244 e #1257) e Fornecedores (#1257) seguem com PRs abertos
nas mesmas telas: as diferenças continuam com as sessões donas, para não conflitar.

## O que foi corrigido

### PR do financeiro (receber, pagar, extrato, competência, contas financeiras, categorias, centros, formulários)

- **"Ações ▾" na linha** (G4) do Contas a receber, do Contas a pagar, do Extrato e da Competência. O menu é o mesmo de
  antes, com os mesmos itens. Só o botão muda. No celular fica o ⋮ do cartão.
- **Faixa de resumo** (G3) no Extrato e na Competência, a mesma peça do Contas a receber. Na Competência, Receitas e
  Despesas passam a filtrar a lista, como no CA.
- **Barra da seleção no topo da tabela** (G5) no Extrato (com as Ações em lote) e na Competência (com o Excluir
  lançamento(s)), sempre à vista.
- **Contas financeiras:** a coluna Extrato bancário, com o Importar de cada conta, fica à vista como no CA. Antes ela
  ficava escondida no "Colunas".
- **Largura** (G6) de Categorias, Centros de custo, Contas financeiras, Painel do financeiro, Nova receita, Nova despesa e
  Editar despesa: seguem o limite do financeiro (1606 px, o do CA).

| Tela | Antes | Depois |
|---|---|---|
| Contas a receber (1440) | ![](prints/auditoria/antes-receber-1440.png) | ![](prints/auditoria/depois-receber-1440.png) |
| Contas a receber (390) | <img width="240" src="prints/auditoria/antes-receber-390.png"> | <img width="240" src="prints/auditoria/depois-receber-390.png"> |
| Extrato (1440) | ![](prints/auditoria/antes-extrato-1440.png) | ![](prints/auditoria/depois-extrato-1440.png) |
| Extrato (390) | <img width="240" src="prints/auditoria/antes-extrato-390.png"> | <img width="240" src="prints/auditoria/depois-extrato-390.png"> |
| Extrato, Ações ▾ aberto | — | ![](prints/auditoria/depois-extrato-acoes-1440.png) |
| Competência (1440) | ![](prints/auditoria/antes-competencia-1440.png) | ![](prints/auditoria/depois-competencia-1440.png) |
| Competência (390) | <img width="240" src="prints/auditoria/antes-competencia-390.png"> | <img width="240" src="prints/auditoria/depois-competencia-390.png"> |
| Contas financeiras | ![](prints/auditoria/antes-contas-1440.png) | ![](prints/auditoria/depois-contas-1440.png) |
| Categorias | ![](prints/auditoria/antes-categorias-1440.png) | ![](prints/auditoria/depois-categorias-1440.png) |
| Centros de custo | ![](prints/auditoria/antes-centros-1440.png) | ![](prints/auditoria/depois-centros-1440.png) |
| Nova receita | ![](prints/auditoria/antes-nova-receita-1440.png) | ![](prints/auditoria/depois-nova-receita-1440.png) |

A largura só muda no computador: as telas de Contas financeiras, Categorias, Centros e Nova receita ficam iguais em 390,
por isso só têm o print de 1440.

### PR da parte 2 (centros, contas, conta, painel, fluxo, relatórios)

- **Centros de custo:** coluna Situação e Excluir (só o centro que nada usa).
- **Contas financeiras:** Configurar conciliação no topo.
- **Conta financeira:** Análise por categorias ao lado de Ações da conta.
- **Painel do financeiro:** Relação de contas a receber/pagar.
- **Fluxo de caixa diário:** os filtros na ordem do CA.
- **Relatórios:** largura do financeiro.
- **Caminho do topo:** Competência, Notas fiscais e outras 14 pastas sem o texto cru da URL (no PR da parte 1).

| Tela | Antes | Depois |
|---|---|---|
| Centros de custo | ![](prints/auditoria/antes2-centros-1440.png) | ![](prints/auditoria/depois2-centros-1440.png) |
| Contas financeiras | ![](prints/auditoria/antes2-contas-1440.png) | ![](prints/auditoria/depois2-contas-1440.png) |
| Conta financeira | ![](prints/auditoria/antes2-conta-1440.png) | ![](prints/auditoria/depois2-conta-1440.png) |
| Painel do financeiro | ![](prints/auditoria/antes2-inicio-1440.png) | ![](prints/auditoria/depois2-inicio-1440.png) |
| Fluxo de caixa | ![](prints/auditoria/antes2-fluxo-1440.png) | ![](prints/auditoria/depois2-fluxo-1440.png) |
| Relatórios | ![](prints/auditoria/antes2-relatorios-1440.png) | ![](prints/auditoria/depois2-relatorios-1440.png) |

Os de 390 estão na mesma pasta (`antes2-*-390.png`, `depois2-*-390.png`).

## Pendentes do financeiro

1. Centros de custo: a coluna Código pede SQL aditivo (a Situação e o Excluir já estão na parte 2).
2. Orçamentos e vendas: a faixa, a barra do lote, a coluna Número e o "Ações ▾". A lista está sendo mexida no PR da
   auditoria de padrão Field (#1261); fica para depois dele, para não conflitar.

### Observação sobre o print de Centros de custo

O primeiro print "depois" mostrava "Erro de conexão ao carregar a lista". Não era defeito: a lista só mostra essa
mensagem quando o pedido nem chega à API, e o servidor local estava compilando a rota (13 s na primeira vez). Com o
servidor pronto, a lista carrega os 3 centros, e o print foi refeito.
