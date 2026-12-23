# Financeiro no celular: o que está diferente (23/12)

Comparação do app do gestor em 390 e 360 px com o computador e com o Conta Azul (CA). Vale para todas as telas do
financeiro e para o painel do início. Os dados são só os da base de demonstração.

**Situação.** *Corrigido*: resolvido no PR do app do gestor no celular (4). *Corrigir*: falta algo que a pessoa usa no
computador. *Fica por decisão*: diferente de propósito, com o motivo ao lado. As regras do celular estão em `docs/padrao-celular.md`.

A regra de 12/12 (`paridade-passagem.md`: não desenhar versão de celular nas telas de gestão) foi substituída, para os
relatórios e o topo do Extrato, pelo pedido de 23/12: tabela única com rolagem própria, primeira coluna presa, Recolher
e Tela cheia.

## Relatórios

| Tela | O que falta ou sobra no celular | Situação |
|---|---|---|
| DRE e Visão de caixa | A coluna Descrição tomava 323 dos 346 px do quadro, e os meses não apareciam. Agora tem 160 px, com recuo pequeno, e o nome quebra a linha à esquerda | Corrigido |
| DRE, Visão de caixa, DRE por centro de custo e Fluxo de caixa mensal | Expandir e recolher ficavam num menu de ícone. No celular, viraram o botão Recolher (ou Expandir), ao lado de Tela cheia, como no CA | Corrigido |
| Todos os de várias colunas: os acima, Categorias por mês, Posição de contas e Vendas por cliente | Não havia tela cheia. Agora há, com Sair, o voltar do aparelho e Esc | Corrigido |
| Os mesmos | O cabeçalho com os meses sumia ao rolar para baixo. Agora fica preso | Corrigido |
| DRE | Os filtros Linhas e Grupos da DRE ocupam quase uma tela antes da tabela. No computador, ficam numa linha | Fica por decisão: são os filtros do CA. Guardar num botão Filtros muda a tela |
| Fluxo de caixa mensal | A coluna Categoria tomava 220 dos 346 px. Agora tem 127 px | Corrigido |
| Fluxo de caixa mensal e diário | O gráfico rola para o lado, sem mostrar os 12 meses (ou os 31 dias) de uma vez | Fica por decisão: em 346 px as barras ficariam sem leitura |
| Fluxo de caixa mensal e diário | A primeira marca do eixo do gráfico aparecia pela metade, também no computador | Corrigido |
| Fluxo de caixa diário | A tabela vira um cartão por dia. No CA é uma tabela com 0,00 nos dias sem movimento | Fica por decisão (`docs/fluxo-extrato/proposta.md`). Os dias sem movimento seguidos ficam numa linha |
| Fluxo de caixa diário | Os rótulos saíam cortados ("Transferências (en…"). Agora aparecem inteiros, um por linha, só os que têm valor | Corrigido |
| Relação de contas a receber/pagar | No iPhone, o botão de tela cheia não fazia nada (o aparelho não tem a tela cheia do navegador) | Corrigido |
| Relação de contas a receber/pagar | A primeira coluna não ficava presa, e o texto da parcela saía cortado | Corrigido |
| Relação de contas a receber/pagar | A descrição muito longa termina em reticências na segunda linha | Fica por decisão: a linha não passa de 57 px, e o texto inteiro está na conta, a um toque |
| Relação de contas a receber/pagar | A lista da engrenagem (ordem e valores) passava da tela, com o fim fora do alcance | Corrigido |
| Relação de contas a receber/pagar | Na tela cheia do celular, os filtros não aparecem. No computador, aparecem | Fica por decisão: a tela inteira é da tabela |
| Posição de contas | Não há Recolher: a tabela tem um nível só | Fica por decisão: igual ao computador |
| Análise de inadimplentes | A tabela vira um cartão por cliente. O % do total por cliente não aparece | Corrigir: pôr o % na linha de baixo do cartão |
| Análise de inadimplentes | O valor de nove dígitos passava da borda do cartão, as três abas não cabiam e o nome do cliente era cortado | Corrigido |
| Análise de pagamentos e recebimentos | Tabela com rolagem e coluna presa, sem Tela cheia. A descrição da conta sai cortada | Corrigir depois do #1403 e do #1440, que mexem no arquivo |
| Análise por centros de custo, Margem, Vendas por vendedor, Situação dos contratos | Tabela com rolagem e coluna presa, sem Tela cheia | Corrigir: usar o mesmo quadro (`useQuadroRelatorio`) |
| Situação dos orçamentos | A primeira coluna do quadro de resumo não fica presa | Corrigir |
| Margem | Não aparece o aviso de que o clique na linha abre o mês a mês | Corrigir |
| Retenções na fonte | Um rótulo do resumo sai cortado ("Total de impostos retidos") | Corrigir |
| Análise por categorias | O nome da categoria sai cortado na lista | Corrigir |
| Custo de pessoal | O gráfico mostra os valores em R$ mil, e a linha do colaborador corta cargo, vínculo e equipe | Valores em mil: fica por decisão. Texto cortado: corrigir |

## Painéis

| Tela | O que falta ou sobra no celular | Situação |
|---|---|---|
| Painel financeiro | O valor de nove dígitos passava do cartão. Agora diminui até caber | Corrigido |
| Painel do início, Atividades do dia | O serviço saía cortado. Agora quebra a linha | Corrigido |
| Painel do início, Atividades do dia | O selo com a situação não aparece. Fica só a barra colorida ao lado do horário | Corrigir: a cor sozinha não diz a situação |
| Painel do início, Equipe hoje | A coluna Equipe não aparece. O horário desce para baixo da atividade | Fica por decisão: a equipe está na Agenda |
| Painel do início e Painel financeiro | O botão Ocultar valores mostra só o ícone. No computador tem o texto | Fica por decisão: o nome continua para o leitor de tela |

## Listas e cadastros

| Tela | O que falta ou sobra no celular | Situação |
|---|---|---|
| Extrato | Cinco botões em três linhas no topo. Agora ficam Nova e o menu ⋮, com Relatórios, Exportar, Imprimir e Importar | Corrigido |
| Contas a receber, Contas a pagar e Extrato | O Exportar do menu Mais opções não baixava nada: fechar o menu cancelava o download | Corrigido |
| Extrato e Competência | A descrição, a categoria e o nome saíam cortados no cartão. Agora quebram a linha | Corrigido |
| Contas a receber, Contas a pagar, Extrato, Competência, Contas financeiras, Histórico, Faturamento de contratos e Notas | A tabela vira cartões. No CA é uma lista de colunas | Fica por decisão: já era assim. Só relatório de vários meses fica em tabela |
| As que ordenam pelo título da coluna no computador | Não há como ordenar | Corrigir: pôr Ordenar no menu ⋮ |
| As que têm o menu Colunas no computador | Não há o menu | Fica por decisão: o cartão não tem colunas |
| Contas a receber, Contas a pagar, Extrato, Competência e Notas fiscais | Não há Selecionar a página: os itens são marcados um a um | Corrigir: pôr na barra da seleção |
| Contas a receber | O cartão não mostra a data e a forma do recebimento | Fica por decisão: estão no detalhe, a um toque |
| Contas a pagar | O cartão não mostra a data do pagamento | Fica por decisão: está no detalhe |
| Contas financeiras | O cartão não mostra a situação da conta nem se ela recebe boleto | Corrigir: o problema do boleto precisa aparecer |
| Todas com faixa de resumo | A faixa de totais rola para o lado, e os últimos ficam fora da vista | Fica por decisão (`docs/contas-receber/proposta.md`). O CA também usa uma faixa só |
| Todas com páginas | Aparecem só anterior, próxima e "2 / 10", sem o número de cada página | Fica por decisão: os números não cabem com área de toque de 44 px |
| Despesas duplicadas | A linha não mostra a situação nem o "conferida", e corta a descrição | Corrigir |

## Janelas e telas de impressão

| Tela | O que falta ou sobra no celular | Situação |
|---|---|---|
| Relatório da OS | Voltar à OS e Imprimir ficavam embaixo do relógio do iPhone | Corrigido |
| Recibo e proposta de licitação | O mesmo: a barra do topo ficava embaixo do relógio | Corrigido |
| Renegociar | Não aparecem o vencimento e o valor já recebido de cada conta | Corrigir: são dados da decisão |
| Parcelas da receita e da despesa | Não aparece a descrição de cada parcela | Fica por decisão: é a mesma descrição da conta |
| Detalhe da conta | Os botões do rodapé têm nome curto (Mais, Confirmar, Pagar) | Fica por decisão: a ação é a mesma |
| Conciliação | As duas colunas (banco e Frivo) ficam uma embaixo da outra, sem o título das colunas | Fica por decisão: não cabem lado a lado |
