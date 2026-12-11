# Cadastros iguais ao Field: o que cada clique faz

Paridade dos cadastros do operacional com o Field Control: **Clientes** (com Localizações e Contatos), **Equipamentos**
e **Equipes** (Colaboradores e Grupos de permissão). A OS, as Atividades e os Orçamentos são de outra frente
(`passagem.md` e `cliques.md`); o Calendário não muda.

Regras do pedido (11/12): a mesma ordem, os mesmos campos e o mesmo caminho do Field, com a casca do Frivo. Cada botão
funciona de verdade. **Arquivar e Inativar não apagam**: o registro some da lista padrão e volta pelo filtro. A aba
Atendimento e o Histórico vêm dos registros reais e são só leitura. O que só o Frivo tem (PMOC, contratos, portal do
cliente, acessos por local, próxima manutenção) fica no lugar natural. Telas de gestão só no computador: os prints são
em 1366, com a empresa de demonstração; no celular, basta não quebrar. Os prints do Field não entram no repositório:
o Field vem descrito com palavras nossas.

"Ligado" quer dizer que o clique grava, busca ou leva aonde diz, conferido no navegador. Os testes estão citados.

## Clientes: a lista

PR da lista (parte C1). Prints: `prints/cadastros/c-antes-lista-1366.png`, `c-depois-lista-1366.png`,
`c-depois-filtros-1366.png` e `c-depois-mapa-1366.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Entrar | Clientes › Clientes no menu | Clientes no menu | Sim |
| Alto da lista | Importar, Exportar Excel, Customizados, Mapa, Colunas, Filtrar, Atualizar e Novo cliente | Importar, Exportar para o Excel (o rótulo evita as duas maiúsculas seguidas, regra do Frivo), Mapa, Colunas, Filtrar, Atualizar e Novo cliente, nessa ordem. **Customizados sem par**: o Frivo não tem cadastro de campos customizados | Sim (`clientes-lista-field`) |
| Importar | Importa clientes de outro sistema | Abre a importação por planilha (clientes, locais, contatos e equipamentos, na ordem certa). Só com `clientes.criar` | Sim |
| Exportar Excel | Baixa a planilha | Baixa o .xlsx de todos os clientes no formato da importação (editar e subir de novo atualiza, não duplica) | Sim |
| Mapa | Mostra os clientes no mapa | Abre a janela "Mapa dos clientes" com os locais (com coordenada) dos clientes que a lista mostra, com os mesmos filtros. Diz quantos clientes ficaram fora por não ter coordenada. O cartão de cada local leva ao cliente. Rota `GET /api/clientes/mapa`, só leitura | Sim |
| Colunas | Escolher e ordenar as colunas | O mesmo "Colunas" das tabelas do Frivo, agora no alto da tela: pesquisar, marcar, arrastar, Restaurar padrão; guardado por pessoa | Sim |
| Filtrar | Gaveta de filtros | A gaveta "Filtros" (a mesma da lista de OS): Segmento, Situação financeira (só inadimplentes) e **Arquivados**. Estrela de favorito, Limpar filtros. Os parâmetros do endereço são os de antes (links antigos valem) | Sim |
| Atualizar | Carrega a lista de novo | Igual, girando enquanto carrega | Sim |
| Novo cliente | Abre o cadastro novo | Abre `/clientes/novo` | Sim |
| Pesquisar | — (fica na gaveta) | A busca por nome, fantasia e CPF/CNPJ continua na faixa de cima da tabela, com as sugestões | Sim |
| Colunas da tabela | Nome, CPF/CNPJ, Primeira visita, Última visita, Total de visitas, Média…, Ações | Nome, CPF/CNPJ, **Primeira visita**, **Última visita**, **Total de visitas**, **Média de avaliação** e, do Frivo, Telefone. Segmento, Locais e OS ligam em Colunas | Sim |
| Primeira e Última visita, Total de visitas | Datas e contagem das visitas | Uma visita é uma atividade concluída de uma OS do cliente; o dia é o da conclusão (nas antigas sem essa data, o agendado). Sem visita: "-" e 0. Quem tem "Ver só os próprios" em OS conta só as OS dele | Sim |
| Ordenar pelas colunas | Setas em cada coluna | Nome, CPF/CNPJ, as três de visita (quem não tem visita fica no fim) e, em Colunas, Segmento, Locais e OS | Sim |
| Média de avaliação | A média das avaliações ("Não avaliado" quando não há) | A média das notas do aceite das OS, com quantas avaliações; sem nota, "—" | Sim |
| Selecionar (caixa da linha e da página) | Marca | Marca para as ações em lote | Sim |
| Ações da linha | Lápis abre o cliente | Visualização rápida, Editar (lápis) e Arquivar/Desarquivar (o mesmo diálogo da ficha) | Sim |
| Paginação | "Por página" e "Exibindo 1-25 de 168", primeira, anterior, próxima, última | "Mostrando 1–8 de 8 clientes", por página (25, 50, 100) e os números das páginas | Sim |

**Arquivados:** no Frivo o cliente arquivado é o inativo de sempre (`ativo = false`): sai da lista padrão e volta pelo
filtro Arquivados; nada é apagado.

### Varredura dos cliques de Clientes (11/12)

Conferida no navegador, em 1366, com a empresa de demonstração, depois do C1 a C3 publicados. Prints:
`prints/cadastros/c-depois-importar-1366.png`, `c-depois-arquivar-1366.png` e `c-depois-arquivados-1366.png`.

| Clique | O que acontece no Frivo | Ligado |
|---|---|---|
| Importar | Abre "Importar planilha" com as quatro etapas na ordem (1. Clientes, 2. Unidades, 3. Contatos, 4. Equipamentos), o modelo em .xlsx e .csv (baixa de verdade) e o campo do arquivo. Esc fecha | Sim |
| Exportar para o Excel | Baixa `clientes-AAAA-MM-DD.xlsx` (planilha de verdade, no formato da importação) | Sim |
| Customizados | Sem par: o Frivo não tem campos customizados (ver "Sem par no Frivo") | — |
| Mapa | Abre "Mapa dos clientes" com um marcador por local com coordenada (8 no demo), com os mesmos filtros da lista. Esc fecha | Sim |
| Colunas | Lista as colunas (Nome, CPF/CNPJ, Primeira visita, Última visita, Total de visitas, Média de avaliação, Telefone, Segmento, Locais, OS). Marcar Segmento põe a coluna; Restaurar padrão tira | Sim |
| Atualizar | Carrega a lista de novo | Sim |
| Arquivar (ficha) | "Arquivar cliente X?" com o que continua andando (contratos, OS, orçamentos, contas a receber); "Sim, arquivar" grava, avisa "Cliente arquivado." e o botão vira Desarquivar | Sim |
| Arquivar (linha) | **Corrigido nesta varredura:** a linha ainda dizia "Inativar cliente", com o texto antigo. Agora é o mesmo Arquivar da ficha (mesmo diálogo, mesmo aviso) | Sim |
| Arquivar (em massa) | **Corrigido:** a barra dizia Inativar e Reativar. Agora Arquivar e Desarquivar, com o texto do filtro Arquivados. "Resultado: 1 feita" | Sim |
| Selo do arquivado | **Corrigido:** na lista, na visualização rápida e no topo da ficha o selo dizia "Inativo". Agora "Arquivado" | Sim |
| Filtro Arquivados | Mostra só os arquivados, com o selo; Desarquivar (ficha, linha ou em massa) devolve à lista padrão | Sim |
| Filtro lembrado | Como em toda lista do Frivo, o filtro do dia fica lembrado: quem filtrou Arquivados e volta a Clientes no mesmo dia cai no mesmo filtro (o "Filtrar" mostra o número de filtros ligados). "Limpar filtros" volta à lista padrão | Sim |
| Exportar (ficha) | Abre a impressão da ficha (salvar em PDF ou imprimir) | Sim |
| Histórico | Arquivar e Desarquivar, por qualquer caminho, entram no Histórico do cadastro (ARQUIVADO e DESARQUIVADO, de e para na Situação) | Sim |

## Clientes: o cliente aberto

PR do painel (parte C2). Prints: `prints/cadastros/c-antes-ficha-1366.png`, `c-depois-ficha-geral-1366.png` e
`c-depois-ficha-atendimento-1366.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Abrir o cliente | Clicar no cliente abre por cima da lista, encostado à direita | Igual: o nome, a linha da tabela, o cartão do celular e o lápis abrem o painel por cima da lista, que fica montada (filtros, página e rolagem). No celular, a tela toda | Sim (`clientes-painel-field`) |
| Link direto `/clientes/<id>` | — | Abre o mesmo painel, com a lista por baixo | Sim |
| X do topo | Fecha e volta à lista | Igual: volta à lista como estava (com os filtros) | Sim |
| Esc | — | Fecha, como o X, se não há janela, menu ou campo com o foco (a mesma regra da OS) | Sim |
| Voltar do navegador | Volta | Volta à lista | Sim |
| Clicar fora | — | Não fecha (como a OS): só o X e o Esc | Sim |
| Topo | Lápis, nome, "Atualizado dd/mm/aaaa hh:mm"; Exportar, Arquivar e X | Nome e "Atualizado dd/mm/aaaa hh:mm" (a última gravação do cadastro); Exportar, Arquivar e X. Do Frivo, no mesmo lugar: a linha com razão social, documento e cidade, os sinais (média, inadimplente, contrato), "Novo ▾" (OS, orçamento, contrato) e Editar | Sim |
| Exportar | Exporta o cliente | Abre a impressão da ficha (salvar em PDF ou imprimir) | Sim |
| Arquivar | Arquiva | Pergunta e arquiva: o cliente sai da lista e volta pelo filtro Arquivados; nada é apagado. Arquivado, o botão vira "Desarquivar". Arquivar com `clientes.excluir`, desarquivar com `clientes.editar` | Sim |
| Abas | Geral, Atendimento, Modelos, Anexos (n), Campos customizados, Histórico | Geral, Atendimento, Anexos (n, também 0), Histórico e, do Frivo, Portal e Comunicação. **Modelos** e **Campos customizados** sem par | Sim |
| Link antigo `?aba=enderecos` | — | Abre a Geral (os locais estão nela) | Sim |
| Geral › Dados do cliente | Imagem (Trocar imagem, excluir), Etiquetas, Nome, CPF/CNPJ, Observações, editáveis ali | Imagem (Enviar, Trocar, Excluir gravam na hora), Nome, CPF/CNPJ e Observações. **Diferença:** no Field os campos se editam ali; no Frivo o lápis "Editar" abre o cadastro completo no mesmo painel (ele confere CNPJ, inscrição estadual e endereço juntos). Etiquetas: veja "Clientes: etiquetas" | Sim |
| Geral › Dados da localização | Locais com Principal, endereço e lápis; Nova localização | Os locais (o mesmo gerenciador da antiga aba Locais): Principal, endereço, copiar, compartilhar, mapa, laudos, lápis e "Novo endereço" | Sim |
| Contatos (coluna da direita) | "Contatos (n)", Adicionar contato, lista | "Contatos (n)", a lista e "Novo contato" (o gerenciador de sempre: principal, cargo, telefone, e-mail, inativar) | Sim |
| Geral (só o Frivo) | — | Depois dos blocos do Field: Próxima manutenção (retorno programado) e os outros dados do cadastro (identificação, endereço principal, fiscal, comercial, cobrança, obras entregues) | Sim |
| Atendimento | Linha do tempo por dia: avatar, "Atividade concluída", hora, Responsável, Tipo de atendimento, Ordem de serviço e o link | Igual ("Linha do tempo"): as atividades das OS do cliente por dia, da mais nova para a mais antiga, com a situação (agendada, em andamento, concluída, cancelada), a hora ("sem horário" quando não tem), o responsável, o tipo e a OS; o link abre a OS. Só leitura. Do Frivo, ao lado: "Ordens de serviço" (a lista das OS com período, busca e Nova OS) e as conversas do WhatsApp. Rota `GET /api/clientes/[id]/atendimentos` | Sim |
| Anexos | Anexos do cliente | Os anexos de sempre (ver, enviar, excluir conforme a permissão) | Sim |
| Histórico | Cartões por dia: "Elano Lau atualizou o cliente", hora, e cada campo em De → Para; "Cliente criado por …" | Igual ("Cadastro"): cada gravação do cadastro (criar, editar, trocar ou excluir a imagem, arquivar, desarquivar, também pela ação em massa) com quem fez, a hora e os campos de → para. Cliente de antes do histórico mostra só a criação, pela data do cadastro. Só leitura. Do Frivo, ao lado: "Tudo o que aconteceu" (o histórico de sempre: OS, orçamentos, contratos). Tabela `cliente_alteracoes` (SQL aditivo `prisma/sql/2027-05-29_cliente_alteracoes.sql`), rota `GET /api/clientes/[id]/alteracoes` | Sim |
| Histórico › gravar sem a tabela | — | Se o SQL ainda não rodou, o cadastro grava normalmente; só o histórico fica sem a linha | Sim |
| Editar | — (edita ali) | Abre a edição no mesmo painel, com a lista por baixo; Salvar e Cancelar voltam à ficha no painel. Aberto por link direto, a edição esconde a ficha enquanto está aberta | Sim |
| Novo cliente (do alto da lista) | Abre o cadastro | Abre no lugar da lista, sem painel | Sim |

### Clientes: etiquetas (C4)

PR das etiquetas. Prints: `prints/cadastros/etq-antes-geral-1366.png`, `etq-depois-geral-1366.png`,
`etq-depois-gaveta-1366.png` e `etq-depois-filtro-1366.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Adicionar etiquetas | Botão acima do nome, na Geral | **Novo:** o mesmo botão, entre a imagem e o nome. Abre o campo com as etiquetas já usadas na empresa como sugestão; Enter (ou Adicionar) grava na hora. Repetida (maiúsculas e minúsculas contam igual) é ignorada; a grafia que a empresa já usa vale. Até 20 por cliente, 40 letras cada | Sim (`clientes-etiquetas`) |
| Fechar o campo | — | Esc ou Fechar fecham o campo sem fechar o painel | Sim |
| Tirar uma etiqueta | X da etiqueta | X da etiqueta: grava na hora | Sim |
| Sem permissão de editar | — | Só mostra as etiquetas (sem botão nem X); sem etiqueta, nada aparece | Sim |
| Histórico | De e para | Cada mudança entra no Histórico do cadastro: "Etiquetas", de e para | Sim |
| Filtrar a lista | — | **Novo:** filtro "Etiqueta" na gaveta Filtrar, com as etiquetas da empresa (`?etiqueta=`, lembrado no dia); some quando a empresa não usa nenhuma | Sim |
| Coluna | — | **Novo:** coluna "Etiquetas" em Colunas (desligada no padrão) | Sim |
| Onde fica | — | Coluna `etiquetas` (texto[]) em `clientes`, com índice para o filtro (SQL aditivo `prisma/sql/2027-06-01_cliente_etiquetas.sql`); rotas `PUT /api/clientes/[id]/etiquetas` (Clientes › Editar) e `GET /api/clientes/etiquetas` (sugestões). **O SQL roda antes do merge**: o cliente é lido com todas as colunas | Sim |

## Equipamentos: a lista e o equipamento aberto

PR de Equipamentos. Prints: `prints/cadastros/e-antes-lista-1366.png`, `e-antes-ficha-1366.png`,
`e-depois-geral-1366.png`, `e-depois-anexos-1366.png` e `e-depois-historico-1366.png`. A lista não mudou (o print
"depois" saiu igual ao "antes"): o que muda é o que acontece ao abrir um equipamento.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Entrar | Cadastros › Equipamentos | Equipamentos no menu | Sim |
| Abrir o equipamento | Clicar na linha abre a gaveta por cima da lista | Igual: o nome na tabela e o cartão do celular abrem a ficha num painel por cima da lista, que fica montada (filtros, página, rolagem). No celular, a tela toda | Sim (`equipamentos-field`) |
| Link direto `/equipamentos/<id>` (também o atalho do QR Code, `?aba=atendimentos`) | — | Abre o mesmo painel, com a lista por baixo e a aba pedida | Sim |
| X do topo | Fecha e volta à lista | Igual: volta à lista como estava. No painel, o atalho "← Equipamentos" da foto some (o X faz o papel) | Sim |
| Esc | — | Fecha, como o X, se não há janela, menu ou campo com o foco | Sim |
| Voltar do navegador | Volta | Volta à lista | Sim |
| Topo | Foto, nome, ações | Do Frivo, no mesmo lugar: foto, local (cliente › local › setor › ambiente), nome, modelo, série e TAG, os selos (tipo, situação, garantia, QR), Abrir OS, QR Code, Editar e Inativar, e os quatro números (último atendimento, próxima manutenção, atendimentos, garantia) | Sim |
| Inativar | Inativa | Pergunta (e diz de quais OS futuras dos planos ele sai) e inativa: sai das listas de seleção e da lista padrão, e volta pelo filtro de inativos; nada é apagado. Inativo, o botão vira "Reativar". Os dois entram no Histórico | Sim |
| Abas | Geral, Anexos, Atendimento, Histórico | Geral, Anexos, Atendimento (n), Histórico, nessa ordem, e depois, do Frivo, Visão geral e Formulários (n). Abre na Geral | Sim |
| Links antigos | — | `?aba=dados` e `?aba=geral` abrem a Geral; `?aba=atendimentos` e `?aba=atendimento`, o Atendimento; `?aba=visao`, a Visão geral; `?aba=historico` agora é o Histórico do cadastro (os atendimentos têm a aba deles) | Sim |
| Geral | Imagem, Cliente, Local, Setor, Ambiente, Número de série, Tipo, Modelo, QR code, TAG, Capacidade | O bloco "Dados do equipamento" com esses onze, nessa ordem e sempre à vista (vazio mostra "-"), e "Ver equipamentos deste local". Depois, do Frivo: Especificações técnicas (marca, ano, fluido, tensão, potência, fase, corrente, instalação), Unidade externa, Garantia e Observações | Sim |
| Anexos | Fotos e arquivos do equipamento | Só leitura, dos registros reais: Fotos do cadastro, Fotos dos atendimentos (com a OS e a data; clicar abre a foto) e Arquivos das OS (só com permissão de ver OS). Quem tem "Ver só os próprios" vê só as das OS dele. Para trocar a foto do cadastro, Editar. Rota `GET /api/equipamentos/[id]/anexos` | Sim |
| Atendimento | Linha do tempo dos atendimentos | A linha do tempo de sempre (atividades das OS do equipamento, com técnico, checklist, fotos e relatório). Só leitura | Sim |
| Histórico | Cartões: quem alterou o equipamento, hora, cada campo de → para | Igual: cada gravação do cadastro (cadastrar, editar, editar o contexto, inativar e reativar, também em massa) com quem fez, a hora e os campos de → para, e as correções feitas em campo pelo técnico que valeram ("corrigiu o cadastro em campo", com o link da OS). Equipamento de antes do histórico mostra só o cadastro, pela data. Tabela `equipamento_alteracoes` (SQL aditivo `prisma/sql/2027-05-30_equipamento_alteracoes.sql`), rota `GET /api/equipamentos/[id]/historico-cadastro` | Sim |
| Histórico › gravar sem a tabela | — | Se o SQL ainda não rodou, o cadastro grava normalmente; só o histórico fica sem a linha | Sim |
| Editar | — | Abre a edição no mesmo painel, com a lista por baixo; Salvar volta à ficha no painel, já com a linha nova no Histórico. Aberto por link direto, Salvar recarrega a ficha | Sim |
| Novo equipamento, Cadastrar pela foto e Conferir cadastro (do alto da lista) | Abre o cadastro | Abrem no lugar da lista, sem painel | Sim |

## Sem par no Frivo (cadastros)

- **Customizados** (campos customizados do cliente) e a aba **Campos customizados**: o Frivo não tem esse cadastro.
- Aba **Modelos** (o estilo dos links públicos da OS e do orçamento por cliente): o Frivo tem um só modelo de relatório
  por empresa (Configurações › Impressão da OS).

## Equipes: Colaboradores

PR de Colaboradores. Prints: `prints/cadastros/q-antes-lista-1366.png`, `q-antes-colaborador-1366.png`,
`q-depois-lista-1366.png`, `q-depois-colaborador-1366.png`, `q-depois-demitir-1366.png` e
`q-depois-demitidos-1366.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Entrar | Equipes › Colaboradores | Colaboradores no menu | Sim |
| Lista | Nome, situação e dados de cada colaborador | Colaborador (foto e nome), cargo e função, equipe, contato, atividades, avisos e **Status** (Ativo, Férias, Afastado, Inativo e, novo, **Demitido**, com a data no título). Do Frivo: os números do alto (Ativos, Inativos, **Demitidos**, Técnicos, Sem equipe, Férias e afastados, documentos), os filtros e as ações em massa | Sim (`colaboradores-field`) |
| Abrir o colaborador | Clicar abre por cima da lista | Igual: o nome, a linha, o cartão e o lápis abrem a ficha num painel por cima da lista, que fica montada (filtros, página e rolagem). No celular, a tela toda | Sim |
| Link direto `/colaboradores/<id>/editar` | — | Abre o mesmo painel, com a lista por baixo | Sim |
| X do topo | Fecha e volta à lista | Igual: volta à lista como estava | Sim |
| Esc | — | Fecha, como o X, se não há janela, menu ou campo com o foco | Sim |
| Topo | Nome, situação, Inativar, Demitir e X | Nome, a situação (Ativo, Inativo ou "Demitido em dd/mm/aaaa", com o motivo no título), Inativar, **Demitir** e X | Sim |
| Inativar | Inativa | O de sempre: diz o que muda (equipes, OS, login), pergunta e inativa; sai da lista padrão e volta pelo filtro Inativos. Nada é apagado. Inativo, o botão vira Reativar | Sim |
| Demitir | Demite | **Novo.** Pede a data da demissão (hoje, por padrão; não antes da admissão) e o motivo (opcional), e passa pelas mesmas travas do Inativar (permissão `equipes › excluir`, bloqueios). O demitido fica inativo, sai da lista padrão e dos Inativos e volta pelo filtro **Demitidos**. A anotação "Demitido em …" entra nas observações, como a do Inativar. Nada é apagado. Tabela `tecnicos` ganha `data_demissao` e `motivo_demissao` (SQL aditivo `prisma/sql/2027-05-31_colaborador_demissao.sql`), rota `POST /api/tecnicos/[id]/demitir` | Sim |
| Readmitir | — | No demitido, o Reativar vira **Readmitir** (topo e linha): volta às listas e a data e o motivo da demissão saem | Sim |
| Dados | Dados do colaborador | Aba Dados pessoais: foto, nome, CPF, RG, nascimento, e-mail, endereço | Sim |
| Telefones | Telefones do colaborador | Na mesma aba: Telefone, com "É WhatsApp" | Sim |
| Jornada | Dias e horários | Aba Dados profissionais: a jornada em faixas (dias, entrada, saída, intervalo) ou em escala ("12x36…") | Sim |
| Habilidades | Os tipos de OS que ele atende | Aba **Habilidades** (antes "Competências"): os tipos de OS que ele executa; só eles são sugeridos ao criar a OS | Sim |
| Do Frivo, na ficha | — | Documentos, Admissão, Acesso ao app, Dados financeiros / Folha, a assinatura e os dados de pagamento, cada um com a permissão dele | Sim |
| Salvar e Cancelar | Grava ali | No painel, voltam à lista como estava; fora dele, à lista | Sim |
| Novo colaborador | Abre o cadastro | A janela de cadastro rápido de sempre, por cima da lista | Sim |

## Varredura dos cliques de Equipamentos e Colaboradores (11/12)

Conferida no navegador, em 1366, com a empresa de demonstração, depois do PR de Colaboradores publicado (comparada com os
prints e01 a e03 e q01 a q04 do Field). Prints: `prints/cadastros/v-antes-equipamentos-1366.png`,
`v-depois-equipamentos-1366.png`, `v-antes-colaboradores-1366.png`, `v-depois-colaboradores-1366.png`,
`v-depois-colaboradores-colunas-1366.png`, `v-antes-habilidades-1366.png` e `v-depois-habilidades-1366.png`.
**Corrigido** marca o que mudou nesta varredura.

### Equipamentos

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| QR Codes (alto da lista) | Ícone de QR no alto | **Corrigido:** botão QR Codes no alto, que leva à tela das etiquetas (gerar, vincular, imprimir). Só com o módulo QR Codes e a permissão de ver | Sim |
| Exportar para o Excel | Ícone do Excel no alto | **Corrigido:** baixa `equipamentos-AAAA-MM-DD.xlsx` (todos, no formato da importação: editar e subir de novo atualiza). Para quem vê Equipamentos | Sim |
| Atualizar | Ícone de atualizar no alto | **Corrigido:** carrega a lista de novo (o ícone gira enquanto carrega) | Sim |
| Alto em 1366 | — | **Corrigido:** QR Codes, Exportar e Atualizar ficam só com o ícone (com título e nome acessível) até a tela larga; em 1366 o alto cabe numa linha (antes, Por foto e Novo equipamento quebravam) | Sim |
| Filtrar | Ícone de filtro | Os filtros ficam à vista (busca, cliente, local, setor, tipo, status, situação, garantia, cadastro) e "Mais" abre QR, fluido e medição. Status: ativos, inativos, todos | Sim |
| Colunas | Número de série, Modelo, Tipo, Cliente, Início e Fim da garantia, Status, Criado em | Equipamento, Identificação (modelo, S/N, TAG), Ambiente, Cliente e unidade, Garantia (fim), Últ. atend. e, **novas e escondidas por padrão**, Início da garantia e Cadastrado em. O status é o selo ao lado do nome | Sim |
| Atalhos (Ativos, Parados, Em atenção, Garantia vencendo e vencida, Sem QR) | — | Do Frivo: cada um filtra a lista | Sim |
| Olho, QR, lápis e Inativar da linha | Lápis | Olho abre a ficha no painel; QR abre a ficha com o QR (`?qr=1`); lápis abre a edição; Inativar pergunta ("Sai das listas de seleção…", Cancelar e Inativar) | Sim |
| Ficha: abas | Geral, Anexos, Atendimento, Histórico | Geral, Anexos, Atendimento (n), Histórico, Visão geral e Formulários; cada aba troca o conteúdo | Sim |
| Ficha: Abrir OS | — | Abre a OS nova já com cliente, local, equipamento e a descrição | Sim |
| Ficha: QR Code | — | Mostra o código, o link público, Imprimir etiqueta, Baixar QR Code e Desvincular | Sim |
| Ficha: Inativar | Inativar | **Corrigido:** antes de perguntar, busca de quais OS futuras dos planos ele sai; com a rede lenta o clique parecia não fazer nada. Agora o botão trava e gira na hora, e a pergunta vem em seguida | Sim |
| Ficha: Editar, X e Esc | — | Editar abre a edição no painel; X e Esc voltam à lista como estava | Sim |

### Colaboradores

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Exportar Excel | No alto | **Corrigido:** baixa `colaboradores-AAAA-MM-DD.xlsx` (formato da importação). Só para quem gerencia a equipe: a planilha leva CPF, telefone e endereço | Sim |
| Atualizar | No alto | **Corrigido:** carrega a lista de novo | Sim |
| Colunas | Situação, Nome, CPF/CNPJ, E-mail, Geolocalização, Admissão, Demissão | Colaborador, Cargo e função, Equipe, Contato, Atividades, Avisos, Status e, **novas e escondidas por padrão**, CPF, E-mail, Admissão e Demissão. O CPF só sai do servidor para quem gerencia a equipe (a regra da ficha). Geolocalização: sem coluna no Frivo | Sim |
| Filtrar | Botão Filtrar | Os filtros ficam à vista (busca, status, função, cargo, equipe) e os atalhos (Ativos, Inativos, Demitidos, Técnicos, Sem equipe, Férias e afastados, documentos) filtram a lista | Sim |
| Equipes | — | Do Frivo: abre a gaveta das equipes | Sim |
| Ficha: Inativar e Demitir | Inativar, Demitir | Perguntam (Demitir pede a data e o motivo); Voltar desiste sem gravar | Sim |
| Ficha: Telefones | Telefones (n), com DDI, número, tipo, nome do contato, Principal e "Adicionar telefone" | Mantido de propósito: um telefone com a chave "É WhatsApp" (decisão COL-13, aprovada em 07/12). Os números antigos diferentes ficam guardados e aparecem na ficha | Sim |
| Ficha: Habilidades | Filtrar habilidades, Adicionar tipos de OS, lixeira por item e lixeira de todas | Os tipos de OS marcáveis e, **corrigido**, o "Filtrar habilidades" (pelo nome, sem acento; Enter não envia o cadastro), a contagem de marcadas e "Tirar todas" (vale ao salvar) | Sim |
| Ficha: Cancelar, X e Esc | Fecha | Voltam à lista como estava | Sim |

## Equipes: Perfis de acesso (os Grupos de permissões do Field)

PR de Perfis de acesso. Prints: `prints/cadastros/gp-antes-perfis-1366.png` (a gaveta de Configurações, o único
caminho até aqui), `gp-depois-lista-1366.png`, `gp-depois-inativos-1366.png` e `gp-depois-novo-1366.png`.

O nome continua "Perfis de acesso": é o termo do Frivo em todo o sistema (o seletor do usuário e do colaborador, as
travas, as mensagens). O que muda é o lugar e a lista.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Entrar | Equipes › Grupos de permissões | **Novo:** Equipes › Perfis de acesso, logo abaixo de Colaboradores, uma página inteira (`/perfis-acesso`). O item aparece para quem pode listar o cadastro (Configurações › Visualizar ou Equipes › Gerenciar, a regra de sempre); quem chega pelo endereço sem isso vai para "Sem permissão". A gaveta de Configurações › Pessoas e acesso › Perfis de acesso continua, com a mesma tela | Sim (`perfis-acesso-field`) |
| Lista | Nome, Descrição, Tipo, Status e Editar | **Nome** (com a cor e o selo "Padrão"), **Descrição** (numa linha, o texto inteiro no título), **Tipo**, **Situação** (Ativo ou Inativo) e, do Frivo, **Em uso** (quantos usuários e colaboradores). Todas ordenam pelo cabeçalho. Antes: Perfil, Tipo e Em uso | Sim |
| Editar (lápis) | Abre o grupo | Abre a gaveta do perfil: nome, cor, tipo, descrição e a matriz de permissões | Sim |
| Filtrar por Tipo | Tipo | **Novo:** filtro Tipo (Administrador, Supervisor, Financeiro, Técnico, Auxiliar, Administrativo, Personalizado), na URL (`?tipo=`) e lembrado no dia como os outros filtros | Sim |
| Filtrar por Estado | Estado | As abas Ativos, Inativos e Todos, com as contagens | Sim |
| Pesquisar | Lupa | Campo de busca por nome e descrição | Sim |
| Atualizar | Relê a lista | **Novo:** Atualizar relê a lista sem recarregar a página (filtros e página ficam) | Sim |
| Novo grupo | Abre o cadastro | Novo perfil de acesso: a gaveta do perfil vazia; Esc fecha | Sim |
| Do Frivo, na linha | — | Duplicar (cria "<nome> (cópia)", personalizado) e Inativar, que lista quem usa o perfil antes de confirmar. Nada é apagado; o inativo volta pela aba Inativos | Sim |
| Paginação | Itens por página | 50 por página e as setas | Sim |
