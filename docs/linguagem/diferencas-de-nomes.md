# Diferenças de nomes: Frivo, Conta Azul e Field (passadas 12 a 14, 23/12/2026)

Comparação palavra por palavra de menu, título, botão, coluna, filtro, situação, ação da linha, ação em lote, campo e aviso.
Financeiro, contratos, vendas, estoque e compras usam a palavra do Conta Azul (CA). OS, atividades, equipamentos, formulários, equipes e frota usam a do Field.

**De onde vem o nome de referência**

- **Hoje:** confirmado pelo Edione na tela em 23/12.
- **Print:** lido nos prints de referência. Os prints têm dado real e ficam fora do repositório.
- **Doc:** descrito em um documento do repositório, feito a partir de um print que não está nesta sessão.
- **Falta print:** sem referência. A tela não foi comparada, e nada foi trocado nela.

**Resultado**

- **Corrigido:** trocado na passada 12 ou, quando a linha diz "(13)" ou "(14)", na passada desse número.
- **Fica:** diferente por decisão, com a decisão ao lado.
- **Igual:** mesma palavra.
- **Decidir:** duas regras apontam para lados diferentes. Fica como está até a resposta do Edione.

## Financeiro (Conta Azul)

| Tela | Conta Azul | Frivo | Resultado |
|---|---|---|---|
| Contas a receber e a pagar, topo (hoje) | Nova receita, Relatórios, Importar, Exportar, Imprimir | Os mesmos, e Faturar o mês | Igual. Faturar o mês só existe no Frivo |
| Nova receita (hoje) | Receita de serviço, Receita de produto, Receita diversa | Os mesmos | Igual |
| Contas a receber, contas a pagar e extrato, busca (hoje) | Pesquisar no período selecionado | Pesquisar | **Corrigido** |
| Contas a receber e a pagar, filtros (hoje) | Vencimento, Conta, Mais filtros, Limpar filtros | Os mesmos | Igual |
| Contas a receber e a pagar, faixa (hoje) | Vencidos, Vencem hoje, A vencer, Recebidos, Pagos, Total do período | Os mesmos | Igual |
| Contas a receber e a pagar, seleção (hoje) | 0 registro(s) selecionado(s) | 0 registros selecionados, 1 registro selecionado | Fica: plural certo no lugar de "(s)" (código de 11/12, `rotuloSelecao`) |
| Contas a receber e a pagar, lote (hoje) | Renegociar, Ações em lote | Os mesmos | Igual |
| Contas a receber e a pagar, colunas (hoje) | Resumo do lançamento, A receber, A pagar, Situação, Ações | Os mesmos | Igual |
| Situação da conta (hoje) | Em Aberto | Em aberto | Fica: só a primeira palavra em maiúscula (`docs/vocabulario.md`) |
| Situação da conta (hoje) | Recebido, Pago | Os mesmos | Igual |
| Conta vencida (print) | Em aberto, com barra vermelha na linha | Vencido N dias, com fundo rosa | **Decidido** em 23/12: Em aberto, barra vermelha à esquerda, sem fundo rosa, e "venceu há N dias" embaixo do vencimento, com o componente do 35231478/frivo#1478 em todo o financeiro |
| Ações da linha (hoje) | Acessar cobrança, Download do boleto, Cancelar cobrança, Informar recebimento, Editar parcela, Marcar como perda | Os mesmos | Igual |
| Ações da linha (hoje) | Enviar cobrança | Enviar cobrança por WhatsApp, Enviar cobrança por e-mail | Fica: o Frivo tem dois canais, e cada um abre a sua prévia |
| Conta em perda | Falta print | Desmarcar perda no Editar, Reverter perda no menu, no detalhe e na janela | **Corrigido** para Reverter perda: um nome só dentro do Frivo |
| Informar recebimento (hoje) | Informações do recebimento, Valor da parcela, Data do recebimento, Forma de recebimento, Valor recebido, Juros, Multa, Desconto, Tarifa, Total Recebido, Outras ações, Confirmar recebimento | Os mesmos | Igual |
| Informar recebimento (hoje) | Informações do lançamento, Informações da parcela | A janela não tem os dois blocos | Não é nome: faltam os blocos. Vai para a sessão do financeiro |
| Detalhe da receita e da despesa (doc) | Informações de lançamento | O mesmo | Igual (`docs/financeiro/detalhe-do-lancamento.md`). No Editar e na janela Informar recebimento, o CA escreve "do lançamento" |
| Editar e Nova receita ou despesa, sair com alteração (print) | Descartar edições?, Voltar à edição, Descartar edições | Os mesmos | Igual |
| A mesma janela, mensagem (print) | Trata a pessoa por "você" | Trata a pessoa por "você" | **Corrigido** para "Todas as edições feitas serão perdidas.": voz impessoal (`CLAUDE.md`) |
| Menu e título do extrato (doc) | Extrato de movimentações no menu, Extrato no título | Os mesmos | Igual |
| Menu, categorias (doc) | Categorias financeiras | Categorias | Fica: menu aprovado em 16/12 (`docs/menu-lateral-16-12.md`). O título da tela é Categorias financeiras |
| Fluxo de caixa, Visão de competência, Contas financeiras, Centros de custo, Histórico, Relatórios (doc) | Os mesmos nomes | Os mesmos | Igual |
| Competência, lote (doc) | Editar lançamento(s), Excluir lançamento(s) | Só Excluir lançamento(s) | Fica: decisão de 11/12, a edição em lote vem depois |
| Contas financeiras, topo (doc) | Configurar conciliação | Dentro da conta, com o mesmo nome | O 35231478/frivo#1284 leva para o topo |
| Conciliação, janela (print) | Configuração da conciliação automática, abas Automações e Preferências | Configurar conciliação, mesmas abas | Fica: a janela tem o nome do item que a abre |
| Conciliação, regras (print) | Correspondência exata, Correspondência aproximada | Os mesmos | Igual |
| Conciliação, nova automação (print) | Salvar automação | Salvar | Fica: no Frivo o botão da janela é sempre Salvar (`docs/vocabulario.md`) |
| Inadimplentes, título (print) | Inadimplentes | Análise de inadimplentes | Fica: a tela do Frivo é o relatório, que no CA também se chama Análise de inadimplentes |
| Inadimplentes, abas (print) | Atrasadas, Em andamento, Resolvidas | Os mesmos | Igual |
| Painel do financeiro (print) | A receber, A pagar, Vencidos, Vencem hoje, Contas financeiras, Fluxo de caixa diário, Ocultar valores | Os mesmos | Igual |
| Centros de custo, coluna (doc) | Nome | Centro de custo | **Corrigido** (13) |
| Centros de custo, ações (doc) | Editar, Excluir, Inativar no botão Ações | Lápis, Excluir e Inativar na linha | Fica: regra dos ícones na linha (`docs/padronizacao-leva4a.md`) |
| Fornecedores, colunas | Falta print | Fornecedor, CNPJ / CPF | **Corrigido** (13) para Nome e CPF/CNPJ, os nomes da lista de clientes |
| Contas financeiras, colunas (doc) | Banco, Nome da conta, Tipo, Conciliações, Extrato bancário | Os mesmos, com Tipo de conta, Situação e Saldo atual | Igual. Situação e Saldo atual só existem no Frivo |
| Conta financeira aberta (doc) | Editar informações, Editar saldo inicial, Editar saldo da conta, Excluir conta | Os mesmos | Igual |
| Categorias (doc) | Cadastrar, Configurar categorias padrão, Categorias de receita, Categorias de despesa | Os mesmos, e A classificar | Igual. A classificar só existe no Frivo |
| Extrato, ações da linha (doc) | Editar lançamento, Desfazer conciliação, Ver comprovante, Ver detalhes do lançamento, Clonar lançamento, Excluir lançamento | Os mesmos | Igual |
| Extrato, faixa (doc) | Receitas em aberto, Receitas realizadas, Despesas em aberto, Despesas realizadas, Total do período | Os mesmos | Igual |
| Visão de competência, colunas (doc) | Competência, Origem, Resumo, Cond. pagto, Valor | Competência, Origem do lançamento, Resumo do lançamento, Cond. pagto, Valor (R$) | Igual |
| Fluxo de caixa, tabela (doc) | Data, Recebimentos, Pagamentos, Transferências (entrada), Transferências (saída), Saldo final | Os mesmos | Igual |
| Fluxo de caixa mensal e DRE, botão (doc) | Filtrar relatório | O mesmo | Fica: relatório tem o botão próprio. Mais filtros vale para lista |
| Relatórios, abas (doc) | Favoritos, Padrão, Personalizados, Antigos | Favoritos, Padrão | Não é nome: o Frivo não tem relatório personalizado |
| Medições, filtro (doc) | Situação | Status | **Corrigido** |
| Situação dos contratos, coluna e planilha (doc) | Situação | Status | **Corrigido** |

## Notas fiscais (Conta Azul)

| Tela | Conta Azul | Frivo | Resultado |
|---|---|---|---|
| Menu (print) | Notas fiscais de serviço | Notas fiscais | Fica: menu aprovado em 16/12. A tela tem as abas NFS-e (serviço) e NF-e (produto) |
| Notas de serviço, busca (print) | Pesquisar no período selecionado | Pesquisar | **Corrigido** |
| Notas de produto, busca | Falta print | Pesquisar por cliente ou NF | **Corrigido** para o nome da aba de serviço, que é a mesma busca |
| Faixa (print) | Em aberto, Em transmissão, Emitidas, Com falha, Canceladas, Total do período | Os mesmos | Igual |
| Coluna (print) | Cliente | Tomador | **Corrigido**. O detalhe da nota já dizia Cliente |
| Situação (print) | Emitida com sucesso | Autorizada (serviço), Emitida (produto) | **Corrigido** para Emitida nas duas. "Com sucesso" é termo proibido (`docs/vocabulario.md`) |
| Situação (print) | Falha na emissão | Rejeitada (serviço), Com falha (produto) | **Corrigido** para Falha na emissão nas duas |
| Situação (print) | Em transmissão | Enviando, Processando na prefeitura | **Corrigido** |
| Situação (print) | Cancelada | Cancelada | Igual |
| Situação | Não existe no CA | Interrompida | Fica: só existe no Frivo (envio que parou no meio) |
| Alertas do sino | Nomes da faixa acima | NFS-e não aceitas, NFS-e aguardando a prefeitura, NFS-e autorizadas | **Corrigido** para NFS-e com falha, NFS-e em transmissão, NFS-e emitidas |
| Ações da nota | Falta print | Reconsultar status, Atualizar status | **Corrigido** para Reconsultar situação e Atualizar situação |
| Nota aberta (print) | Informações da Nota Fiscal, Informações do Cliente, Totais da nota fiscal | Os mesmos, com maiúscula só no começo | Fica: regra de maiúsculas do guia |
| Nota aberta, botões (print) | Cancelar, Salvar rascunho, Emitir nota | Salvar rascunho, Emitir a nota | Igual |

## Orçamentos, contratos e tabelas de preços (Conta Azul)

| Tela | Conta Azul | Frivo | Resultado |
|---|---|---|---|
| Novo orçamento, 1º bloco (print) | Informações | Identificação | **Corrigido** |
| Novo orçamento, tipo (print) | Tipo da venda: Orçamento, Venda avulsa, Venda recorrente (contrato) | Os mesmos | Igual |
| Novo orçamento, campo (print) | Validade do orçamento | Validade | **Corrigido** |
| Novo orçamento, campos (print) | Situação da negociação, Número do orçamento, Data do orçamento, Previsão de entrega | Não estão no formulário | Não é nome: o código, a data e a situação saem sozinhos |
| Novo orçamento, itens (print) | Um bloco Itens | Serviços e Produtos | Fica: o Frivo separa, porque o serviço traz os materiais |
| Novo orçamento, recorrência (print) | Configurações de recorrência, Repetir venda a cada, Dia da geração das vendas, Data da primeira venda, Data de término, Vigência total | Os mesmos | Igual |
| Orçamento e contrato, sair com alteração (print) | Descartar edições?, Voltar à edição, Descartar edições | Sair sem salvar?, Continuar editando, Sair sem salvar | **Corrigido** |
| Contrato: lista, filtro, formulário, janela, avisos e histórico | Situação | Status | **Corrigido**: decisão de 22/12 ("no contrato, Situação") |
| Novo contrato (print) | Data de início, Data de término | Início da vigência, Fim da vigência | **Corrigido**, também no contrato aberto e no filtro da lista |
| Novo contrato (print) | Vigência total | Duração da vigência | **Corrigido** |
| Novo contrato (print) | Repetir venda a cada, Dia da geração das vendas | Repetir a cada, Dia da geração das cobranças | Fica: o contrato do Frivo gera cobrança, não venda (`docs/contratos/pr2-faturamento.md`) |
| Novo contrato (print) | Data da primeira venda | 1º vencimento | Fica: é outra data, a do vencimento (`docs/contratos/pr2-faturamento.md`) |
| Novo contrato (print) | Categoria financeira, Centro de custo, Classificação, Informações de pagamento | Os mesmos | Igual |
| Novo contrato (print) | Vendedor responsável | Vendedor, no alto da tela | Fica: decisão COM-1.2 |
| Contratos, faixa (doc) | Encerrados, Vencidos, Vencendo, Ativos, Todos | Os mesmos | Igual |
| Financeiro, Vendas, Compras, Estoque e Clientes, botão dos filtros (print) | Mais filtros, com a seta, na linha da busca | Filtros | **Corrigido** (13): Mais filtros abre o menu com os nomes; o escolhido abre o campo, vale na hora e vira etiqueta com ×. Com um filtro só, ele fica à vista e o botão não existe. No operacional vale o jeito do Field |
| Orçamentos, coluna, orçamento aberto e planilhas (doc) | Número | Código na tela, Identificador e Código nas planilhas | **Corrigido** (13): Número em todos |
| Orçamentos, coluna (doc) | Data | Criado | **Corrigido** (13) |
| Orçamentos, planilha da seleção (doc) | Situação | Status | **Corrigido** (13) |
| Orçamentos, topo (doc) | Nova venda de produto, Nova venda de serviço, Novo orçamento | Novo orçamento | Não é nome: no Frivo a venda começa pelo orçamento |
| Orçamentos, faixa (doc) | Cancelados, Previstos, Aprovados, Total | Aprovados, Vencidos, Recusados, Total do período | Fica: situações do orçamento do Frivo |
| Contratos, colunas (print) | Data de início, Data de término | Início, Término | **Corrigido** (13) |
| Contratos, planilha da seleção (print) | Situação, Data de início, Data de término | Status, Início, Fim, Periodicidade | **Corrigido** (13), com Frequência, o nome do filtro |
| Renovar contrato (print) | Data de término | Fim atual da vigência, Novo fim da vigência | **Corrigido** (13) para Data de término atual e Nova data de término |
| Contrato vencendo no portal (print) | Data de término | Fim da vigência | **Corrigido** (13) |
| Planilha de importação de contratos (print) | Data de início, Data de término | Início da vigência, Fim da vigência | **Corrigido** (13) no texto de ajuda; a planilha antiga continua aceita |
| Filtros de contratos, medições e pedidos, opção vazia | Falta print | Toda frequência, Todos tipos, Todos clientes, Todos compradores, Toda origem | **Corrigido** (13) para Todas as frequências, Todos os tipos, Todos os clientes, Todos, Todas |
| Nova tabela de preços (print) | Nome da tabela de preços | Nome | **Corrigido** |
| Nova tabela de preços (print) | Regra de ajuste de preços, Operação | Regra automática, Sobre o catálogo | **Corrigido** |
| Nova tabela de preços (print) | Somar, Subtrair | Acréscimo, Desconto | Fica: no Frivo a regra é só percentual |
| Nova tabela de preços (print) | Data de início de vigência, Data de término de vigência | Vale a partir de, Vale até | **Corrigido** |
| Nova tabela de preços (print) | Salvar como rascunho, Salvar e ativar | Salvar rascunho, Salvar e ativar | **Corrigido** |
| Histórico do orçamento e do pedido de compra | Situação | Status alterado | **Corrigido** para Situação alterada |

## Produtos, estoque, compras e cadastros (Conta Azul)

| Tela | Conta Azul | Frivo | Resultado |
|---|---|---|---|
| Produtos, campo | Valor de venda | Valor padrão | **Corrigido** pela sessão Cadastros (Pacote R), também no cadastro rápido; a coluna é Valor (R$) |
| Serviços, campo | Valor de venda | Valor padrão | **Corrigido** pela sessão Cadastros (Pacote R) |
| Produtos e Estoque, coluna (doc) | SKU | Cód. | **Corrigido** (14): SKU nas listas, na contagem e na etiqueta. No cadastro do produto o campo se chama Código (SKU); ele chega com o 35231478/frivo#1497 |
| Produtos, coluna (doc) | Formato, Estoque disponível, Situação | Formato, Disponível (no Estoque), abas Ativos, Inativos e Todos | Igual no nome |
| Estoque, título (doc) | Situação de estoque | Estoque | Fica: menu aprovado em 16/12 |
| Estoque, abas (doc) | Disponível, Reservado, Esgotado, Todos | Os mesmos | Igual |
| Estoque, coluna (doc) | Preço de venda | Preço | **Corrigido** (13) |
| Estoque, colunas (doc) | Reservado, Disponível, Custo total | Os mesmos, e Custo médio | Igual |
| Estoque, botão da linha e janela (doc) | Nova movimentação | Lançar, Lançar estoque, Lançar outro, Tipo de lançamento | **Corrigido** (13): Movimentar na linha, Nova movimentação na janela, Tipo de movimentação e Salvar |
| Estoque, operações (doc) | Adicionar entrada, Adicionar saída, Ajuste de custo médio | Entrada, Saída, Ajuste, Custo médio | Fica: são as abas da janela Nova movimentação |
| Estoque, topo (doc) | Novo inventário, Exportar | Novo inventário, Exportar para o Excel | Igual |
| Compras: pedidos, recorrentes e notas de compra | Falta print | Pedidos de compra, Recorrentes, Notas de compra | Falta print |
| Clientes, topo e situação (doc) | Cadastrar cliente; Ativo, Inativo | Novo cadastro; Inativos | Fica: a tela agora reúne clientes e fornecedores (cadastro único, 22/12), e o botão vale para os dois |

## Operacional (Field)

| Tela | Field | Frivo | Resultado |
|---|---|---|---|
| Menu (print) | Atividades, Linha do tempo, Mapa, Ordens de serviço, Orçamentos, Contratos, Clientes, Equipamentos, Veículos, Colaboradores, Relatórios | Os mesmos; Clientes virou Clientes e fornecedores (22/12) | Fica: a tela mostra os dois |
| Menu (print) | Calendário | Agenda | Fica: decisão do guia, repetida em 16/12 |
| Menu (print) | Localizações | Locais | Fica: Local é o nome do guia |
| Menu (print) | Estoques, Ativos, Cadastros | Estoque, Equipamentos e Frota, Configurações | Fica: menu aprovado em 16/12 |
| Listas, topo (print) | Colunas | Colunas | Igual |
| Listas, topo (print) | Filtrar, Atualizar | Filtros, sem Atualizar | **Corrigido** (14): Filtrar em todo o operacional. Sem Atualizar: a lista se atualiza sozinha |
| Gaveta de filtros (print) | Filtros, abas Todos e Salvos, marcador para salvar, estrela e seta em cada filtro | Filtros, abas Todos e Favoritos, estrela e seta, Pesquisar filtros | **Corrigido** (14): abas Todos e Salvos, Salvar filtros no alto; a estrela sobe o filtro para o topo. Pesquisar filtros continua |
| Gaveta de filtros, nome de cada filtro (print) | Por identificador, Por descrição, Por tipo de OS | Identificador, Descrição, Tipo de OS | Fica: o título da gaveta já diz Filtros |
| Listas, exportar (print) | Exportar, Exportar Excel | Exportar para o Excel, no Mais ações | Fica: decisão de 12/12 |
| Listas, rodapé (print) | Itens por página, Exibindo 1-25 de N | Itens por página, 1–25 de N | Igual no nome |
| OS, lista, coluna e filtro (print) | Identificador | Número | **Corrigido**. A OS aberta e as Atividades já diziam Identificador |
| OS, lista, coluna (print) | Tipo | Tipo de OS | Fica: é o nome do campo na OS aberta, nos dois sistemas |
| OS, lista, coluna e filtro | Falta print | Status | Fica até o print: `docs/linguagem/passada-modulos.md` |
| OS aberta, abas (print) | Geral, Formulários, Vínculos, Produtos, Serviços, Despesas, Movimentações, Anexos, Orçamentos, Comentários, Histórico | Os mesmos, e Cobrança | Igual. Cobrança só existe no Frivo |
| OS aberta (print) | Compartilhar, Exportar em PDF, Mais opções, Prazo, Descrição, Acordo de atendimento | Os mesmos | Igual |
| OS aberta (print) | Etiquetas | Marcadores | Fica: decisão de 10/12; Etiqueta é o adesivo com QR |
| OS aberta, atividade (print) | Data/hora do agendamento | Data/hora agendada, ao criar e editar | **Corrigido**. O cartão da atividade já usava o nome do Field |
| OS aberta, atividade (print) | Duração estimada, Duração real, Observação, Nova atividade | Os mesmos | Igual |
| OS aberta, comentários (print) | Comunicação interna, Comunicação externa, Comentar para, Adicionar anexo, Responder | Os mesmos | Igual |
| OS aberta, serviços (print) | Nenhum serviço adicionado., Adicionar serviço | Os mesmos | Igual |
| Atividades (print) | Ver hoje, Otimizador, Identificador, Data do agendamento, Cliente, Localização, Editar | Os mesmos | Igual |
| Equipamentos, coluna (print) | Criado em | Cadastrado em | **Corrigido** |
| Equipamentos, colunas (print) | Início da garantia | Igual | Igual |
| Equipamentos, colunas (print) | Número de série, Nome do modelo, Fim da garantia | Equipamento, Identificação, Garantia | Fica: três colunas juntam os dados do Field (`docs/os-field/cliques-cadastros.md`) |
| Equipamentos, campo (print) | Número de série | Nº de série | Fica: abreviação usada em todas as telas, no app e na etiqueta |
| Equipamentos, filtro (print) | Status | Status | Igual |
| Clientes, colunas (print) | Nome, CPF/CNPJ, Primeira visita, Última visita, Total de visitas, Média de avaliação | Os mesmos, mais Tipo (cliente, fornecedor); Primeira visita começa oculta | Igual |
| Clientes, topo (print) | Customizados, Importar Conta Azul | Não existem | Não é nome: o Frivo não tem os dois |
| Colaboradores, coluna, filtro e campo (print) | Situação | Status | **Corrigido** |
| Colaboradores, segundo filtro | Não existe no Field | Situação, para férias e documentos | **Corrigido** para Avisos, o nome da coluna. Dois filtros ficariam com o mesmo nome |
| Colaboradores, colunas (print) | CPF/CNPJ, E-mail, Admissão, Demissão | CPF, E-mail, Admissão, Demissão | Igual. Colaborador só tem CPF |
| Veículos, coluna e filtro | Falta print | Status | Fica: `docs/linguagem/passada-modulos.md` |
| Veículos, segundo filtro | Falta print | Situação, para documentos e revisão | **Corrigido** para Avisos, o nome da coluna |
| OS, planilhas (print) | Identificador | Número | **Corrigido** (13) |
| OS, planilha da seleção | Falta print | Aberta em, Concluída em | **Corrigido** (13) para Data de abertura e Data de conclusão, os nomes da outra planilha |
| OS, filtro | Falta print | Técnico responsável; a coluna é Responsável | **Corrigido** (13) para Responsável |
| Atividade, mensagens e histórico (print) | Situação | Status da atividade | **Corrigido** (13) |
| Cumprimento de prazos, coluna (print) | Identificador | Nº | **Corrigido** (13) |
| Linha do tempo e Mapa, quem executa (print) | Colaborador | Técnico | **Corrigido** (14): Colaborador no filtro, na coluna e nos avisos (decisão de 23/12) |
| Equipamentos, etiqueta do filtro Local | Localização | Unidade: nome | **Corrigido** (13) para Local: nome |
| Perfis de acesso (doc) | Grupos de permissões | Perfis de acesso | Fica: decisão de 11/12 (`docs/os-field/cliques-cadastros.md`) |
| Perfis de acesso, coluna (doc) | Status | Situação | Fica: Situação é a palavra do guia quando não há regra do módulo |
| PMOC, coluna, filtro e etiqueta | Não existe no Field | Status | **Corrigido** (13) para Situação |
| QR Codes, coluna, filtro e etiqueta | Não existe no Field | Status; a planilha dizia Situação | **Corrigido** (13) para Situação |
| Checklists de veículo, coluna e detalhe | Não existe no Field | Status; o checklist diário dizia Situação | **Corrigido** (13) para Situação |
| Cliente aberto, abas (doc) | Geral, Atendimento, Modelos, Anexos, Campos customizados, Histórico | Geral, Anexos, Histórico, Portal, Comunicação | Não é nome: Modelos e Campos customizados não existem no Frivo; Atendimento está no Histórico (decisão de 17/12) |
| Equipamento aberto, abas (doc) | Geral, Anexos, Atendimento, Histórico | Os mesmos, e Visão geral e Formulários | Igual |
| Colaborador aberto (doc) | Inativar, Demitir, Habilidades, Jornada | Os mesmos, e Readmitir | Igual |
| Orçamento aberto, abas (doc) | Geral, Itens, Anexos, Histórico | Os mesmos | Igual |
| Linha do tempo, opções (print) | Permitir arrastar atividades, Atualizar periodicamente | Permitir arrastar atividades, Atualizar a cada minuto | **Corrigido** (14): Atualizar periodicamente |
| Linha do tempo, opção (print) | Aplicar horário ao arrastar atividades sem hora marcada | Não existe | Não é nome: no Frivo a atividade sem hora já recebe o horário ao ser arrastada |
| Mapa, topo e opções (print) | Otimizador, Filtrar, Atualizar, Nova atividade, Hoje, Opções, Tela cheia | Filtrar, Atualizar, Hoje, Tela cheia | Igual nos que existem |
| Mapa, legenda (print) | Pendente, Agendada, Em deslocamento, Em andamento, Impedida, Concluída, Cancelada | As mesmas | Igual |
| Calendário, título (print) | Calendário de atividades | Agenda | Fica: decisão do guia, repetida em 16/12 |
| Calendário, visualização (print) | Visualização por semana; Dia, Semana, Mês; Mostrar fins de semana | Dia, Semana, Mês | Igual nos que existem |
| Calendário, atividades sem data (print) | Atividades pendentes | Sem agendamento, na lista de OS | Não é nome: o Frivo mostra essas OS na lista, não na Agenda |
| Atividades do dia (print) | Atividades do dia, Otimizador de rotas, Filtrar, Nova atividade | Atividades com Ver hoje, Otimizador de rotas, Filtrar | Igual no nome. A lista do dia é o Ver hoje |
| Solicitações (print) | Lista, Quadro, Mais filtros e atalhos (Por situação, Por identificador, Por tipo de OS, Por abertura, Por responsável), Gerenciar, Nova solicitação | Solicitações na gaveta da Agenda e em Atendimento | Não é nome: o Frivo não tem a tela. Só nela o Field escreve Mais filtros |
| Solicitações, situação (print) | Pendente | Pendente | Igual |
| App do colaborador | Falta print | Todas as telas | Falta print. O app foi revisto só contra o glossário (`docs/linguagem/passada-app-campo.md`) |
| Formulários, topo (print) | Exportar modelo, Exportar para Excel, Duplicar, Arquivar | Exportar modelo, Exportar planilha, Duplicar, Arquivar | **Corrigido** para Exportar para o Excel, o nome das outras listas |
| Formulários, abas e campos (print) | Formulário, Vínculos, Histórico, Definições gerais, Nome, Visibilidade, Descrição, Formulário avaliado | Os mesmos | Igual |
| Formulários, tipos de pergunta (print) | Resposta curta, Resposta longa, Numérica, Múltipla seleção, Seleção única, Lista, Data, Hora, Assinatura, Imagem, Múltiplas imagens, Telefone, Moeda, E-mail, Documento | Os mesmos | Igual. Sim / Não só existe no Frivo |

## Prints que faltam

Com estes prints, a comparação fecha.

**Conta Azul**

1. Lista de Orçamentos e vendas: topo, faixa, colunas e Ações aberto.
2. Lista de Contratos: Mais filtros aberto e Ações aberto.
3. Conta marcada como perda: o nome da ação que desfaz.
4. Notas fiscais de serviço: Ações aberto em uma nota emitida e em uma com falha.
5. Notas fiscais de produto: a lista.
6. Produtos, Situação de estoque e Compras: lista e formulário.
7. Aviso que aparece depois de salvar uma receita, um contrato e um orçamento.

**Field**

1. Lista de OS com o menu Colunas aberto.
2. Lista de Veículos e o cadastro de um veículo.
3. Cadastro de um equipamento e de um colaborador.
4. Aviso que aparece depois de salvar uma OS.
5. App do colaborador: início, OS do dia, execução e conclusão.

## Decidido em 23/12

1. **Filtros:** dois jeitos, um por módulo. Operacional, como no Field: Filtrar e a gaveta. Financeiro, Vendas, Compras, Estoque e os cadastros, como no Conta Azul: Mais filtros e o menu com os nomes, sem painel e sem Aplicar filtros. `tests/unit/filtros-por-modulo.test.ts` reprova a tela que trocar.
2. **Conta vencida:** Em aberto, com a barra vermelha e "venceu há N dias".
3. **Quem executa a OS:** Colaborador.
4. **Código do produto:** Código (SKU) no cadastro, SKU nas listas.
