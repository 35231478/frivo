# Auditoria de padrão Conta Azul (22/12)

Medidas de altura, letra e espaço, lado a lado com o Conta Azul: `docs/financeiro/regua-conta-azul.md`.

<!-- placar:inicio -->
## Placar das 735 linhas

Conferido em 24/12/2026, 00:47 (Brasília), na tela e no código da `master` (até o PR #1651). Linha a linha em `docs/financeiro/diferencas-conta-azul.csv`, coluna Situação.

**559 iguais ao Conta Azul, 134 por corrigir (58 já prontas em PR aberto) e 42 que ficam como estão.**

| Situação | Muda o trabalho | Incomoda | Detalhe | Total |
|---|---:|---:|---:|---:|
| Corrigida, conferida na tela da master | 121 | 232 | 200 | 553 |
| Já estava igual ao Conta Azul | 0 | 2 | 4 | 6 |
| Por corrigir, pronta num PR aberto | 14 | 26 | 18 | 58 |
| Por corrigir | 5 | 17 | 54 | 76 |
| Não corrigir: botões do topo à direita (Edione, 23/12) | 0 | 1 | 5 | 6 |
| Fica, por decisão do Edione | 5 | 10 | 9 | 24 |
| Fica, proposta da sessão a confirmar com o Edione | 2 | 2 | 8 | 12 |
| **Total** | **147** | **290** | **298** | **735** |

- **Quem corrige:** cada linha por corrigir diz o PR ou a sessão que está com ela. Antes de começar uma linha, procurar o número dela nos PRs abertos.
- **Corrigida** só quando a tela da `master` está igual ao Conta Azul: cada linha foi aberta no servidor local, com dados fictícios, ou lida no código quando depende de banco, prefeitura ou outro serviço.
- **Por corrigir das 666, por tela:** Contas a receber e a pagar (lista) (7); Ações em lote (receber e pagar) (35); Editar parcela e Editar lançamento (57); Avisos e confirmações (todas as telas) (99, 101); Relatório aberto (todos) (117, 118); Relatório aberto (todos menos a Relação de contas) (119, 120); Relatório aberto (Categorias, Centros, Lançamentos por centro, Posição, Impostos por nota, Vendas, Contratos, Orçamentos, Compras) (121); Relatório aberto (tabelas) (123); DRE Gerencial (136, 137); Fluxo de caixa mensal (144); Análise por categorias (155, 156); Análise por centros de custo (159); Relatórios da Análise financeira (160, 161); Relatório personalizado (180, 181); Contas financeiras (lista) (201); Configuração da conciliação (237); Importações (documentos) (251); Excluir categoria (271); Centros de custo (284); Painel financeiro (Visão Geral) (295); Configurações (297, 298); Dados da empresa (303, 304, 307); Usuários (309); Novo usuário (312); Orçamentos e vendas (lista) (314, 317, 324, 330, 332); Nova venda e Novo orçamento (formulário) (339, 352); Contratos (lista) (361); Contrato aberto (385); Novo contrato (formulário) (397, 398); Notas fiscais de serviço (423, 425); Notas fiscais de produto (435); Fornecedores (468); Produtos (494, 497); Produto (cadastro) (507); Serviços (546, 553, 554); Locais de estoque (572); Situação de estoque (588); Inventários (605, 610); Compras (633); Nova compra (636, 641); Detalhe da compra (653); Notas de compra (660); Novo registro (666).
- **Linhas novas, por tela:** Ações em lote (receber e pagar) (726); DRE Gerencial (727); Importações (documentos) (723); Painel financeiro (Visão Geral) (717); Orçamentos e vendas (lista) (670, 700, 701); Contratos (lista) (673, 674); Notas fiscais de serviço (686, 722); Notas fiscais de produto (721); Produtos (702, 703, 704); Situação de estoque (732); Todas as listas (667, 668, 672, 682, 683); Contas a receber e a pagar (listas) (669, 679, 714); Contas a receber, Contas a pagar, Extrato e Competência (671, 688); Extrato (675, 689, 690); Listas com período (receber, pagar, extrato, competência, notas, histórico) (676); Extrato, Competência, Notas, Orçamentos, Contratos, Clientes, Estoque, Categorias, Centros de custo e Conciliação (677); Listas com período (678); Extrato, Competência, Notas, Orçamentos, Contratos, Clientes, Estoque, Centros de custo e Histórico (680); Fluxo de caixa, Contas financeiras, Centros de custo, Histórico e Produtos (681); Competência (684, 691, 692); Extrato, Competência, Contas a receber e a pagar (685); Extrato, Competência, Notas, Fluxo de caixa e Histórico (687); Fluxo de caixa diário (693, 694, 695); Categorias e Centros de custo (696); Categorias, Centros de custo, Orçamentos, Contratos, Clientes e Estoque (697); Orçamentos e Contratos (listas) (698); Clientes (lista) (699, 720); Relatórios (página inicial) (705); Nova receita e Nova despesa (706, 707, 708, 709, 710); Editar conta financeira (711); Categorias financeiras (712); Editar lançamento (713, 735); Página da conta (715, 718, 719); Histórico (716); Conciliação (724, 725); Visão de caixa (728); Inadimplentes (729); Relatórios de vendas e de margem (730); Histórico do produto (731); Renegociar (733); Custo de pessoal (734).
- **Varredura nova (24/12):** linhas 667 a 735, tela por tela, pelos prints do Conta Azul. As últimas 14 são defeitos do Frivo vistos no caminho, sem print do Conta Azul: a coluna diz Falta print, e nenhum nome se troca por elas. Nenhuma tem código começado.
- **A confirmar com o Edione:** 47, 78, 89, 110, 116, 290, 300, 302, 311, 478, 481, 609.
<!-- placar:fim -->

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

## Largura do conteúdo (22/12, pedido do Edione)

Medido nos prints dele, numa janela de cerca de 2508 px: o Conta Azul usa 1606 px no Painel e na Nova receita; o Frivo
usava 1152 px nas mesmas telas. A causa: `lib/layout/largura-conteudo.ts` estava certo, mas dezenas de telas tinham
`max-w-*` próprio por cima.

- **Uma largura só, decidida só em `lib/layout/largura-conteudo.ts`:** 1606 px no financeiro e também no operacional
  (formulário, detalhe, Painel e Configurações passam de 1440 para 1606). As listas do operacional continuam na largura
  toda, como no Field.
- **Saiu o `max-w-3xl` a `7xl` e o `max-w-[1600px]` da raiz** de 29 telas de `app/(dashboard)` e de 43 views que elas
  usam (Painel, projetos, retornos, veículos, checklist, compras, notas de estoque, contagens, PMOC, equipamentos,
  colaboradores, equipes, nova OS, cumprimento, ARTs, perfil, anotações, contratos, clientes, faturas, custo de pessoal,
  importar, relatórios, editar conta financeira e as 28 telas de Configurações).
- **Exceções, com o motivo na própria linha (`largura-propria: ...`):** impressão (extrato, fluxo, competência e
  relatório da OS: a largura da folha), diálogos (modal e foto ampliada), a conversa da Frivo IA, as páginas públicas e o
  texto corrido (instalar o app e os comentários da OS). O histórico da OS também é texto corrido; como o arquivo está em
  outro PR, o motivo ficou anotado no teste.
- **Alargar não é esticar campo:** `FormSection`, `FormGrid` e o bloco do cadastro numerado viram contêiner. Acima de
  60rem, como no formulário Nova receita do CA, as linhas de campos ocupam 75% do cartão numa grade de 12 colunas (antes
  paravam na metade e a direita ficava vazia). Grade de 2: 6 colunas por campo; de 3: 4; o campo de dois terços
  (logradouro, cidade): 8. Texto longo (descrição, observações) ocupa a linha toda. Campo curto (data, prazo, CEP, UF,
  número, ano: `ehCampoCurto` em `components/ui/form-field.tsx`, ou a prop `curto`) fica com 3 colunas, sem esticar.
  Em gaveta, modal e celular nada muda. O editor do pedido de compra usa a mesma regra. Teste:
  `tests/unit/form-grade-12.test.ts`. Prints refeitos em 2508, 1920, 1440 e 390 de Nova OS, Novo cliente, Novo
  colaborador, Novo equipamento, Novo veículo, Novo PMOC e Novo pedido; o 390 ficou igual.
- **Teste:** `tests/unit/largura-raiz-telas.test.ts` reprova `max-w` de volta na raiz de qualquer tela de
  `app/(dashboard)` ou view, e exceção sem motivo.
- **390 px igual:** comparado imagem por imagem nas 17 telas; só mudam o ícone de carregamento e o contador de avisos.

Ficou de fora, para um próximo passo:

- **Meu perfil:** os campos ficaram largos (Nome e Telefone com cerca de 780 px cada). A tela está no #1256, de outra
  sessão; aqui só saiu a classe da raiz.
- **Grades feitas à mão** (`grid sm:grid-cols-2` sem `FormGrid`): ficaram como estavam. Nas telas fotografadas não
  apareceu campo gigante; as que estão em PR de outra sessão (Dados fiscais, Contador, Despesas de reembolso, Faturar
  no mês, editar veículo, fatura) só perderam a classe.

## Tela cheia para criar, editar e ver o detalhe (22/12, pedido do Edione)

No Conta Azul, criar, editar e ver o detalhe de um lançamento abre na tela toda. Em cima fica uma barra branca de 64px, só com o
título, na mesma borda do conteúdo, e o X. O conteúdo começa a cerca de 80px do topo. Embaixo fica um rodapé fixo com
Voltar à esquerda e Salvar à direita. Não aparecem o menu lateral, o caminho, a busca nem a faixa de aviso.

No Frivo, um componente só faz isso: `components/ui/tela-cheia.tsx`. Ele tem a barra do título, com o (i) ao lado e o X. O corpo
usa a largura de `lib/layout/largura-conteudo.ts`. O rodapé fixo recebe os botões do formulário por portal, então o
estado deles continua no formulário.

- **Voltar.** O X, o Voltar e o Esc voltam para a tela de onde a pessoa veio, com os filtros, a página e a rolagem. A tela
  de origem fica guardada no clique, por `MemoriaDaOrigem`, em `components/ui/memoria-da-origem.tsx`. Com algo digitado,
  aparece a pergunta "Descartar edições?". Aberta por um link ou recarregada, a tela volta para a lista.
- **Foco e leitura de tela.** A tela é um diálogo rotulado pelo título. O foco entra no 1º campo: caixa de texto, lista
  ou seletor. Ao entrar por esse foco, o seletor de cliente não abre a lista.
- **Telas em tela cheia:**
  - Nova receita e Nova despesa.
  - Editar despesa.
  - Detalhes da receita e da despesa, incluindo o editar e o informar empilhados neles.
  - Nova fatura e Editar fatura.
  - A página da conta financeira. A Nova conta financeira continua gaveta, como no CA.
  - Novo pedido de compra avulso.
  - Novo orçamento e Editar orçamento (depois do #1266). Embutido na OS, o formulário fica como era.
  - Os cadastros do operacional: Nova OS, Novo cliente, Novo colaborador, Novo equipamento, Novo veículo e Novo PMOC.
    Os mesmos formulários abertos no painel sobre a lista ou na ficha ficam como eram. O Cancelar que serve dentro e fora
    da tela cheia é o `SairDaTela`.
- **Ordem dos campos, como no CA.** A contraparte fica sozinha na 1ª linha. Na 2ª linha vêm competência, descrição e
  valor. Na 3ª, rateio, categoria, centro de custo e código.

Distância do topo da janela ao 1º campo (ou ao 1º bloco, quando a tela não tem campo), em px. Medida feita por
`docs/financeiro/auditoria-prints.mjs`:

| Tela | 2508 antes → depois | 1440 antes → depois | 390 antes → depois |
| --- | --- | --- | --- |
| Nova receita (1º campo) | 246 → 186 | 246 → 186 | 251 → 182 |
| Nova despesa (1º campo) | 246 → 175 | 246 → 175 | 240 → 171 |
| Editar despesa (1º campo) | 262 → 175 | 262 → 175 | 256 → 171 |
| Nova fatura (1º campo) | 243 → 172 | 243 → 172 | 237 → 168 |
| Conta financeira (1º bloco) | 155 → 80 | 155 → 80 | 199 → 80 |
| Detalhes da receita (1º bloco) | 93 → 80 | 93 → 80 | 89 → 80 |
| Detalhes da despesa (1º bloco) | 93 → 80 | 93 → 80 | 69 → 80 |
| Novo pedido avulso (1º campo) | 281 → 194 | 291 → 204 | 417 → 312 |
| Novo orçamento (1º campo) | 333 → 246 | 333 → 246 | 545 → 406 |
| Editar orçamento (1º campo) | 319 → 246 | 319 → 246 | 529 → 406 |
| Nova OS (1º campo) | 243 → 172 | 243 → 172 | 241 → 172 |
| Novo cliente (1º campo) | 320 → 236 | 320 → 236 | 352 → 220 |
| Novo colaborador (1º campo) | 460 → 389 | 460 → 389 | 513 → 444 |
| Novo equipamento (1º campo) | 410 → 343 | 410 → 343 | 652 → 587 |
| Novo veículo (1º campo) | 510 → 401 | 524 → 415 | 812 → 685 |
| Novo PMOC (1º campo) | 301 → 254 | 301 → 254 | 291 → 246 |
| Orçamento, OS, cliente, colaborador, equipamento e veículo (1º bloco) | 147 a 189 → 80 | 147 a 189 → 80 | 145 a 219 → 80 |

O conteúdo começa a 80px do topo em todas as telas, como no CA: 64px da barra e 16px de respiro. Na Nova receita, a
diferença até o 1º campo é o título do cartão "Informações do lançamento", que o CA também tem.

No celular, as telas ganham a mesma barra no lugar do topo e da barra de baixo. O resto continua igual. A exceção é o
detalhe: o número e a origem do lançamento passam para baixo do título, dentro da barra de 64px. Na despesa, o 1º bloco
desce 11px (de 69 para 80), porque a barra antiga do celular era mais baixa.

**Ficou de fora, com o motivo:**

- **Novo contrato.** O `contrato-form.tsx` está em quatro PRs abertos de outras sessões (#1344, #1339, #1335 e #1294).
  Fica para depois deles.
- **Editar cliente, colaborador, equipamento, veículo e PMOC.** Abrem como ficha ou painel sobre a lista, como no
  Field; mudar isso é outra decisão.
- **Editar pedido de compra.** É a página `compras/pedidos/[id]`, que está no #1297. A sessão de Compras pediu para
  esperar esse PR entrar.
- **Transferência.** Hoje é uma gaveta (`components/financeiro/transferencia-gaveta.tsx`), e esse arquivo está no #1308
  de outra sessão. Fica para depois desse PR.
- **Editar receita como página.** Não existe: a receita se edita empilhada no detalhe, que já está em tela cheia.
- **Print do Editar fatura.** A base de demonstração não tem fatura. O código é o mesmo da Nova fatura (`MedicaoForm`).

## Janelas, gavetas e teclado (22/12, pedido do Edione)

Componentes únicos, sem remendo por tela. O `Modal` (janela) e o `Drawer` (gaveta) seguem o mesmo padrão em todas as
248 janelas e 45 gavetas do sistema, e a confirmação (`confirmar()`) também.

**Larguras fixas em 3 tamanhos** (`lib/ui/janela.ts`):

| Tamanho | Largura | O que vira nele |
| --- | --- | --- |
| pequena | 480px | `tamanho` sm e md do Modal (o padrão), confirmação, lista de atalhos |
| media | 760px | `tamanho` lg do Modal; gaveta sem largura (o padrão); `largura` até 800px |
| grande | 1120px | `tamanho` xl e 2xl do Modal; `largura` acima de 800px |

A gaveta antes ia de 460 a 780px conforme a tela (52% da largura). Agora tem 760px em qualquer tela. No celular,
janela e gaveta ocupam a largura da tela, menos a margem.

**Estrutura:** título com uma linha embaixo, fora da rolagem; só o meio rola; rodapé preso embaixo com uma linha em
cima, o Cancelar (ou Voltar, Fechar) à esquerda e a ação à direita. O rodapé é a fileira de botões no fim do
conteúdo: o `components/ui/padrao-janela.ts` acha e marca a fileira, sem mudar as telas. O `RodapeJanela` e o atributo
`data-rodape-janela` servem para quem quiser dizer qual é o rodapé.

**Fundo travado:** com uma janela ou gaveta aberta, nem a página nem a área que rola do painel (`#conteudo-scroll`)
rolam.

**Esc, clique fora e X:** sem texto digitado, fecham. Com texto digitado, perguntam "Sair sem salvar?" (Continuar
editando / Sair sem salvar). Marcar uma caixa ou trocar uma opção não conta, e a busca dentro da janela também não.
No app do técnico, quem pergunta é o rascunho do app, uma vez só.

**Teclado:**

- Ao abrir, o foco vai para o 1º campo (no computador; no celular, não, para o teclado não cobrir a janela).
- Tab e Shift+Tab andam na ordem da tela e não saem da janela. O botão do calendário sai do Tab.
- Enter num campo de uma linha confirma a janela; Ctrl+Enter (⌘+Enter no Mac) salva de qualquer campo, também na tela
  cheia. Nos campos com Enter próprio (lista de opções, e-mails), o Enter fica com o campo.
- Ao fechar, o foco volta para onde estava (o botão ou a linha que abriu).
- Data sem mouse: H é hoje; ↑ e ↓ andam um dia; Alt+↓ ou F4 abre o calendário; "5" vira 05/mês/ano e "0503" vira
  05/03/ano ao sair do campo.
- Valor sem mouse: ao entrar no campo, o valor fica selecionado (é só digitar por cima); a rodinha do mouse não muda o
  número. Vale para o `InputDinheiro` e para os 67 campos de número soltos, porque está no `Input`.
- Novo registro: Alt+letra ou N e a letra (S OS, O orçamento, L cliente, B contrato, R receber, D pagar), sem mudança.
  A lista do "?" ganhou as teclas das janelas e da data.

**Medidas no navegador** (Renegociar, gaveta Novo modelo de checklist, lista de atalhos e a pergunta do Esc):

| Largura da tela | Janela média | Gaveta | Janela pequena | Rodapé até a borda | Fundo travado |
| --- | --- | --- | --- | --- | --- |
| 1366 | 672 → 760 | 710 → 760 | 512 → 480 | rolava → 0 a 1px | não → sim |
| 1440 | 672 → 760 | 749 → 760 | 512 → 480 | rolava → 0 a 1px | não → sim |
| 1920 | 672 → 760 | 780 → 760 | 512 → 480 | rolava → 0 a 1px | não → sim |
| 2508 | 672 → 760 | 780 → 760 | 512 → 480 | rolava → 0 a 1px | não → sim |
| 390 | 358 → 358 | 390 → 390 | 358 → 358 | rolava → 0 a 1px | não → sim |

Antes, o Esc no Renegociar com juros digitados fechava a janela e o valor se perdia; agora pergunta. Os prints estão em
`docs/janelas/prints/` (antes e depois, nas 5 larguras), feitos por `docs/janelas/janelas-prints.mjs` com os dados
fictícios da demonstração.

**Ficou de fora, com o motivo:**

- **Clientes e Fornecedores.** Nenhum arquivo dessas telas foi alterado. As janelas e gavetas delas usam os mesmos
  componentes e ganham o padrão sozinhas (a visualização rápida do cliente, por exemplo, cai na gaveta média).
- **Painéis sobre a lista** (`painel-detalhe`, `painel-os`, `painel-orcamento`, `painel-sobre-lista`). Ocupam a área
  da lista, como no Field; não são janela.
- **Telas cheias do app do técnico e do portal** (câmera, assinatura, leitor de QR, chegada, início do dia, execução).
  São telas inteiras do celular, com o próprio voltar.
- **Frivo IA, Elaborar com IA e Ler documento.** São conversas e prévias com rolagem própria; o rodapé fixo atrapalharia.
- **Seletor de equipamento, lightbox, grade do calendário, solicitações, relação de contas e impressão de QR.** Já
  seguem o modo deles (lista que abre no campo, foto em tela cheia, prévia de impressão); mudar fica para outro PR.

## A lista completa das diferenças (23/12, pedido do Edione)

`docs/financeiro/diferencas-conta-azul.csv` é a lista de tudo o que o Frivo faz diferente do Conta Azul, tela por tela: uma
linha numerada por diferença (separador `;`, abre no Excel).

- **Base da comparação:** a master com o #1435, e os pacotes #1440 e #1444 juntados numa cópia local. O que esses pacotes já
  resolvem não entrou.
- **De onde vem o lado do Conta Azul:** os prints enviados pelo Edione e, onde não há print, os artigos da central de ajuda.
  A imagem da ajuda pode ser de uma versão antiga: as telas nessa situação estão em "Falta print".
- **Peso:** muda o trabalho da pessoa, incomoda ou detalhe.
- **Situação:** corrigir, em PR com o número, ou fica por decisão do Edione, com a decisão. Escolha feita por uma sessão, sem
  decisão escrita dele, está como corrigir.
- **O número não muda.** Diferença nova entra no fim; a resolvida troca só a situação.

### Decisões do Edione que resolvem muitas linhas (23/12)

1. **Botões do topo:** ninguém muda ainda. Há uma prévia de Contas a receber para o Edione escolher.
2. **Ações da linha:** botão Ações, com no máximo dois ícones ao lado, em todas as telas que seguem o Conta Azul.
3. **Barra "0 registros selecionados":** sempre à vista em todas as telas que seguem o Conta Azul. O Operacional segue o Field.
4. **Conta vencida:** barra vermelha à esquerda, sem fundo rosa, "Em aberto" e "venceu há N dias" embaixo do vencimento.
5. **Clientes e fornecedores:** segue o Conta Azul.
6. **Inventário:** Concluir já ajusta o saldo. A aprovação por outra pessoa vira opção nas Configurações, desligada.

### Falta print

O que falta ver no Conta Azul. Sem o print, a tela não foi comparada ou foi comparada só pela ajuda.

**Contas a receber, contas a pagar e extrato**

- Contas a pagar: Ações da linha aberto, Ações em lote aberto e Mais filtros aberto.
- Extrato: Ações da linha, Ações em lote, colunas e Nova aberto.
- Informar pagamento: a tela inteira.
- Editar parcela de uma receita e Editar lançamento, inteiros, e a seta do Salvar aberta.
- Clonar lançamento: o que vem preenchido.
- Marcar como perda: a pergunta, e a conta depois de marcada, com Ações aberto.
- Renegociar: os quatro passos.
- Transferência: a gaveta inteira e o aviso de data futura.
- Aviso que aparece depois de salvar uma receita, uma despesa e um recebimento.
- Lista sem resultado e tela com erro.
- Inadimplentes: as abas Em andamento e Resolvidas, e a renegociação aberta daqui.

**Relatórios, contas, conciliação, importações, categorias, painel e configurações**
- **Relatórios, página inicial:** os sete grupos da aba Padrão abertos; as abas Personalizados e Antigos.
- **Configurar DRE e Configurar Visão de caixa:** a tela inteira, aberta pela engrenagem do grupo.
- **Novo relatório personalizado:** a primeira etapa e a barra Editar aberta (Editar campos, Formatar, Configurar).
- **Relatório aberto:** o menu Exportar ▾ aberto; a janela da engrenagem de uma pílula; a janela que abre ao clicar num valor; um relatório de Vendas, um de Compras e um de Estoque.
- **Agendador de relatórios:** a lista e o formulário novo, na versão de hoje.
- **Fluxo de caixa diário:** Acessar relatório avançado ▾ e Exportar ▾ abertos; um mês sem movimento.
- **Fluxo de caixa mensal:** a tela inteira, com a tabela até o fim.
- **Contas financeiras:** o terceiro passo de Nova conta financeira (Defina a forma de cadastro); a janela de Excluir com lançamentos.
- **Página da conta:** Ações da conta ▾ aberto; a aba Movimentações com dias abertos e um dia com diferença.
- **Conciliação:** Selecionar ▾ e Ordenar ▾ abertos; Ver lançamentos arquivados; Editar em lote; Buscar lançamento; a aba Automações com uma regra e a janela da regra.
- **Importações:** as abas Pendentes, Automações e Integrações; o que a engrenagem abre; um documento aberto com Criar despesa; a tela de importar planilha.
- **Histórico:** Nova ▾ aberto; uma linha de edição; uma busca sem resultado.
- **Categorias financeiras:** Cadastrar ▾ aberto; Excluir uma categoria em uso.
- **Centros de custo:** Novo centro de custo; Ações ▾ aberto; a pergunta do Excluir.
- **Visão Geral:** A receber e a pagar ▾ aberto; os menus ··· do Fluxo de caixa diário e do Gráfico de vendas; o fim da tela.
- **Configurações e plano:** a gaveta aberta; Mais configurações; Dados da empresa; Marca da empresa; Meus usuários; Convidar Usuário e Editar usuário; Certificado digital; Configurações de notas fiscais; Séries de notas; Modelo de e-mail de venda; Configurações do estoque.
- **Tela com erro e tela vazia:** nenhum print destas telas mostra esses dois casos.

**Vendas, contratos, notas, clientes e fornecedores**

- Orçamentos e vendas: Mais filtros aberto; lista com Vendas marcado; menu Ações de uma venda aprovada e de uma venda faturada.
- Orçamento e venda abertos (detalhe): o que aparece, o menu Ações da venda e o botão Criar venda.
- Nova venda: Salvar com a seta aberta; Detalhar itens ligado; Editar parcelas; Informações fiscais aberta; Nova venda de produto com frete; Novo orçamento inteiro.
- Depois de salvar: qual tela abre depois de salvar venda, orçamento, contrato e cliente.
- Contratos: gaveta Atualizar contratos na versão de hoje; Novo contrato da metade para baixo (itens, pagamento, lembretes, envio automático); janela Encerrar.
- Notas fiscais de serviço: Mais ações aberto; menu Ações de cada situação na versão de hoje; Visualizar NFS-e inteira.
- Notas fiscais de produto: lista na versão de hoje. As linhas usam a imagem da ajuda, com o desenho antigo.
- Notas de compra: NF-e recebidas e NFS-e tomadas (lista, abas, ações da linha e ações em lote). Só duas linhas puderam ser conferidas, pelo texto da ajuda.
- Clientes: Mais filtros, Importar e Exportar abertos na versão de hoje; Novo cadastro inteiro, com as seções abertas; cadastro aberto para consulta.
- Fornecedores: lista na versão de hoje. As linhas usam a imagem da ajuda.
- Tela com erro (falha ao carregar) de todas estas telas.
- Teclas Esc e Enter nas listas e nos formulários destas telas.

**Produtos, serviços, estoque e compras**

Produtos:

- Mais filtros aberto na lista de Produtos (todos os campos).
- Ações em lote aberto, com produtos marcados (itens e ordem).
- Ações de uma linha aberto na versão atual (itens e ordem).
- Importar e Exportar abertos.
- Modo de edição em lote ligado: quais colunas ficam editáveis.
- Novo produto inteiro, de cima a baixo, e o aviso de descartar.
- Produto salvo: a tela que aparece depois e o texto do aviso.
- Lista com erro ao carregar.

Kit:

- Novo kit de produtos inteiro, com um item preenchido.

Serviços:

- Lista atual, com Exportar e Ações abertos, e Ações de uma linha.
- Salvar aberto na seta, no cadastro do serviço.

Tabelas de preços:

- Nova tabela de preços, todas as etapas (a pergunta de como escolher os itens, o ajuste e o arredondamento).
- Detalhes da tabela com Outras ações aberto.
- Ações de uma linha.

Estoque:

- Mais filtros aberto em Situação de estoque.
- Exportar e Nova movimentação abertos.
- Nova movimentação: entrada, saída, transferência e ajuste de custo médio, a tela inteira de cada uma.
- Ver histórico de movimentações de um produto (colunas, filtros e botões).
- Movimentações manuais: lista e Ações de uma linha.
- Configurar estoque.
- Unidades de medida: lista e cadastro novo.
- Marcas: a versão atual da lista (a imagem da ajuda é antiga).

Inventários:

- Lista com Ações aberto em um em andamento e em um concluído.
- Novo inventário: a etapa de digitar as quantidades e o que o Concluir pergunta.

Compras:

- Lista de Compras: cabeçalho inteiro (dá para ver o que ordena), Mais filtros, Gerar compra pela nota e Ações abertos.
- Nova compra de produto e Nova compra de serviço inteiras, com as parcelas abertas.
- Detalhes da compra, com os botões do alto.
- Notas fiscais de compra na versão nova: abas, Informar à receita e Ações.

Transportadoras:

- Só a lista tem print. Falta Cadastrar transportadora, se a tela voltar a interessar.
