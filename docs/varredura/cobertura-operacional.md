# Cobertura do operacional: mapa por módulo, tela e ação

Frente "Caçador do operacional", pedido do Edione. Meta: nenhuma ponta solta no operacional. Isso inclui:
- botão que não faz nada;
- cadastro sem editar ou excluir;
- filtro que não filtra;
- número que não bate com a lista;
- tela que quebra no celular;
- texto com cara de IA.

Este documento é vivo: cada rodada de testes marca mais células e cada correção ganha o número do PR.

## 0. Como ler

**Colunas de cada tabela:**
- Criar, Ver, Editar.
- Excluir/inativar.
- Buscar.
- Filtros: cada cartão da gaveta "Filtros", aplicado e conferido contra a lista.
- Ordenar: cada cabeçalho clicado, com a ordem conferida.
- Exportar.
- Imprimir/PDF.
- "...": os itens do menu "Mais ações" ou "Mais".
- Permissão: o que vê o perfil sem acesso.
- 1440 e 390: a tela no computador e no celular.

**Marcas nas células:**
- **ok**: testado e funciona.
- **VO-xx**: achado; veja a seção 2.
- **D-xx**: decisão pendente; veja a seção 3.
- **—**: não se aplica a esta tela.
- **falta**: ainda não testado nesta rodada.

## 1. Como foi feito

- **Base:** QA local `frivo_qa`, empresa fictícia "Polar Climatização". Tem 8 clientes, 46 equipamentos com QR, 95 OS (49 no mês), 98 atividades, 7 contratos, 1 PMOC, 6 orçamentos, 15 produtos em estoque, 7 colaboradores e 3 veículos. Nenhum dado real; nada contra a produção.
- **Usuários:**
  - Marina: ADMIN.
  - Rafael: técnico.
  - Paula: perfil "Só financeiro (QA)", criado só na base local para a coluna Permissão.
- **Servidores:** build de produção da master (`next start`) como "antes" e servidor de desenvolvimento do branch da correção como "depois".
- **Robôs** (fora do repositório, só na sessão):
  - panorama de 82 rotas em 1440 e 390, com status, erro de página, rolagem lateral, textos de 110+ caracteres, "você" e frases de IA;
  - matriz: em cada tela, o que existe de criar, buscar, filtros, ordenar, exportar, imprimir, editar, inativar e os itens do "...";
  - filtros: aplica cada cartão e compara a lista com a base;
  - números: clica em cada número do Painel e confere a lista de destino;
  - ações: clica em Exportar e espera o download; clica em cada cabeçalho ordenável e confere a ordem;
  - cliques: varre botões e links e marca "nada aconteceu". Tudo o que o robô marca é conferido com print antes de virar achado.
- **Referência:** o Field Control (os prints do Edione ainda não chegaram) e os padrões do repositório (`docs/os-field`, `docs/varredura-16-12`).

## 2. Achados

| Código | Gravidade | Tela | O que | Como reproduzir | Situação |
|---|---|---|---|---|---|
| VO-01 | Média | Agenda | O total do mês contava cartões, não OS: a OS com duas atividades no mês contava duas vezes (51 na Agenda e 49 na lista de OS) | Abrir a Agenda em dezembro e comparar o total com a lista de OS do mês | PR #1047 |
| VO-02 | Baixa | QR Codes | O número ao lado do título ignorava busca e filtro: buscar "lg s4" deixava 0 ou 1 linha e o título seguia em 46 | QR Codes, buscar algo que não existe | PR #1048 |
| VO-03 | Baixa | Equipamento e Veículo (novo, editar); relatório da OS | Instrução de 2 linhas na galeria e no CRLV por foto; "Faltam 1 campo(s) obrigatório(s)"; "1 de 2 e-mail(s) não saíram" | Abrir Novo equipamento e rolar até as fotos | PR #1052 |
| VO-04 | Média | Clientes | A coluna "Nome" mostra o fantasia, mas a ordem era pela razão social: "Edifício Atrium Office" vinha logo depois de "Academia" | Abrir Clientes (ordem padrão) | PR #1056 |
| VO-05 | Média | Estoque e Veículos | "Importar planilha" sem "Exportar para o Excel", embora a planilha já saísse do servidor | Mais ações em Estoque ou Veículos | PR #1062 |
| VO-06 | Baixa | Equipamentos (1440); Configurações › Categorias de produto e Cargos (390) | Erro de hidratação do React (#418) ao abrir a tela, intermitente: 3 vezes em cerca de 100 aberturas, sem repetir em 25 tentativas seguidas | Abrir a tela várias vezes e olhar o console | Em observação. Suspeita: `haQuanto` (lista de equipamentos) usa `Date.now()` no `title`. Sem correção até reproduzir |
| VO-07 | A confirmar | Listas com cabeçalho ordenável no servidor (Orçamentos, Clientes) | No build de produção local, cerca de 1 em 3 cliques no cabeçalho não muda a ordem. O clique chega, o servidor responde em 100 ms, mas a URL não muda (duas requisições RSC por clique). No servidor de desenvolvimento, 4 em 4 cliques funcionam | Orçamentos, clicar 4 vezes em "Valor" | Falta confirmar num build novo da master antes de abrir correção |
| VO-08 | Média | Filtro Cliente de OS, Atividades, Agenda, Equipamentos, Orçamentos (e Contratante) e Contratos | As opções mostram o fantasia, mas vinham na ordem da razão social: Academia, Edifício, Casa, Clínica... | OS › Filtros › Cliente | PR #1066 |
| VO-09 | Baixa | App do técnico › equipamento da OS | O texto para leitor de tela do progresso conta as fotos de antes e depois ("0 de 20"); o rodapé não ("Faltam 18") | Abrir um equipamento com fotos mínimas no tipo de OS e ler `[data-progresso]` | Aberto. Só leitor de tela; a barra visível não mostra número |
| VO-10 | Baixa | App do técnico › Chat (390) | O placeholder "Escreva para o escritório" sai cortado ("Escreva para o escritóri"); com nome personalizado corta mais | Chat no celular de 390 | Aberto. Os testes `chat-1-*` travam o texto; encurtar pede decidir a redação |
| VO-11 | Baixa | Inativar de cadastro (Configurações e cadastros com o aviso de impacto) | "Não está em uso em nenhum registro." aparecia na caixa âmbar de alerta, como se houvesse risco | Configurações › Marcadores, Inativar um marcador sem uso | PR #1076 |
| VO-12 | Média | Linha do tempo | O total "N atividades em dd/mm" ignorava os filtros de Técnico e Equipe: com Rafael, 2 cartões na tela e "4 atividades" no topo | Linha do tempo de hoje, Filtros, Técnico = Rafael Moura | PR #1077 |
| VO-13 | Baixa | Configurações › Formulários (novo) | Com uma pergunta na tela e sem texto, o Salvar dizia "Adicione pelo menos uma pergunta." | Novo formulário, Em branco, "Sim / Não / Atenção", Salvar | PR #1081 |

**Falsos positivos do robô**, conferidos com print e descartados:
- Agenda: "Tipo de OS" e "Técnico" abrem a lista, que não tem `role=listbox`.
- Nova OS: "Abrir calendário" abre o seletor nativo do navegador, que não aparece sem tela.
- Clientes: "Copiar CNPJ" mostra o aviso quando a área de transferência responde, e sem tela ela não responde.
- Fichas abertas em camada (OS, cliente, equipamento, orçamento, colaborador): o robô também via os botões da lista por baixo da camada.

## 3. Decisões (mudam regra ou comportamento; com a minha recomendação)

**D-01. Textos do cumprimento de prazos (PDF ao cliente).**
- O problema: a legenda "causa do cliente" tem 260 caracteres. As notas têm frases como "não afirmamos um atraso que ninguém mediu" e "nada é escondido". O texto vai para o cliente e os testes `prazos-pr5*` travam a redação.
- Recomendação: encurtar para uma linha cada. Por exemplo: "Atraso por causa do cliente: não conta contra o prazo." e "Sem registro de horário: fora da conta." Atualizar os testes junto.

**D-02. Exportar: lista filtrada ou cadastro inteiro.**
- O problema: OS, Atividades e Orçamentos exportam o que a tela mostra, com o filtro. Clientes, Equipamentos, Colaboradores, Estoque e Veículos baixam o cadastro inteiro, na planilha de reimportação. A pessoa filtra 3 clientes e recebe 8.
- Recomendação: manter a planilha de reimportação, mas com o nome do que ela é ("Baixar o cadastro (planilha de importação)"), e acrescentar "Exportar esta lista" respeitando o filtro, como em OS.

**D-03. Contratos e PMOC sem exportar.**
- O problema: a planilha deles só cadastra (o modelo vem vazio), e a lista não tem exportar.
- Recomendação: acrescentar "Exportar esta lista" (número, cliente, vigência, valor, situação), como em OS.

**D-04. "Mostrar inativos" com dois sentidos.**
- O problema: em Clientes mostra só os inativos (anotação do Edione). Em PMOC e Estoque, junta os inativos à lista.
- Recomendação: o mesmo sentido em todas as listas. O de Clientes, "só os inativos", é o que o Edione pediu; levar para as outras.

**D-05. Coluna "Cliente" em OS, Orçamentos, PMOC e Contratos.**
- O problema: conferido no código, as quatro mostram o fantasia e ordenam por `cliente.nome` (razão social). A exportação de OS também. Na base de QA, 7 de 8 clientes têm fantasia diferente da razão social, então a ordem parece aleatória.
- Por que é decisão: a lista de OS é paginada no banco. Ordenar em memória, como no VO-04 (Clientes), lê todas as OS da empresa a cada clique.
- Recomendação: uma coluna `nome_exibido` em `clientes` (SQL aditivo, preenchida com o fantasia ou a razão social e mantida ao salvar), e todas as listas ordenando por ela. O VO-04 passa a usar a coluna também.

**D-06. App do técnico: instruções de instalação no iPhone.**
- O problema: no primeiro acesso, o passo "Instale o app" só tem "Agora não". O como instalar (Compartilhar › Adicionar à Tela de Início) fica escondido no (i).
- Recomendação: no iPhone, mostrar os dois passos à vista, com o ícone de Compartilhar, e deixar "Agora não" como secundário.

**D-07. Sino: "Serviços confirmados pelo cliente" com muitos avisos.**
- O problema: o item mostra 32, mas o clique abre só a OS da confirmação mais recente, e cada OS aberta apaga um aviso. Para zerar, a pessoa abre 32 OS sem uma lista que as reúna. Os outros itens do sino seguem a regra "um abre o registro, vários abrem a lista" (`umOuLista`).
- Recomendação: um filtro na lista de OS, "Confirmadas pelo cliente, não vistas", e o item usando `umOuLista`: com 1, abre a OS; com mais, a lista filtrada. Mais um "Marcar todos como vistos" na lista.

**D-08. Kit de material sem nenhum item.**
- O problema: em Configurações › Kits de material, o kit salva só com o nome e fica "Nenhum item". Num serviço, ele entra na composição e não baixa nada. As Etapas com prazo, no mesmo painel, já pedem "Adicione ao menos uma etapa."
- Por que é decisão: a regra de hoje (`itensKitSchema`) aceita a lista vazia. Pode haver quem crie o kit primeiro e monte os itens depois.
- Recomendação: pedir ao menos um item ao salvar ("Adicione ao menos um produto ao kit."), como nas Etapas.

## 4. Mapa

### 4.1 Painel e Agenda

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Painel (`/dashboard`) | ok ("Novo") | ok | — | — | — | — | — | — | — | — | ok (perfil financeiro vê a Visão geral dele) | ok | ok |
| Painel: números | — | ok (3 de hoje, 2 em execução, 9 atrasadas e 0 solicitações batem com a lista de destino) | — | — | — | — | — | — | — | — | — | ok | ok |
| Agenda (`/calendario`) | ok ("Nova OS neste dia" abre a OS no dia) | ok | — | — | — | ok (Tipo de OS, Técnico) | — | — | — | — | ok ("Sem permissão") | VO-01 | ok |

### 4.2 Ordens de serviço

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Lista (`/ordens`) | ok | ok | ok (lápis) | ok (Cancelar OS) | ok | ok (16 de 17 cartões aplicados e conferidos; Abertura falta); opções de Cliente: VO-08 | ok (Número, Status, Abertura, Prevista, Prioridade); Cliente: D-05 | ok (CSV com o filtro) | — | ok | ok | ok | ok |
| Nova OS (`/ordens/nova`) | ok | — | — | — | — | — | — | — | — | — | ok | ok | ok |
| Ficha: cabeçalho | — | ok | ok (Editar a OS) | ok (Cancelar, Arquivar) | — | — | — | — | ok (Exportar em PDF) | falta | ok | ok | ok |
| Ficha › Geral | ok (Nova atividade, Planejar visitas) | ok | ok (resumo, cliente, local, atividade) | ok (Arquivar atividade; não clicado) | — | — | — | — | — | — | falta | ok | falta |
| Ficha › Formulários | ok (Responder abre a execução) | ok (2 formulários) | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Ficha › Vínculos | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Ficha › Produtos | ok (Registrar uso do produto; item entra e o total soma) | ok | ok (lápis: quantidade 2, total recalculado) | ok (lixeira com confirmação) | — | — | — | — | — | — | falta | falta | falta |
| Ficha › Serviços | ok (Adicionar serviço, Linha livre) | ok (Previsto e executado) | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Ficha › Despesas | ok (Adicionar despesa) | ok | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Ficha › Movimentações | ok (Conferir materiais; Solicitar compra abre o pedido) | ok | — | — | — | — | — | — | — | — | falta | ok | falta |
| Ficha › Anexos | ok (Adicionar anexo: foto ou documento) | ok (vazia) | — | falta | ok | — | — | — | — | — | falta | ok | falta |
| Ficha › Orçamentos | ok (Adicionar orçamento; Vincular existente avisa que não há) | ok (vazia) | — | — | — | — | — | — | — | — | falta | ok | falta |
| Ficha › Comentários | ok (interna, externa, entre equipes) | ok | falta | falta | — | — | — | — | — | — | falta | ok | falta |
| Ficha › Histórico | — | ok (Por dia, Resumo; Tudo, Atendimento, Valores, Sistema) | — | — | — | ok | — | — | — | — | falta | ok | falta |
| Ficha › Cobrança | falta | ok | — | — | — | — | — | — | — | — | falta | ok | falta |
| Relatório da OS | — | ok | — | — | — | — | — | — | ok (Imprimir / PDF) | — | ok | ok | ok |
| Etapas com prazo | — | ok (lista vazia na base) | — | — | — | falta (Status, Modelo) | — | — | — | — | ok | ok | ok |
| Cumprimento de prazos | — | ok | — | — | — | ok (Contrato: 3 de 23); Cliente falta | — | — | ok (PDF do cliente) | ok | ok | D-01 | ok |
| Conferir materiais | — | ok (vira filtro da lista de OS) | — | — | ok | ok | — | ok | — | ok | ok | ok | ok |

### 4.3 Atividades e Orçamentos

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Atividades (`/atividades`) | ok (Nova OS) | ok (98, 50 por página) | ok (abre a OS) | — | ok | ok (Cliente 12, Situação concluída 61, Agendamento 18/12: 4, Arquivadas 0: iguais ao banco); opções de Cliente: VO-08 | ok (Identificador, Data, Cliente) | ok (CSV) | — | ok (Exportar, Otimizador de rotas) | ok | ok | ok |
| Orçamentos (lista) | ok | ok | ok | ok (Cancelar orçamento) | ok | ok (7 cartões; Cancelados ok) | VO-07 (Código, Situação, Valor ok; Nome e Criado perderam cliques); Cliente: D-05 | ok (CSV) | ok (PDF por linha) | ok | ok | ok | ok |
| Orçamento: novo e editar | ok | ok | ok | ok (excluir item) | — | — | — | — | — | — | ok | ok | ok |
| Orçamento: ficha | — | ok | ok | ok (Cancelar) | — | — | — | — | ok | falta | ok | ok | ok |

### 4.4 Clientes

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Lista (`/clientes`) | ok | ok | ok (lápis) | ok (Inativar) | ok | ok (Segmento; Só inadimplentes: 3; Mostrar inativos: 0, sem inativo na base) | VO-04 (Nome); ok (CPF/CNPJ, Primeira visita, Última visita, Total de visitas) | D-02 | — | ok (Importar, Exportar, Ver no mapa) | ok | ok | ok |
| Novo e editar | ok | — | ok | — | — | — | — | — | — | — | ok | ok | ok |
| Ficha: cabeçalho | ok (Novo) | ok | ok | ok (Inativar) | — | — | — | — | ok (Imprimir) | falta | ok | ok | ok |
| Ficha › Geral, Anexos, Histórico, Portal, Comunicação, Atividades, Ordens de serviço, Cadastro, Tudo o que aconteceu | falta | falta | falta | falta | — | — | — | — | — | falta | falta | falta | falta |
| Locais do cliente | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Contatos do cliente | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Equipamentos do cliente | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |

### 4.5 Equipamentos, PMOC e ARTs

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Equipamentos (lista) | ok | ok | ok | ok (Inativar) | ok | ok (10 cartões; QR "sem" dá 0) | ok (Equipamento, Cliente e local, Garantia, Último atendimento) | ok (Excel; D-02) | — | ok (Importar, Exportar, QR Codes) | ok | VO-06 | ok |
| Novo e editar | ok | — | ok | — | — | — | — | — | — | — | ok | VO-03 | ok |
| Cadastro pela foto | ok | — | — | — | — | — | — | — | — | — | ok | ok (aviso de privacidade longo, mas necessário) | ok |
| Conferir cadastro | — | ok | falta | — | — | falta (Ver) | — | — | — | ok | ok | ok | ok |
| Ficha do equipamento | — | ok | ok | ok (Inativar) | — | — | — | — | falta (etiqueta) | falta | ok | ok | ok |
| PMOC (lista) | ok (Novo, Criar cópia) | ok | ok | ok (Inativar) | ok | ok (Inativos; D-04; Situação Rascunho 0; Atrasadas 0, a única PMOC está em dia) | falta (só 1 PMOC na base) | D-03 | — | ok | ok | ok | ok |
| PMOC: novo | ok | — | — | — | — | — | — | — | — | — | ok | ok | ok |
| PMOC: ficha | ok (ART, laudo) | ok | ok | ok (Inativar) | — | — | — | — | ok (Baixar documento) | ok (Baixar documento, Voltar para rascunho, Renovar, Criar cópia, Inativar) | ok | ok | ok |
| PMOC › abas: Identificação, Equipamentos AVAC, Ambientes, Cronograma, Ocorrências, Histórico | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| ARTs | ok | ok (vazia) | falta | falta | ok | falta (Cliente, Encerradas) | — | — | — | ok (Renovação da ART) | ok | ok | ok |

### 4.6 Contratos (lado operacional) e Pendências técnicas

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Contratos (lista) | ok | ok | ok | ok (status) | ok | ok (Frequência anual: 0; Cancelados; Valor 2.000 a 5.000: 3; Início da vigência 1º semestre: 2; Cliente: 1, iguais ao banco); opções de Cliente: VO-08 | ok (Número, Valor, Término, Status); Cliente: D-05 | D-03 | — | ok (Relatório de manutenções, Reajustes a aplicar) | ok | ok | ok |
| Contrato: ficha | — | ok | ok | ok (Assinado: ativar) | — | — | — | — | falta | falta | ok | ok | ok |
| Contrato › abas: Contrato, Acompanhamento, OS do contrato, Escopo e locais, Faturamento, Planos de manutenção, Cronograma, RT/ART e documentos, Histórico | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |
| Pendências técnicas (`/ocorrencias`) | ok (Registrar pendência) | ok (vazia) | falta | falta | ok | falta (Situação, Etapa, Minhas) | — | — | — | — | ok | ok | ok |
| Pendências de hoje (`/pendencias`) | — | ok | — | — | — | — | — | — | — | — | ok (o perfil financeiro também abre: lista as pendências dele) | ok | ok |
| Retornos previstos | — | ok | — | — | ok | — | — | — | — | — | ok | ok | ok |

### 4.7 Estoque, Materiais e compras

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Estoque (lista) | ok (Lançar) | ok | — (movimento não se edita: corrige-se com ajuste) | ok (Inativos) | ok | ok (Situação, Inativos; Uso "Peça" dá 0, tudo é material) | ok (Código, Produto, Categoria, Unidade, Saldo, Local) | VO-05 | — | VO-05 | ok | ok | ok |
| Produto no estoque | ok (Lançar) | ok | — | — | ok | — | — | — | — | — | ok | ok | ok |
| Contagens | ok | ok (vazia) | falta | falta | — | — | — | — | — | — | ok | ok | ok |
| Notas de compra | ok (Importar NF) | ok (vazia) | falta | falta | ok | falta (Status, Data) | — | — | — | — | ok | ok | ok |
| A separar e A devolver | — | ok (vazias) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Pedidos de compra | ok (Novo pedido avulso) | ok (vazia) | falta | falta | ok | falta (Status, Origem, Abertos, Cancelados) | — | — | — | — | ok | ok | ok |
| Novo pedido | ok | — | — | ok (excluir item) | — | — | — | — | — | — | ok | ok | ok |

### 4.8 Equipes, Colaboradores e perfis

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Colaboradores (lista) | ok | ok | ok (lápis) | ok (Inativar) | ok | ok (Função: técnico de campo 6, responsável técnico 1; Status inativo 0; Cargo 2; Equipe 2; Aviso sem equipe 1) | ok (Colaborador, Cargo e função) | ok (Excel; D-02) | — | ok (Importar, Exportar, Equipes) | ok | ok | ok |
| Novo e editar colaborador | ok | — | ok | ok | — | — | — | — | — | — | ok | ok | ok |
| Equipes (`/equipes` leva a Colaboradores com Equipes) | falta | ok | ok (Editar equipe) | ok (Inativar) | — | — | — | — | — | — | ok | ok | ok |
| Perfis de acesso (em Configurações) | falta | falta | falta | falta | — | — | — | — | — | — | falta | falta | falta |

### 4.9 Frota e checklists

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Veículos (lista) | ok | ok | ok (lápis) | ok (Inativar) | ok | ok (Tipo "moto" dá 0; Status manutenção 0; Aviso documento vencido 0; Checklist pendente 2) | ok (Veículo; Ano igual para os 3 na base) | VO-05 | — | VO-05 | ok | ok | ok |
| Novo e editar veículo | ok | — | ok | ok (Inativar) | — | — | — | — | — | — | ok | VO-03 | ok |
| Checklist de veículo | ok (modelo; exigência, dias, modelo e veículo padrão salvos) | ok | falta | falta | — | — | — | — | — | — | ok | ok | ok |
| Configurações › Checklists de veículo | ok (Novo modelo) | falta | falta | falta | ok | — | — | — | — | — | ok | ok | ok |

### 4.10 Conversas, Sino, Mapa e linha do tempo, QR e etiquetas

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Conversas | falta | ok | — | — | ok | — | — | — | — | — | ok | ok | ok |
| Sino (avisos) | — | ok (50 = soma dos 8 itens; cada lista de destino mostra o mesmo número: orçamentos 2, OS sem técnico 2, atrasadas 9, checklists pendentes 2) | — | falta (marcar lido) | — | — | — | — | — | — | falta | ok | falta |
| Sino › "Serviços confirmados pelo cliente" | — | D-07 (32 no número, o clique abre só a OS mais recente) | — | — | — | — | — | — | — | — | — | ok | — |
| Mapa | ok (Nova atividade) | ok | — | — | — | ok (Técnico e Equipe tiram os pinos de fora; "Atividades do dia · 4" bate com os pinos e a lista) | — | — | — | — | ok | ok | ok |
| Linha do tempo | ok (Nova OS, também por técnico) | ok | — | — | — | VO-12 (Técnico e Equipe); ok (Tipo de OS; Situação = Concluída deixa 2, igual à base) | — | — | — | — | ok | ok | ok |
| QR Codes | — | ok | — | ok (Inativar) | ok | ok (Vínculo: vinculados e não vinculados; Status) | — | — | ok (Imprimir por linha) | — | ok | VO-02 | ok |
| Imprimir QR | — | ok | — | — | — | — | — | — | ok | — | ok | ok | ok |

### 4.11 Configurações do operacional

As rotas antigas (`/configuracoes/tipos-os`, `/servicos`, `/produtos`, `/marcadores` e as demais) levam à seção certa de `/configuracoes?aba=…`.

| Seção | Criar | Ver | Editar | Excluir/inativar | Buscar | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|
| Marcadores | ok | ok | ok | ok (Inativar: Ativos 3, Inativos 1; o "Excluir" pede confirmação); VO-11 | ok (busca das configurações) | ok | ok | ok |
| Tipos de OS, Serviços, Produtos, Motivos de pausa, Classificações da atividade, Tabelas de preços | ok | ok | ok | ok (Ativos e Inativos mudam na hora; some da lista de ativos) | ok (busca das configurações) | ok | ok | ok |
| Tipos de equipamento | ok (ao criar, segue para montar o checklist; nome repetido é barrado) | ok | ok | ok | ok | ok | ok | ok |
| Etapas com prazo | ok (pede ao menos uma etapa) | ok | ok | ok | ok | ok | ok | ok |
| Kits de material | D-08 (salva sem item) | ok | ok | ok | ok | ok | ok | ok |
| Formulários | ok (Em branco ou modelo pronto); VO-13 | ok | ok | ok (Inativar e Reativar) | ok | ok | ok | ok |
| Formulários por tipo, Impressão da OS, Retornos | — | ok | falta | — | ok | ok | ok | ok |
| Categorias de produto | ok | ok | ok | ok | ok | ok | ok | VO-06 |
| Cargos | ok | ok | ok | ok | ok | ok | ok | VO-06 |
| QR Code, Horário comercial | — | ok | falta | — | ok | ok | ok | ok |

### 4.12 App do técnico (online e offline)

Testado como Rafael (técnico) num celular de 390, com localização liberada. Para ter OS no dia, duas OS dele (OS-1247 e OS-1253) foram trazidas para hoje na base de QA local.

| Tela | Online | Offline | 390 |
|---|---|---|---|
| Primeiro acesso (dados, assinatura, localização, privacidade, pagamento, instalar, foto) | ok | — | ok; D-06 |
| Meu dia e Agenda (14 dias) | ok | ok (abre do aparelho) | ok |
| OS: chegada ("Cheguei", aviso de longe do endereço) | ok | ok | ok |
| Equipamento: fotos de antes e depois, "Tudo normal", medições, fotos pedidas, "Ver o que falta" | ok | ok | VO-09 |
| Concluir atividade: materiais, resumo automático, acompanhante | ok | ok ("concluída no celular, a enviar") | ok |
| Confirmação do cliente: assinatura e estrelas | ok | ok (fica "a enviar") | ok |
| Baixar PDF do relatório | ok (200, PDF com chegada, início e fim) | — | ok |
| Sincronização ao voltar a conexão | — | ok: 12 operações na fila; ao voltar, OS concluída, 17 respostas e 4 fotos no servidor | ok |
| Lançar despesa (tipo, valor, pagamento, foto do cupom), Corrigir e Excluir em Minhas despesas | ok | falta | ok |
| Ler QR | abre; sem câmera, cai em "Tirar foto do QR" | falta | ok |
| Chat com o escritório (sem OS e por OS) | ok | falta | VO-10 |
| Desempenho (escore, faixas, posição, bônus, atrasos) | ok | — | ok |
| Perfil (despesas, pagamento, dados, assinatura, avisos, rota, localização, sincronização) | ok | — | ok |
| Checklist de veículo (exigido ao abrir o app) | ok: abre direto no checklist do PLR0A01; OK/NOK, observação e "Hoje não vou usar o veículo" | ok: enviado sem rede, libera o app na hora e chega ao servidor ao voltar (FEITO) | ok |

## 5. Próximos passos desta frente

1. Abas das fichas de cliente, PMOC e contrato (varredura em andamento).
2. Configurações: Formulários por tipo, Impressão da OS e Retornos (salvar).
3. Filtros que ainda faltam (Etapas, Cumprimento) e o "marcar lido" do Sino.
4. Confirmar o VO-07 num build novo da master.
5. Quando sair `docs/varredura/robo/relatorio.md`, cruzar os achados do operacional com este mapa.

Observação de padrão: o "Inativar" dos cadastros usa "Voltar / Sim, inativar" e o "Excluir" usa "Cancelar / Excluir". Funcionam os dois; fica registrado para quem for padronizar os diálogos.
