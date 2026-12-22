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
- **Referência:** o Field Control e os padrões do repositório (`docs/os-field`, `docs/varredura-16-12`). Os prints do Field chegaram em 19/12 e cobrem estas telas: Início, Calendário (mês e semana), listas de OS, Atividades, Equipamentos e Veículos, o sino e três telas da OS. Eles servem só de referência: não entram no repositório nem nos PRs. O resultado está na seção 5, item 3.

## 2. Achados

| Código | Gravidade | Tela | O que | Como reproduzir | Situação |
|---|---|---|---|---|---|
| VO-01 | Média | Agenda | O total do mês contava cartões, não OS: a OS com duas atividades no mês contava duas vezes (51 na Agenda e 49 na lista de OS) | Abrir a Agenda em dezembro e comparar o total com a lista de OS do mês | PR #1047 |
| VO-02 | Baixa | QR Codes | O número ao lado do título ignorava busca e filtro: buscar "lg s4" deixava 0 ou 1 linha e o título seguia em 46 | QR Codes, buscar algo que não existe | PR #1048 |
| VO-03 | Baixa | Equipamento e Veículo (novo, editar); relatório da OS | Instrução de 2 linhas na galeria e no CRLV por foto; "Faltam 1 campo(s) obrigatório(s)"; "1 de 2 e-mail(s) não saíram" | Abrir Novo equipamento e rolar até as fotos | PR #1052 |
| VO-04 | Média | Clientes | A coluna "Nome" mostra o fantasia, mas a ordem era pela razão social: "Edifício Atrium Office" vinha logo depois de "Academia" | Abrir Clientes (ordem padrão) | PR #1056 |
| VO-05 | Média | Estoque e Veículos | "Importar planilha" sem "Exportar para o Excel", embora a planilha já saísse do servidor | Mais ações em Estoque ou Veículos | PR #1062 |
| VO-06 | Baixa | Equipamentos (1440); Configurações › Categorias de produto e Cargos (390) | Erro de hidratação do React (#418) ao abrir a tela, intermitente: 3 vezes em cerca de 100 aberturas, sem repetir em 25 tentativas seguidas | Abrir a tela várias vezes e olhar o console | Em observação. Suspeita: `haQuanto` (lista de equipamentos) usa `Date.now()` no `title`. Sem correção até reproduzir |
| VO-07 | Alta | Listas que ordenam ou filtram pela URL (Orçamentos, Clientes, Equipamentos, Estoque) e troca de mês da Agenda e do Painel | Só no build de produção: parte dos cliques não fazia nada. O servidor respondia, mas a tela e a URL ficavam iguais. Confirmado no build da master: Orçamentos perdeu 9 de 10 cliques no cabeçalho, Clientes 4, Equipamentos 6 e Estoque 7 de 8. A causa é o Next 15.5: ao trocar só a busca, ele reaproveita a página e, com `loading.tsx` na rota, a tela nova às vezes nunca é aplicada | Build de produção, Orçamentos, clicar 10 vezes em "Valor" | PR #1121 (tira o `loading.tsx` das seis rotas; 0 cliques perdidos) |
| VO-08 | Média | Filtro Cliente de OS, Atividades, Agenda, Equipamentos, Orçamentos (e Contratante) e Contratos | As opções mostram o fantasia, mas vinham na ordem da razão social: Academia, Edifício, Casa, Clínica... | OS › Filtros › Cliente | PR #1066 |
| VO-09 | Baixa | App do técnico › equipamento da OS | O texto para leitor de tela do progresso conta as fotos de antes e depois ("0 de 20"); o rodapé não ("Faltam 18") | Abrir um equipamento com fotos mínimas no tipo de OS e ler `[data-progresso]` | Mantido, sem correção. O QA-01 decidiu que o topo conta as fotos de antes e de depois como passos, e o teste dele trava "3 de 4". O rodapé conta os itens, e o aviso das fotos sai separado. A dica "Progresso", que o leitor de tela lê, explica a conta |
| VO-10 | Baixa | App do técnico › Chat (390) | O placeholder "Escreva para o escritório" sai cortado ("Escreva para o escritóri"); com nome personalizado corta mais | Chat no celular de 390 | PR #1125: o texto de espera em 14 px cabe (165 de 172 px). "Escreva para o encarregado" (187 px) e nomes longos seguem cortando; encurtar a redação pede decidir o texto |
| VO-11 | Baixa | Inativar de cadastro (Configurações e cadastros com o aviso de impacto) | "Não está em uso em nenhum registro." aparecia na caixa âmbar de alerta, como se houvesse risco | Configurações › Marcadores, Inativar um marcador sem uso | PR #1076 |
| VO-12 | Média | Linha do tempo | O total "N atividades em dd/mm" ignorava os filtros de Técnico e Equipe: com Rafael, 2 cartões na tela e "4 atividades" no topo | Linha do tempo de hoje, Filtros, Técnico = Rafael Moura | PR #1077 |
| VO-13 | Baixa | Configurações › Formulários (novo) | Com uma pergunta na tela e sem texto, o Salvar dizia "Adicione pelo menos uma pergunta." | Novo formulário, Em branco, "Sim / Não / Atenção", Salvar | PR #1081 |
| VO-14 | Média | OS › Despesas | "Abrir no financeiro" mandava o id interno da OS no campo "Nº da OS": a lista abria com 0 despesas, e a aba mostrava 1 a aprovar | OS com despesa, aba Despesas, Abrir no financeiro | PR #1083 |
| VO-15 | Baixa | Financeiro › Despesas de campo › Excluir (aberto pela OS) | O motivo exige 3 letras, mas o rótulo não tem asterisco e o botão só fica apagado, sem dizer por quê | Detalhes de uma despesa, Excluir, deixar o motivo vazio | Aberto. O arquivo está no PR #1078, de outra sessão; corrigir depois que ele entrar |
| VO-16 | Baixa | OS › Cobrança; aviso de produto fora da separação; o que falta de material; histórico | Textos citavam abas que não existem mais: "aba Comercial" (hoje Serviços e Produtos) e "aba Materiais & Compras" (hoje Movimentações). Os atalhos já abriam a aba certa | OS concluída sem item executado, aba Cobrança | PR #1087 |
| VO-17 | Média | Clientes › ficha › Contatos | Criar ou inativar um contato não mudava o "Contatos (N)": com 2 na lista, o título dizia 1. O "Contato responsável" do local também só via o contato novo depois de recarregar. A dica citava uma "aba Contatos" que não existe | Ficha de um cliente, Novo contato, Salvar | PR #1093 |
| VO-18 | Média | Equipamentos › Novo | Com `?unidadeId=` (PMOC, Cadastrar condensadora, lista filtrada por local), o contador marcava o Local e os campos Cliente e Local ficavam vazios. Pela lista filtrada só por cliente, o cliente não vinha | Equipamentos, filtro Cliente, Novo equipamento | PR #1094 |
| VO-19 | Média | Pendências técnicas › Registrar pendência | Registrar uma reclamação (o tipo que já vem no formulário) com a tela na aba de equipamentos dizia "Pendência registrada." e deixava a lista em 0: a pendência parecia não salva (estava na aba Reclamações) | Pendências técnicas, Registrar pendência, cliente e problema, Registrar | PR #1096 |
| VO-20 | Baixa | Estoque › Contagens › Cancelar contagem | O motivo é obrigatório (3 letras), mas o campo não tem rótulo nem asterisco, só o texto de exemplo; o título não tem "?" | Contagem com um item contado, Cancelar contagem | PR #1100 |
| VO-21 | Média | Compras › Novo pedido avulso (sugestões do estoque) | Com 1 compra no período, a sugestão dizia "compra nova" e "Sem compra registrada nos últimos 6 meses"; o pedido mostrava "Última compra: R$ 980,00" logo depois | Novo pedido avulso com produto abaixo do mínimo comprado uma vez | PR #1099 |
| VO-22 | Baixa | Compras › Pedido › Editar (e todo seletor de cadastro com o lápis) | O nome do produto invadia a coluna Descrição e escondia o lápis de editar | Editar um pedido com produto de nome longo, em 1440 | PR #1099 |
| VO-23 | Baixa | Perfis de acesso, ARTs, Kits, Categorias, Modelos de prazo, Tabelas de preço, Tipos de problema, E-mail, Orçamento (fotos da OS), CRLV por foto | Plural abreviado na tela: "1 usuário(s) · 0 colaborador(es)" (e cortado embaixo das ações no painel de 1440), "2 item(ns)", "3 dia(s)", "1 campo(s) com dúvida estão destacados" | Configurações › Perfis de acesso, coluna Em uso | PR #1101 (telas) e PR #1103 (avisos do servidor: inativar técnico, equipe, orçamento, PMOC e equipamento; histórico do PMOC) |
| VO-24 | Média | Configurações › Checklists de veículo | Depois de salvar um modelo com um item a mais, a coluna Itens continuava 1 (o banco tinha 2); só acertava ao recarregar | Editar o modelo › Adicionar item › Salvar | PR #1105 |
| VO-25 | Baixa | OS › Formulários | Ao desarquivar o último formulário arquivado com "Mostrar só os arquivados" marcado, a caixa sumia e a lista ficava vazia, sem como sair do filtro | Arquivar um formulário › Mostrar só os arquivados › Desarquivar | PR #1107 |
| VO-26 | Baixa | App do técnico › Minhas despesas, sem sinal | O Excluir avisava "Despesa excluída." com a exclusão ainda no aparelho. Corrigir e reenviar já diziam "guardada" | Sem internet, excluir uma despesa | PR #1111 |
| VO-27 | Baixa | App do técnico › Chat, sem sinal | A mensagem na fila mostrava o título do trecho com o cliente ("Hoje · OS-1253 · Cond. Bosque dos Ipês"), que trocava para o local ("Matriz") ao enviar | Sem internet, mandar mensagem numa OS diferente da última | PR #1111 |
| VO-28 | Média | Orçamento › Editar | Achado do robô. Com a forma de pagamento digitada ("Outro"), a tela abria rolada até Condições comerciais (o título ficava 972 px acima), porque o campo do texto tinha `autoFocus` | Orçamento ORC-2413 › Editar | PR #1112 |
| VO-29 | Baixa | Painel › Operação do dia | Comparado com o Início do Field: a situação de cada atividade era um texto cinza solto à direita. No Field, é um selo com a bolinha na cor da situação | Painel, dia 18/12, lista à direita | PR #1124 |
| VO-31 | Alta | Obras (lista) | Só no build de produção: o clique no cabeçalho não ordenava. O pedido ia ao servidor, mas a tela e a URL ficavam iguais: 10 de 10 cliques perdidos (Número e Título). É o VO-07, numa rota que ficou fora daquela correção. As outras dez listas medidas na mesma rodada perderam 0 | Build de produção, Obras, clicar em "Título" | PR deste módulo (tira o `loading.tsx` da lista de Obras; 0 de 10 perdidos) |
| VO-32 | Média | Obras, Notas de compra, Notas recebidas (busca) | A busca pedia sugestões a `/api/listas/sugestoes` com uma lista que a rota não conhecia: 404 e erro no console a cada letra, e nenhuma sugestão | Obras, digitar "sala" na busca e olhar o console | PR deste módulo: Obras ganha as sugestões (número e título, cliente, abre a obra); as duas listas de notas usam a busca sem sugestões. Um teste trava que toda busca com sugestões aponta para uma lista registrada |
| VO-33 | Baixa | Obra › Ordens de serviço › Gerar OS | Em 1440, a frequência saía cortada: "Uma OS para o períod" | Obra com etapa, Gerar OS, escolher "Uma OS para o período" | PR deste módulo (a frequência fica com a coluna mais larga) |
| VO-34 | Baixa | Fichas com abas em 390: Obra, OS e Contrato | A aba aberta pela URL (`?aba=historico`, o atalho de outra tela) fica fora da faixa de abas, à direita: a pessoa não vê em que aba está. Em Clientes, PMOC e Orçamento ela aparece | Celular de 390, abrir a OS com `?aba=historico` | #1283 |
| VO-35 | Alta | App do colaborador sem sinal (e o service worker do escritório) | O service worker não instalava: 20 URLs do precache (pedaços das janelas `@camada` do escritório, com `%5B…%5D`) davam 404 e a instalação inteira ficava "redundant". Sem worker, recarregar ou reabrir o app sem internet dava o erro do navegador. Medido no `next start` local; na Vercel, a confirmar (ver o PR) | Build de produção: `/tecnico`, `navigator.serviceWorker.ready` não resolve; sem internet, recarregar | #1293 (tira `@camada` do precache; worker `activated`; Meu dia, Agenda e OS reabrem sem sinal) |
| VO-30 | Baixa | Clientes › Novo e Editar | Achado do robô (ROBO-05, dados extremos). O nome do cliente não tem limite: nem o campo da tela nem a API recusam 5.000 letras, e a lista e os PDFs recebem o texto inteiro | Cadastrar um cliente pela API com o nome de 5.000 letras | PR #1126: o nome e o nome fantasia aceitam até 200 caracteres; a API recusa com a mensagem no campo e o campo da tela para em 200. A importação e o lead do site, que usam outro caminho, ficam de fora |

**Relatório do robô (`docs/varredura/robo/relatorio.md`, rodada de 18/12), achados do operacional conferidos à mão:**
- Orçamento › Editar começa acima da tela: confirmado, é o VO-28.
- PERM-01 ("Editar a OS-n" sem `ordens.editar`): já corrigido na master depois da rodada (#1079, o lápis vira "Abrir a OS").
- Cabeçalhos "PRODUTO" (Estoque) e "NOME" (PMOC) sem ação: o clique fora do título não ordenava. Corrigido pela frente do financeiro (#1104, VF-21), que vale para todas as listas.
- Hidratação do React (#418) em Agenda, Linha do tempo, Notas de compra, Configurações, App do colaborador e Desempenho: não se repetiu (navegador no horário de Brasília e em UTC). A frente do financeiro chegou ao mesmo resultado (VF-09).
- ROBO-01 e ROBO-02 (o Excel de clientes e o de colaboradores têm mais linhas que a tela): a planilha é a de reimportação e traz o cadastro inteiro, com os inativos. É a decisão D-02.
- Dados extremos: o nome do cliente com 5.000 letras era aceito (ROBO-05), é o VO-30, corrigido no PR #1126. A data 29/02/2027 aceita (ROBO-04) é do contas a pagar, corrigida pela frente do financeiro (#1104, VF-22).
- Veículo novo "não saiu da tela": não se repetiu, porque o cadastro salva e volta à lista. Mas salvou a placa "ROBVAR", fora do formato pedido no campo: D-13.

**Falsos positivos do robô**, conferidos com print e descartados:
- Agenda: "Tipo de OS" e "Técnico" abrem a lista, que não tem `role=listbox`.
- Nova OS: "Abrir calendário" abre o seletor nativo do navegador, que não aparece sem tela.
- Clientes: "Copiar CNPJ" mostra o aviso quando a área de transferência responde, e sem tela ela não responde.
- Fichas abertas em camada (OS, cliente, equipamento, orçamento, colaborador): o robô também via os botões da lista por baixo da camada.
- Equipes: o título "Colaboradores" coberto. Equipes abre como painel por cima de Colaboradores, e o título é o da tela de trás.
- Colaboradores › "Lista" e Equipamento › Editar › "Identificação": são a opção já marcada (o seletor Lista ou Cartões, a aba aberta).
- PMOC novo › POST de ART com 400: é a validação do formulário da ART ("Informe o número da ART."), mostrada no campo.

**Observações menores** (vistas na varredura; as quatro primeiras foram corrigidas no PR de textos #1123):
- Frota › Checklist de veículo › Preenchidos › Inativar: o diálogo usava "Cancelar" e "Inativar"; os outros cadastros usam "Voltar" e "Sim, inativar". Feito (#1123).
- Equipes › Inativar: o título repetia a palavra ("Inativar equipe Equipe Preventiva?"), porque o nome da equipe já começa por "Equipe". Agora sai "Inativar Equipe Preventiva?" (#1123).
- Perfis de acesso, Equipes, Colaboradores: o botão de inativar de cada linha se chamava só "Inativar perfil de acesso" (sem o nome), e o leitor de tela não dizia de qual linha era. Agora leva o nome, como o "Editar" (#1123).
- Pendências técnicas: sem equipamento, a linha repetia "Reclamação do cliente" no selo e no título. Agora o título é o começo da descrição (#1123).
- CI: o teste `seg-custo-cadastros-pg` ("a lista dos kits não traz o custo") procura "120" no JSON inteiro; o id aleatório ou o horário podem conter "120" e o teste falha sem defeito (falhou assim no #1066). É da frente de segurança: fica o aviso aqui.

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

**D-09. Despesa lançada pelo escritório sem editar.**
- O problema: na aba Despesas da OS, a despesa que o escritório lança não tem lápis nem lixeira. No financeiro há Excluir (com motivo), Recusar e Aprovar, mas não editar. Para corrigir um valor digitado errado, exclui-se e lança-se de novo.
- Por que é decisão: a regra de hoje só deixa o técnico corrigir a despesa dele, no app, enquanto está a aprovar. A do escritório ficou de fora.
- Recomendação: "Corrigir" na aba Despesas para a despesa lançada pelo escritório enquanto está "A aprovar", com o mesmo formulário do "Adicionar despesa" e registro no histórico.

**D-10. A ficha do cliente não leva aos equipamentos dele.**
- O problema: na ficha do cliente não há caminho para os equipamentos. O cartão do local tem Copiar endereço, Compartilhar, Abrir no mapa e Editar, e o "Novo" do alto não tem Equipamento. Para ver ou cadastrar, sai-se da ficha e filtra-se a lista de Equipamentos. A ficha do contrato já tem "Ver todos os equipamentos" por local.
- Por que é decisão: muda o desenho da ficha (o Field ainda não foi conferido nesse ponto).
- Recomendação: no cartão de cada local, "Equipamentos (N)" levando a `/equipamentos?cliente=…&unidade=…`, e "Equipamento" no "Novo" do alto, que abre o cadastro já com o cliente (o VO-18 deixa isso pronto).

**D-11. Excluir o anexo da OS a partir da grade.**
- O problema: na aba Anexos, a grade "Lista de anexos" não tem excluir. O cartão do documento só abre o arquivo. O excluir (com confirmação e registro no histórico) existe, mas dentro da seção recolhida "Fotos por equipamento e documentos". Quem enviou o arquivo errado não acha como tirar.
- Por que é decisão: a grade segue o desenho combinado em `docs/os-field/igual-ao-field.md`, e os prints do Field ainda não mostram o cartão por dentro.
- Recomendação: uma lixeira no canto do cartão, para quem pode editar a OS, chamando o mesmo excluir de hoje. Conferir no Field se o cartão tem um menu e seguir o dele.

**D-12. Contrato sem imprimir nem PDF.**
- O problema: a ficha do contrato não tem Imprimir nem PDF. A ficha do cliente imprime a tela; o orçamento e a OS têm PDF. Para levar o contrato a uma reunião, só sobra o arquivo assinado enviado em "Trocar".
- Por que é decisão: é preciso escolher o que sai no papel: a aba aberta (como no cliente) ou um resumo do contrato (cliente, vigência, valor, escopo, locais e planos).
- Recomendação: um "Imprimir" no cabeçalho que gere o resumo numa página, com o mesmo estilo do relatório da OS.

**D-13. Placa do veículo sem conferência de formato.**
- O problema: o campo pede "AAA-0000 ou AAA0A00", mas o cadastro salva qualquer texto. Na base de QA, "ROBVAR" foi aceito, e o servidor só confere se a placa está preenchida.
- Por que é decisão: conferir o formato recusa placas que hoje entram. É o caso de importações antigas, máquinas sem placa (empilhadeira, gerador) e veículos de fora.
- Recomendação: aceitar os dois formatos brasileiros e, para o resto, uma opção "Sem placa ou placa de fora" que libera o texto livre. Antes, conferir quantas placas fora do formato já existem na base.

**D-14. Nenhum sinal de carregamento ao trocar de tela.**
- O problema: para corrigir o VO-07, as listas de Orçamentos, Clientes, Equipamentos, Estoque, a Agenda e o Painel deixaram de mostrar o esqueleto ao entrar. A tela anterior fica parada até a nova chegar. Na base local isso leva de 110 a 180 ms; com a rede de um técnico, pode passar de um segundo sem resposta visível.
- Por que é decisão: muda o que a pessoa vê ao navegar, e o sistema não tem hoje um indicador geral de carregamento.
- Recomendação: um indicador no próprio item do menu clicado, com o `useLinkStatus` do Next, que vale para todas as telas. Não voltar o `loading.tsx` nessas rotas. Se a espera incomodar só numa tela, usar um `Suspense` com esqueleto dentro da página.

**D-15. Texto de espera dos seletores com pouco contraste (ROBO-19).**
- O problema: o texto que aparece no seletor vazio usa o cinza "suave" (#8A94A6), com 2,6:1 a 3,1:1 de contraste; o mínimo é 4,5:1. Exemplos: "Cliente", "Tipo de OS" e "Técnico" nos filtros da Agenda, e "Todos os locais". O robô achou 272 textos em 73 telas, quase todos esse caso.
  - Nos filtros, esse texto é o nome do filtro: quem enxerga pouco não sabe o que o campo filtra.
  - O placeholder dos campos de texto usa o mesmo cinza.
- Por que é decisão: o design trata esse texto como placeholder e o deixa claro de propósito. O teste do design system trava que o cinza suave não passa como texto. Mudar o cinza muda o visual de todo o sistema.
- Recomendação: escurecer o cinza suave para #667085. Ele dá 5,0:1 no branco e 4,7:1 no fundo da página, e continua mais claro que o cinza de apoio (#5B6472), então a hierarquia se mantém. Ícones e placeholders ficam um pouco mais escuros. Se a ideia for não mexer no token, a alternativa é usar o cinza de apoio só no texto de espera dos seletores de filtro.
- Já corrigido sem decisão (PR #1122): as contagens das abas Ativos, Inativos e Todos e a quantidade das linhas do painel de totais, que são texto de leitura.

**D-16. Situação "Pausada" na atividade (referência: Início e Calendário do Field).**
- O problema: o Field mostra "Pausada" na contagem do dia e na legenda do Calendário. No Frivo, os motivos de pausa são de dois tipos. O de impedimento vira "Impedida". O de intervalo (almoço e os outros desse tipo) continua como "Em andamento". Quem olha o Painel não sabe que o técnico parou.
- Por que é decisão: muda a regra da situação (`lib/operacao/situacao`), que vale no Painel, na Linha do tempo, no Mapa e na Agenda, e também as contagens.
- Recomendação: uma oitava situação, "Pausada", para a pausa de intervalo aberta, como no Field. Ela leva uma cor própria, que não se confunda com "Em andamento" nem com "Impedida". O "X de Y concluídas" não muda, porque a pausada continua para fazer.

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
| Lista (`/ordens`) | ok | ok | ok (lápis) | ok (Cancelar OS) | ok | ok (17 de 17 cartões aplicados e conferidos; Abertura, com todos os períodos: 10 a 12/12 dá 18 e 11/12 dá 14, iguais ao banco no horário de Brasília); opções de Cliente: VO-08 | ok (Número, Status, Abertura, Prevista, Prioridade); Cliente: D-05 | ok (CSV com o filtro) | — | ok | ok | ok | ok |
| Nova OS (`/ordens/nova`) | ok | — | — | — | — | — | — | — | — | — | ok | ok | ok |
| Ficha: cabeçalho | — | ok | ok (Editar a OS) | ok (Cancelar, Arquivar) | — | — | — | — | ok (Exportar em PDF) | ok (Arquivar atividades abre a confirmação; Abrir relatório abre nova aba; Ajustar a situação abre o painel com Aplicar e fechar; Cancelar a OS pede confirmação) | ok | ok | ok |
| Ficha › Geral | ok (Nova atividade, Planejar visitas) | ok | ok (resumo, cliente, local, atividade) | ok (Arquivar atividade; não clicado) | — | — | — | — | — | — | ok (só ver OS: sem lápis e sem Nova atividade; sem acesso a OS: "Sem permissão") | ok | ok |
| Ficha › Formulários | ok (Responder abre a execução) | ok (2 formulários) | ok (Visibilidade + Salvar grava no banco) | ok (Arquivar e Desarquivar); filtro de arquivados: VO-25 | ok (Pesquisar por nome) | ok (Tipo de formulário, Mostrar só os arquivados) | — | — | — | — | ok (só ver OS: sem Responder, Arquivar e Salvar) | ok | ok |
| Ficha › Vínculos | ok (Adicionar vínculo: busca a OS-1257 e liga) | ok (aparece nos dois lados) | — | ok (Remover o vínculo) | ok | ok (Filtrar por: só os tipos que existem) | — | — | — | — | ok (só ver OS: sem Adicionar vínculo) | ok | ok |
| Ficha › Produtos | ok (Registrar uso do produto; item entra e o total soma) | ok | ok (lápis: quantidade 2, total recalculado) | ok (lixeira com confirmação) | — | — | — | — | — | — | ok (só ver OS: sem Registrar uso) | ok | ok |
| Ficha › Serviços | ok (Adicionar serviço, Linha livre) | ok (Previsto e executado) | ok (quantidade 2 × R$ 850,00 = R$ 1.700,00) | ok (Excluir item da OS, com confirmação) | — | — | — | — | — | — | ok (só ver OS: sem Adicionar serviço) | ok | ok |
| Ficha › Despesas | ok (Adicionar despesa: entra "A aprovar") | ok | D-09 (a despesa do escritório não tem editar) | ok (em Financeiro › Despesas de campo › Detalhes › Excluir, com motivo; VO-15) | — | — | — | — | — | VO-14 (Abrir no financeiro) | ok (sem o financeiro a aba some) | ok | ok |
| Ficha › Movimentações | ok (Conferir materiais; Solicitar compra abre o pedido) | ok | — | — | — | — | — | — | — | — | ok (só ver OS: só a lista) | ok | ok |
| Ficha › Anexos | ok (Adicionar anexo: documento PDF entra na grade e o contador vira 1) | ok | — | ok (Excluir documento, com confirmação; contador volta a 0); fica na seção recolhida: D-11 | ok | — | — | — | — | — | ok (só ver OS) | ok | ok |
| Ficha › Orçamentos | ok (Adicionar orçamento; Vincular existente avisa que não há) | ok (vazia) | — | — | — | — | — | — | — | — | ok (só ver OS) | ok | ok |
| Ficha › Comentários | ok (interna, externa, entre equipes) | ok | — (conversa: a mensagem enviada só tem Responder) | — | — | — | — | — | — | — | ok (só ver OS) | ok | ok |
| Ficha › Histórico | — | ok (Por dia, Resumo; Tudo, Atendimento, Valores, Sistema) | — | — | — | ok | — | — | — | — | ok (só ver OS) | ok | ok |
| Ficha › Cobrança | ok (sem OS concluída: "Conclua a OS para faturar."; concluída sem item executado: o atalho abre Serviços; Faturar não clicado) | ok; VO-16 | — | — | — | — | — | — | — | — | ok (sem o financeiro a aba some) | ok | ok |
| Relatório da OS | — | ok | — | — | — | — | — | — | ok (Imprimir / PDF) | — | ok | ok | ok |
| Etapas com prazo | ok (na OS: Prazos e etapas › Adicionar etapas, com o modelo reativado em Configurações) | ok (OS-1256, etapa atual e limite) | ok (Avançar etapa: vira Concluído, com quem e quando) | — | — | ok (Status: Ativo 1 e depois 0, Concluído 0 e depois 1, Atrasado 0, Vence hoje 0, o limite é amanhã; Modelo 1; "Usado em" do modelo passa a 1, com o VO-23) | — | — | — | — | ok | ok | ok |
| Cumprimento de prazos | — | ok | — | — | — | ok (Contrato: 3 de 23; Cliente Clínica Vitta: 3 chamados, os 3 da Clínica; opções em ordem alfabética) | — | — | ok (PDF do cliente) | ok | ok | D-01 | ok |
| Conferir materiais | — | ok (vira filtro da lista de OS) | — | — | ok | ok | — | ok | — | ok | ok | ok | ok |

### 4.3 Atividades e Orçamentos

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Atividades (`/atividades`) | ok (Nova OS) | ok (98, 50 por página) | ok (abre a OS) | — | ok | ok (Cliente 12, Situação concluída 61, Agendamento 18/12: 4, Arquivadas 0: iguais ao banco); opções de Cliente: VO-08 | ok (Identificador, Data, Cliente) | ok (CSV) | — | ok (Exportar, Otimizador de rotas) | ok | ok | ok |
| Orçamentos (lista) | ok | ok | ok | ok (Cancelar orçamento) | ok | ok (7 cartões; Cancelados ok) | ok após PR #1121 (antes, VO-07: cliques perdidos); Cliente: D-05 | ok (CSV) | ok (PDF por linha) | ok | ok | ok | ok |
| Orçamento: novo e editar | ok | ok | ok | ok (excluir item) | — | — | — | — | — | — | ok | ok | ok |
| Orçamento: ficha | — | ok | ok | ok (Cancelar) | — | — | — | — | ok | ok (Mais ações: Gerar PDF e Abrir o link do cliente abrem nova aba; Cliente aprovou abre o registro da aprovação; Cancelar orçamento pede confirmação) | ok | ok | ok |

### 4.4 Clientes

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Lista (`/clientes`) | ok | ok | ok (lápis) | ok (Inativar) | ok | ok (Segmento; Só inadimplentes: 3; Mostrar inativos: 0, sem inativo na base) | VO-04 (Nome); ok (CPF/CNPJ, Primeira visita, Última visita, Total de visitas) | D-02 | — | ok (Importar, Exportar, Ver no mapa) | ok | ok | ok |
| Novo e editar | ok (VO-30: nome até 200, PR #1126) | — | ok (VO-30) | — | — | — | — | — | — | — | ok | ok | ok |
| Ficha: cabeçalho | ok (Novo) | ok | ok | ok (Inativar) | — | — | — | — | ok (Imprimir) | — (sem menu: Novo, Editar, Imprimir e Inativar ficam à vista) | ok | ok | ok |
| Ficha › Geral, Anexos, Histórico, Portal, Comunicação, Atividades, Ordens de serviço, Cadastro, Tudo o que aconteceu | — | ok (varredura: todo botão e aba responde, nenhum clique morto) | — | — | — | — | — | — | — | — | ok (só ver clientes: sem Novo, Editar e Inativar; contatos e locais desabilitados; sem acesso: "Sem permissão") | ok | ok (as 4 últimas são sub-abas do Histórico) |
| Locais do cliente | ok (Novo local, no próprio quadro) | ok | ok (Editar: nome trocado) | ok (Inativar com "Sim, inativar"; vai para "Inativos (1)") | — | — | — | — | — | ok (Copiar endereço, Compartilhar, Abrir no mapa, Tornar principal) | ok (só ver: sem Novo local e sem lápis) | ok | ok |
| Contatos do cliente | ok (Novo contato); VO-17 | ok | ok (Editar) | ok (Inativar; vai para "Inativos"); VO-17 | — | — | — | — | — | ok (Tornar principal) | ok (só ver: "Novo contato" desabilitado) | ok | ok |
| Equipamentos do cliente | VO-18 (Novo pela lista filtrada) | ok (Equipamentos com o filtro Cliente: 3 = banco) | — | — | — | ok (Cliente) | — | — | — | — | ok (sem acesso a clientes: "Sem permissão") | ok | ok; D-10 |

### 4.5 Equipamentos, PMOC e ARTs

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Equipamentos (lista) | ok | ok | ok | ok (Inativar) | ok | ok (10 cartões; QR "sem" dá 0) | ok (Equipamento, Cliente e local, Garantia, Último atendimento) | ok (Excel; D-02) | — | ok (Importar, Exportar, QR Codes) | ok | VO-06 | ok |
| Novo e editar | ok | — | ok | — | — | — | — | — | — | — | ok | VO-03 | ok |
| Cadastro pela foto | ok | — | — | — | — | — | — | — | — | — | ok | ok (aviso de privacidade longo, mas necessário) | ok |
| Conferir cadastro | — | ok | ok (Manter e Descartar gravam, o contador cai de 2 para 0 e aparece "Nada a conferir"; equipamento intacto) | — | — | ok (Mostrar as já conferidas: Mantida e Descartada, com quem e quando) | — | — | — | ok | ok | ok | ok |
| Ficha do equipamento | — | ok | ok | ok (Inativar) | — | — | — | — | ok (QR Code › Imprimir etiqueta abre a tela de etiquetas com a prévia; Baixar QR Code) | — (sem menu: Abrir OS, QR Code, Editar e Inativar ficam à vista) | ok | ok | ok |
| PMOC (lista) | ok (Novo, Criar cópia) | ok | ok | ok (Inativar) | ok | ok (Inativos; D-04; Situação Rascunho 0; Atrasadas 0, a única PMOC está em dia) | ok (com 2 PMOCs: Nome, Cliente, Equip. e Validade, nos dois sentidos) | D-03 | — | ok | ok | ok | ok |
| PMOC: novo | ok | — | — | — | — | — | — | — | — | — | ok | ok | ok |
| PMOC: ficha | ok (ART, laudo) | ok | ok | ok (Inativar) | — | — | — | — | ok (Baixar documento) | ok (Baixar documento, Voltar para rascunho, Renovar, Criar cópia, Inativar) | ok | ok | ok |
| PMOC › abas: Identificação, Equipamentos AVAC, Ambientes, Cronograma, Ocorrências, Histórico | ok ("Cadastrar equipamento" leva ao novo com o local: VO-18) | ok (varredura das 6 abas: os 8 equipamentos abrem a ficha, as 12 OS do cronograma abrem a OS, Editar ambiente e Reagendar atividades abrem a janela; nenhum clique morto) | ok (Editar ambiente) | — (Excluir do PMOC e Excluir ambiente não clicados) | — | — | — | — | — | — | ok (só ver PMOC: campos desabilitados, o menu só tem Enviar ao cliente; sem acesso: "Sem permissão") | ok | ok |
| ARTs | ok (GO20260099001 com valor 98,50 no banco) | ok | ok (Editar na gaveta: número trocado no banco) | ok (Encerrar e Reabrir com aviso; Excluir com confirmação, banco 0) | ok | ok (Cliente: Clínica 1, Hotel 0; Encerradas: 0 sem, 1 com) | — | — | — | ok (Renovação da ART) | ok | ok | ok |

### 4.6 Contratos (lado operacional) e Pendências técnicas

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Contratos (lista) | ok | ok | ok | ok (status) | ok | ok (Frequência anual: 0; Cancelados; Valor 2.000 a 5.000: 3; Início da vigência 1º semestre: 2; Cliente: 1, iguais ao banco); opções de Cliente: VO-08 | ok (Número, Valor, Término, Status); Cliente: D-05 | D-03 | — | ok (Relatório de manutenções, Reajustes a aplicar) | ok | ok | ok |
| Contrato: ficha | — | ok | ok | ok (Assinado: ativar) | — | — | — | — | D-12 (não há imprimir nem PDF) | — (sem menu: Suspender, Duplicar, Editar e Renovar ficam à vista) | ok | ok | ok |
| Contrato › abas: Contrato, Acompanhamento, OS do contrato, Escopo e locais, Faturamento, Planos de manutenção, Cronograma, RT/ART e documentos, Histórico | — | ok (varredura das 9 abas: todo botão responde; "Editar no plano" abre o cronograma do PMOC; "Escolher ou cadastrar a ART" abre a edição na aba RT) | — | — | — | — | — | — | — | — | ok (só ver contratos: só as abas, sem Suspender, Editar e Renovar; sem acesso: "Sem permissão") | ok | ok |
| Pendências técnicas (`/ocorrencias`) | ok (Registrar pendência); VO-19 | ok (gaveta: Gerar orçamento, Agendar corretiva, Resolver, Editar, Dispensar, Histórico) | ok (Editar: o texto muda na lista e na gaveta) | ok (Resolver com "O que foi feito"; vai para Encerradas) | ok ("gotejamento": 2 de 3) | ok (Situação Encerradas 0 → 1 depois de resolver; Etapa A orçar 3, Resolvida 0 → 1; Só as minhas 3; iguais ao banco) | — | — | — | — | ok | ok | ok |
| Pendências de hoje (`/pendencias`) | — | ok | — | — | — | — | — | — | — | — | ok (o perfil financeiro também abre: lista as pendências dele) | ok | ok |
| Retornos previstos | — | ok | — | — | ok | — | — | — | — | — | ok | ok | ok |

### 4.7 Estoque, Materiais e compras

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Estoque (lista) | ok (Lançar) | ok | — (movimento não se edita: corrige-se com ajuste) | ok (Inativos) | ok | ok (Situação, Inativos; Uso "Peça" dá 0, tudo é material) | ok (Código, Produto, Categoria, Unidade, Saldo, Local) | VO-05 | — | VO-05 | ok | ok | ok |
| Produto no estoque | ok (Lançar) | ok | — | — | ok | — | — | — | — | — | ok | ok | ok |
| Contagens | ok (Nova contagem: CNT-1, 15 produtos) | ok | ok (contar e recontar: 4 → 5 un, "1/15 contados", "Faltam 14") | ok (Excluir só sem item contado; depois, Cancelar contagem com motivo: VO-20) | ok (Nome ou código) | — | — | — | — | ok (Trocar quem conta) | ok | ok | ok |
| Notas de compra | ok (Importar NF: XML fictício com o CNPJ da empresa entra como Importada) | ok (gaveta: chave, PDF, XML, Abrir a nota) | ok (na nota: Salvar rascunho grava e avisa os itens sem produto; Confirmar e lançar não clicado) | ok (Descartar com motivo opcional; vai para "Notas descartadas" com quem, quando e por quê; Restaurar reimporta) | ok | ok (Situação: Importada 1, Conciliada 0, Lançada 0; Data do período: Entrada 1) | — | — | — | — | ok | ok | ok |
| A separar e A devolver | — | ok (vazias) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Pedidos de compra | ok (Novo pedido avulso: PCI-1 pela sugestão do estoque); VO-21 | ok (Baixar PDF, E-mail e WhatsApp pedem fornecedor, com aviso) | ok (Editar); VO-22 | — (Cancelar e Concluir sem NF não clicados) | ok | ok (sem filtro 1; Status Solicitado 1, Cancelado 0; Origem Avulso 1, OS 0; Abertos 1; Cancelados 1: tudo bate com o banco) | — | — | ok (Baixar PDF) | — | ok | ok | ok |
| Novo pedido | ok | — | — | ok (excluir item) | — | — | — | — | — | — | ok | ok | ok |

### 4.8 Equipes, Colaboradores e perfis

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Colaboradores (lista) | ok | ok | ok (lápis) | ok (Inativar) | ok | ok (Função: técnico de campo 6, responsável técnico 1; Status inativo 0; Cargo 2; Equipe 2; Aviso sem equipe 1) | ok (Colaborador, Cargo e função) | ok (Excel; D-02) | — | ok (Importar, Exportar, Equipes) | ok | ok | ok |
| Novo e editar colaborador | ok | — | ok | ok | — | — | — | — | — | — | ok | ok | ok |
| Equipes (`/equipes` leva a Colaboradores com Equipes) | ok (Nova equipe na gaveta e Salvar composição: "Nova equipe 1" no banco) | ok | ok (Editar equipe) | ok (Inativar) | — | — | — | — | — | — | ok | ok | ok |
| Perfis de acesso (em Configurações) | ok (Criar perfil: só "OS: Visualizar" marcado, gravado assim no banco) | ok; VO-23 | ok (nome trocado) | ok (Inativar com "Sim, inativar"; vai para Inativos) | ok ("financeiro": 1) | ok (Tipo: Técnico 1, Personalizado 1, Supervisor 0) | — | — | — | ok (Duplicar) | ok (Paula, sem Configurações: "Sem permissão para esta área") | ok | ok |

### 4.9 Frota e checklists

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Veículos (lista) | ok | ok | ok (lápis) | ok (Inativar) | ok | ok (Tipo "moto" dá 0; Status manutenção 0; Aviso documento vencido 0; Checklist pendente 2) | ok (Veículo; Ano igual para os 3 na base) | VO-05 | — | VO-05 | ok | ok | ok |
| Novo e editar veículo | ok | — | ok | ok (Inativar) | — | — | — | — | — | — | ok | VO-03 | ok |
| Checklist de veículo | ok (modelo; exigência, dias, modelo e veículo padrão salvos) | ok | ok (Preenchidos › Editar: NOK para OK e observação; a linha vira "Concluído · editado") | ok (Inativar: sai da lista e vai para Inativos; Reativar volta) | — | — | — | — | — | — | ok | ok | ok |
| Configurações › Checklists de veículo | ok (Novo modelo) | ok | VO-24 (Itens só acerta ao recarregar) | ok (Inativar com "Sim, inativar"; Ativos 1, Inativos 1 = banco) | ok | — | — | — | — | — | ok | ok | ok |

### 4.10 Conversas, Sino, Mapa e linha do tempo, QR e etiquetas

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Conversas | ok (Pessoas lista todo técnico com login; na aba OS, pesquisar a OS mostra "Começar conversa" e abre a conversa dela, vazia, com o aviso de que o cliente não vê) | ok | — | — | ok | — | — | — | — | — | ok | ok | ok |
| Sino (avisos) | — | ok (50 = soma dos 8 itens; cada lista de destino mostra o mesmo número: orçamentos 2, OS sem técnico 2, atrasadas 9, checklists pendentes 2) | — | ok (abrir um item marca lido: o número cai de 3 para 2; o item de compras leva a Pedidos abertos, total 1) | — | — | — | — | — | — | ok (perfil financeiro sem "fluxo de caixa": "Nada pendente", porque Despesas de campo a aprovar só aparece para quem pode aprovar, a mesma regra da tela) | ok | ok (o menu cabe na largura) |
| Sino › "Serviços confirmados pelo cliente" | — | D-07 (32 no número, o clique abre só a OS mais recente) | — | — | — | — | — | — | — | — | — | ok | — |
| Mapa | ok (Nova atividade) | ok | — | — | — | ok (Técnico e Equipe tiram os pinos de fora; "Atividades do dia · 4" bate com os pinos e a lista) | — | — | — | — | ok | ok | ok |
| Linha do tempo | ok (Nova OS, também por técnico) | ok | — | — | — | VO-12 (Técnico e Equipe); ok (Tipo de OS; Situação = Concluída deixa 2, igual à base) | — | — | — | — | ok | ok | ok |
| QR Codes | — | ok | — | ok (Inativar) | ok | ok (Vínculo: vinculados e não vinculados; Status) | — | — | ok (Imprimir por linha) | — | ok | VO-02 | ok |
| Imprimir QR | — | ok | — | — | — | — | — | — | ok | — | ok | ok | ok |

### 4.10b Obras (rodada de 22/12)

Base de QA sem obras: as quatro de teste (OBR-1 a OBR-4) foram criadas pela tela e pela API da tela.

| Tela | Criar | Ver | Editar | Excluir/inativar | Buscar | Filtros | Ordenar | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Obras (lista) | ok (Nova obra; o duplo clique em "Criar obra" grava uma só) | ok | ok (Editar obra: título, descrição, local, responsável, período e valor ficam depois de recarregar) | ok (Inativar com aviso de impacto; sai da lista, volta com "Mostrar inativos" e Reativar) | VO-32 (404 nas sugestões); o filtro da busca ok | ok (Situação Aprovada 1, Em orçamento 3, Em andamento 1; Responsável 1; Período de janeiro 2; Atrasadas 0; Com alerta 0; iguais ao banco) | VO-31 | — (sem exportar) | — | — | ok (robô de permissões: menu, URL, botão e API) | ok | ok |
| Obra: cabeçalho | — | ok | ok | ok (Inativar, Reativar) | — | — | — | — | ok (Relatório para o cliente: PDF, WhatsApp, e-mail e link) | ok (Editar, Ajustar avanço com motivo obrigatório, Relatório, Novo aditivo abre a aba Aditivos, Cancelar, Inativar) | ok | ok | ok |
| Obra › abas: Resumo, Etapas, Planilha do contrato, Planilha de custo, Ordens de serviço, Diário, Entrega, Documentos, Financeiro, Histórico | ok (Aprovar; Nova etapa com duplo clique grava uma; Gerar OS cria uma OS por dia útil, 4 de 05 a 08/01, sem duplicar; Anotar dia; Nova pendência) | ok (varredura das 10 abas: nenhum clique morto, nenhum erro) | ok (Ajustar avanço: 30% e o motivo no banco) | — | — | ok (Todas as etapas, Mostrar canceladas) | — | — | — | ok | ok | ok; VO-33 | aba ativa fora da tela: VO-34 |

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
| Formulários por tipo, Impressão da OS, Retornos | — | ok | ok (Formulários por tipo, em Tipos de equipamento › Formulários: o vínculo grava ao escolher o tipo de OS, "Obrigatório" persiste e "Excluir vínculo" pede confirmação. Impressão da OS e Retorno programado: Salvar avisa, a mudança fica depois de recarregar e volta ao desfazer) | — | ok | ok | ok | ok |
| Categorias de produto | ok | ok | ok | ok | ok | ok | ok | VO-06 |
| Cargos | ok | ok | ok | ok | ok | ok | ok | VO-06 |
| QR Code, Horário comercial | — | ok | ok (Salvar avisa; sábado ligado e a página pública desligada ficam depois de recarregar e voltam ao desfazer) | — | ok | ok | ok | ok |

### 4.12 App do técnico (online e offline)

Testado como Rafael (técnico) num celular de 390, com localização liberada. Para ter OS no dia, duas OS dele (OS-1247 e OS-1253) foram trazidas para hoje na base de QA local.

| Tela | Online | Offline | 390 |
|---|---|---|---|
| Primeiro acesso (dados, assinatura, localização, privacidade, pagamento, instalar, foto) | ok | — | ok; D-06 |
| Meu dia e Agenda (14 dias) | ok | ok (abre do aparelho) | ok |
| OS: chegada ("Cheguei", aviso de longe do endereço) | ok | ok | ok |
| Equipamento: fotos de antes e depois, "Tudo normal", medições, fotos pedidas, "Ver o que falta" | ok | ok | ok (VO-09 mantido: o progresso conta as fotos, decisão do QA-01) |
| Concluir atividade: materiais, resumo automático, acompanhante | ok | ok ("concluída no celular, a enviar") | ok |
| Confirmação do cliente: assinatura e estrelas | ok | ok (fica "a enviar") | ok |
| Baixar PDF do relatório | ok (200, PDF com chegada, início e fim) | — | ok |
| Sincronização ao voltar a conexão | — | ok: 12 operações na fila; ao voltar, OS concluída, 17 respostas e 4 fotos no servidor | ok |
| Lançar despesa (tipo, valor, pagamento, foto do cupom), Corrigir e Excluir em Minhas despesas | ok | ok: lança com foto da galeria e fica "No aparelho"; corrigir mostra "Correção no aparelho"; ao voltar, o banco tem a despesa, o valor corrigido e a exclusão; VO-26 | ok |
| Ler QR | abre; sem câmera, cai em "Tirar foto do QR" | ok: o código digitado de um equipamento da OS do dia (QR-2142) abre o equipamento na atividade; um de fora (QR-2101) avisa que a ficha abre com internet | ok |
| Chat com o escritório (sem OS e por OS) | ok | ok: a mensagem fica com relógio e "Cancelar envio"; ao voltar, as duas (sem OS e da OS-1247) estão em `os_comentarios`; VO-27 | VO-10 |
| Desempenho (escore, faixas, posição, bônus, atrasos) | ok | — | ok |
| Perfil (despesas, pagamento, dados, assinatura, avisos, rota, localização, sincronização) | ok | — | ok |
| Checklist de veículo (exigido ao abrir o app) | ok: abre direto no checklist do PLR0A01; OK/NOK, observação e "Hoje não vou usar o veículo" | ok: enviado sem rede, libera o app na hora e chega ao servidor ao voltar (FEITO) | ok |

## 5. Próximos passos desta frente

0. Rodada de 22/12 (master 3362b930, build de produção na base de QA local):
   - Panorama: 48 rotas do operacional em 1440 e 390, sem erro de página, de console ou de API e sem rolagem lateral. O Mapa marca os pinos como "sem ação", porque o clique é do Leaflet: falso positivo.
   - Robô de permissões completo: 98 permissões, 1094 métodos de API sem login e 319 chamadas da outra empresa. Nenhum dado de outra empresa vazou. Dos achados dele:
     - "Editar o cadastro do cliente" na OS para quem não edita OS é falso positivo, porque o lápis segue `clientes.editar`.
     - Margem em `/api/produtos` é o SEG-10, e `csp-relatorio` sem login é de propósito: os dois são da frente de segurança.
     - Documentos da empresa e Licitações estão com o módulo desligado.
   - Cliques no cabeçalho, 10 por lista: Obras perdia 10 (VO-31); OS, Veículos, Contratos, Orçamentos, Clientes, Equipamentos, Estoque, PMOC, Colaboradores e Atividades, 0.
   - App do colaborador em 390, como técnico, depois da Agenda, do Perfil e do Concluir novos (#1209, #1216, #1218):
     - Meu dia, Agenda, Perfil, Desempenho, Minhas despesas, O que levar, Escritório e a execução da OS: nenhum erro, nenhum clique morto, nenhuma rolagem lateral.
     - Sem sinal, com o app aberto, Agenda e Perfil trocam normalmente. Recarregar sem sinal falhava: VO-35.
   - Próxima volta:
     - O escritório sem sinal (1440) mostra o erro do navegador e não a página `/offline` de `fallbacks`; a `/offline` está no precache. Era assim antes do #1293.
     - Concluir e o Perfil novo sem sinal, com a fila: ainda não refeitos.
     - Contratos e o valor do contrato (#1201): ainda não refeitos.
     - Relatório da OS: é da sessão do relatório único (exciting-edison), então só avisar.
     - Quem também mexe no operacional agora: a auditoria de padrão Field (dreamy-goodall: Veículos, Colaboradores, Equipamentos e a linha da OS, #1261, #1262 e #1267) e a linguagem (#1260). Não mexer nesses arquivos.

1. VO-07, feito (PR #1121). O clique perdido foi confirmado no build da master e corrigido nas seis rotas que leem a URL no servidor.
   - Medida (cliques perdidos, antes e depois): Orçamentos 9 de 10 → 0; Clientes 4 de 10 → 0; Equipamentos 6 de 10 → 0; Estoque 7 de 8 → 0 de 10; Painel 6 de 8 → 0; Agenda 3 de 8 → 0.
   - Ficaram com `loading.tsx`, porque não perderam cliques: OS, Contratos, Veículos e Projetos, 8 de 8 com troca direta da URL. Pendências também ficou: perde 4 de 8, mas a tela não troca a URL, então não afeta o uso.
   - Sem o esqueleto, a entrada pelo menu nessas telas leva de 110 a 180 ms na base local: D-14.
2. Robô, acessibilidade (`docs/varredura/robo/acessibilidade.md`), nas telas do operacional.

   Nomes e rótulos, feito (PR #1117; o axe-core não acha mais nenhuma violação nas seis rotas):
   - ROBO-06 a 09 e 14: o "Cliente" do Contrato (novo e editar) era um combobox sem nome. O rótulo não chegava ao seletor dentro do `Controller`; agora chega pelo contexto do campo, em todo formulário.
   - ROBO-17 e 18: no Relatório de manutenções, as setas, o Mês, o Ano e o Status ganharam nome.
   - ROBO-11 e 12: no Pedido de compra, cada rótulo do item (Qtd, Un. e os outros) aponta para o seu campo.
   - ROBO-15 e 16: no App do colaborador, os campos de arquivo escondidos têm nome e saem do Tab.
   - ROBO-10 (link do cliente sem nome) não se repetiu: `/clientes` não tem violações.

   Foco e Esc nos diálogos, feito:
   - ROBO-24, 25, 29, 30, 31, 33 e 34: o foco não entrava no diálogo (Nova ART, Nova contagem e os outros "Novo…"). Corrigido no componente Modal (PR #1113).
   - ROBO-27: com campo de `autoFocus` dentro, o Esc mandava o foco para o início da página (Novo colaborador). Mesmo PR.
   - ROBO-36: o Esc dos marcadores da OS e do orçamento perdia o foco (PR #1115).
   - Falsos positivos:
     - ROBO-26: o "Novo" da ficha do cliente é um menu, que o Esc fecha devolvendo o foco. O robô contou a ficha (camada) como o diálogo.
     - ROBO-35: a lista dos marcadores é um menu suspenso, não um diálogo; o Tab sai dele de propósito.
     - ROBO-28 e 32: o "Filtros" é o da lista que fica por baixo da ficha aberta em camada.

   Contraste:
   - ROBO-19 (cinza claro em texto): as contagens das abas e do painel de totais foram corrigidas (PR #1122). O texto de espera dos seletores, que é o resto, ficou como decisão: D-15.
   - ROBO-20 a 23 são do Financeiro e do Portal, fora do operacional: ficam para as frentes desses módulos.
3. Comparação com os prints do Field (19/12).
   - Painel x Início:
     - "Precisa da sua atenção": ok. Já tem as atrasadas com o maior atraso em dias e as solicitações aguardando triagem com a origem (portal ou WhatsApp). Os dois números abrem a lista filtrada.
     - "Operação do dia": ok. Tem a contagem por situação, a barra por cor, a lista por horário, "atividades em paralelo" com os rostos e "Ver no calendário".
     - Divergências: o selo da situação em cada linha (VO-29, PR #1124) e a situação "Pausada" (D-16).
   - Lista de OS: ok. O Field mostra Identificador, Tipo, Cliente e Localização. O Frivo tem essas colunas e mais algumas; a Localização sai primeiro quando falta espaço e volta pelo "Colunas".
   - Ficha da OS: ok. As abas são as mesmas, com os contadores nos mesmos lugares, e o cartão da atividade tem Compartilhar, Editar e Arquivar.
     - "Mais opções": o Field tem Imprimir, Exportar para o Conta Azul, Arquivar atividades e Abrir relatório. No Frivo, o PDF fica à vista ("Exportar em PDF") e não há integração com o Conta Azul; o resto é igual.
     - Comentários: Comunicação interna e externa, iguais. O Frivo tem também "Entre as equipes".
     - "Observação: Não atribuído", no cartão sem observação, é o texto do Field, de propósito.
   - Ficam com outra sessão (Op1), que compara com os mesmos prints: sino, Agenda, Equipamentos, Veículos e Atividades. Nessas cinco, este mapa só marca o que o Op1 já resolveu, quando os PRs dele saírem.
4. Espera PR de outra sessão, porque o arquivo é o mesmo: o VO-15, depois do #1078 (`components/financeiro/despesas-campo-view.tsx`). O VO-30 esperava o #1082 e está no PR #1126.

Observação de padrão: o "Inativar" dos cadastros usa "Voltar / Sim, inativar" e o "Excluir" usa "Cancelar / Excluir". Funcionam os dois; fica registrado para quem for padronizar os diálogos.
