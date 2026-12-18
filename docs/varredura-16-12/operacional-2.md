# Varredura geral do Operacional, parte 2 (16/12)

Telas: Início (Painel, Pendências, Atendimento, Clientes), Estoque, Comercial, Equipes e Configurações. Operações, Equipamentos e Frota ficaram com a outra sessão.

## Como foi feita
- Cada tela foi lida no código, botão por botão: de onde se entra, para onde cada link leva, o que cada ação chama na API, a permissão e o filtro de empresa de cada lado.
- Com dados de teste locais (seed do PostgreSQL), as ações de criar, editar, excluir e inativar foram conferidas pela API e pelos testes de cada tela.
- A passada no navegador foi feita depois, com o build de produção da master (43fd9d96), em 1366x768. Foram 87 telas, contando as rotas antigas de Configurações. Em cada uma foram anotados o status, os erros do console, as chamadas à API com erro, os emoji e a largura. O resultado está na seção "Passada no navegador".
- Tipo: **Seguro** se corrige sem mudar regra nem tirar nada que o usuário usa; **Decisão** se precisa do Edione (tira algo da tela, muda dado gravado ou muda regra).

Legenda dos IDs: ES Estoque, EQ Equipes, IN Início, CO Comercial, CF Configurações.

## Estoque

| ID | Classe | Grav. | Tela | Problema | Onde | Correção | Tipo |
|---|---|---|---|---|---|---|---|
| ES-01 | Quebrado | Média | Pedido avulso | O WhatsApp do comprador abre com `window.open` depois do `await` do POST, e o navegador bloqueia o pop-up em silêncio | components/compras/novo-pedido-avulso.tsx:15, compras-secao.tsx:108 | `abaPendente()`, como no pedido-painel | Seguro |
| ES-02 | Quebrado | Média | A separar / A devolver | A fila e a tela da OS não aplicam o escopo "Ver só os próprios", mas a API aplica: a pessoa preenche tudo e o Confirmar responde 404 | separacao/page.tsx:29, separacao/[osId]:19, devolucao/page.tsx:26, devolucao/[osId]:19 | Aplicar o mesmo escopo na fila e na página | Seguro |
| ES-03 | Quebrado | Média | Extrato | A entrada lançada à mão ("Chegou material") é gravada com origem COMPRA e aparece como "Compra" no extrato e no filtro | lib/estoque/regras.ts:37 e :122 | Origem própria para a entrada manual | Decisão (muda dado gravado) |
| ES-04 | Quebrado | Baixa | Nota de compra | O aviso diz "conta a pagar criada" mesmo com o Financeiro desligado | components/compras/conciliacao-nota.tsx:155 | Mensagem conforme `temFinanceiro` | Seguro |
| ES-05 | Quebrado | Baixa | Painel | O card "Compras pendentes" conta só os abertos, mas o link abre a lista sem filtro | components/dashboard/blocos.tsx:317 | `?abertos=1`, como o sino | Seguro |
| ES-06 | Quebrado | Baixa | Nota / Pedido | Os links para a conta a pagar e para a NF aparecem sem conferir a permissão e levam a /sem-permissao | estoque/notas/[id]/page.tsx:305, pedido-painel.tsx:274 | Texto sem link para quem não tem acesso | Seguro |
| ES-07 | Sem ação | Média | Saldos | "Importar NF de compra" só navega até Notas, e lá é preciso clicar de novo em "Importar XML" | components/estoque/estoque-barra.tsx:54 | Abrir já a gaveta de importação | Seguro |
| ES-08 | Sem ação | Baixa | Pedido | A API de cancelar aceita motivo, mas a tela nunca pergunta (a contagem e a nota perguntam) | pedido-painel.tsx:140 | Pedir o motivo | Decisão |
| ES-09 | Sem editar | Baixa | Contagens | A contagem aberta não se edita (quem conta, categoria): só excluir ou cancelar | app/api/estoque/contagens/[id] | "Trocar quem conta" enquanto estiver aberta | Decisão |
| ES-10 | Redundante | Baixa | Saldos | Três caminhos para o mesmo extrato na mesma linha: a linha, o nome e o botão "Extrato" | estoque/page.tsx:124, :136, :155 | Tirar o botão "Extrato" | Decisão |
| ES-11 | Redundante | Baixa | Notas | A linha e o ícone de olho abrem a mesma visualização | components/compras/notas-lista.tsx:149, :176 | Manter um | Decisão |
| ES-12 | Redundante | Baixa | A separar / A devolver | O nº da OS e o link "Separar"/"Devolver" vão para a mesma tela | separacao/page.tsx:79/:92, devolucao/page.tsx:76/:86 | Manter um | Decisão |
| ES-13 | Redundante | Baixa | Nota lançada | O pedido de compra aparece duas vezes (cartão de contas e PedidoDaNota) | notas/[id]/page.tsx:240, 292, 313 e :90 | Tirar a linha repetida | Seguro |
| ES-14 | Texto | Média | Várias | Ajudas (i) de 53 a 94 palavras: Notas, Pedido, Nota, Pedidos, Estoque, Extrato, Novo avulso, custo médio | estoque/notas/page.tsx:19, compras/pedidos/[id]:16, notas/[id]:30, compras/pedidos:21, estoque/page.tsx:23-29, [produtoId]:25, pedidos/novo:12 | Uma ou duas frases | Seguro |
| ES-15 | Texto | Baixa | Saldos | "(ex.: Field Control)" cita o sistema anterior de um cliente | estoque/page.tsx:24, lib/cadastros/registro.ts:471 | Tirar o exemplo | Seguro |
| ES-16 | Texto | Baixa | Nota, pedido | Avisos fixos de permissão e frases explicativas fixas na tela | notas/[id]:99/:198, financeiro-nota.tsx:220, pedido-da-nota.tsx:66/:155, preco-venda.tsx:179, conciliacao-nota.tsx:216/:225, gaveta-nota.tsx:211, importar-nota.tsx:67 | Cortar | Seguro |
| ES-17 | Termos | Média | Notas | Mesma ação com 4 nomes: "Importar NF de compra", "Importar XML", "Importar XML da NF-e", "Importar XML da NF-e de compra" | estoque-barra.tsx:54, topo-lista-notas.tsx:46/:50, importar-nota.tsx:66 | "Importar NF de compra" | Seguro |
| ES-18 | Termos | Média | Separar | A tela diz "Separar", mas o extrato mostra o mesmo movimento como "Reserva", e o rodapé mistura os dois | lib/estoque/regras.ts:24, separacao-os.tsx:217 | "Separação" no extrato | Seguro |
| ES-19 | Termos | Baixa | Pedido | "Notas fiscais" no pedido, "Notas de compra" no resto; "Status" em Pedidos, "Situação" nas outras | pedido-painel.tsx:268, compras/pedidos/page.tsx:111, topo-lista-pedidos.tsx:31 | Um termo | Seguro |
| ES-20 | Sujeira | Média | API | Rotas GET que nenhuma tela chama (só testes): /api/estoque, /alertas, /conferencia, /[produtoId], /compras/notas, /notas/[id], /notas/[id]/obra, /contagens; sem nem teste: /api/estoque/separacao e /devolucao | app/api/estoque, app/api/compras | Apagar as que nem integração usa | Decisão |
| ES-21 | Sujeira | Baixa | Pedidos, Nota | Imports sem uso (`auth`, `chaveEmBlocos`) | compras/pedidos/page.tsx:3, novo:4, [id]:3, notas/[id]:17, gaveta-nota.tsx:11 | Remover | Seguro |

Conferido OK: lançar entrada/saída/ajuste, recalcular, preço de venda, importar XML (repetida dá 409 com link), descartar e restaurar nota, conciliar e lançar, vincular pedido, separar/devolver e desfazer, contagem às cegas e conferência, pedido avulso, editar, concluir, cancelar, PDF, e-mail e WhatsApp.

## Equipes

| ID | Classe | Grav. | Tela | Problema | Onde | Correção | Tipo |
|---|---|---|---|---|---|---|---|
| EQ-01 | Quebrado | Alta | Ficha do colaborador | O campo "Perfil de acesso" grava `tecnico.perfilAcessoId`, que não dá permissão nenhuma: a sessão usa o perfil do login (lib/auth.ts:56), e "Acesso ao app" cria o login sempre como Técnico. A ficha pode dizer "Supervisor" com o login "Técnico" | components/forms/colaborador-form.tsx:422, app/api/tecnicos/[id]/acesso/route.ts:144 | Fazer o campo gravar o perfil do login ligado (ou tirar) | Decisão |
| EQ-02 | Quebrado | Média | Colaboradores | A admissão digital cria o colaborador inativo; "Reativar" na lista o ativa sem passar por "Admitir", e a admissão fica aberta | lib/acoes-massa/regras.ts:264, lib/admissao/admissao-server.ts:319 | Bloquear o Reativar com admissão aberta | Seguro |
| EQ-03 | Quebrado | Média | Admissões | O ícone "Sem e-mail: confirmar na ficha" aparece na lista, mas o menu não tem "Confirmar sem e-mail"; quem só tem Admissão digital não abre a ficha e não consegue confirmar | components/admissao/acoes-admissao.tsx:306, :348-374 | Pôr o item no menu da lista | Seguro |
| EQ-04 | Quebrado | Baixa | Ficha do colaborador | A dica manda para "Equipes › App do colaborador", que não existe mais | colaboradores/[id]/editar/page.tsx:134 | Configurações › Pessoas e acesso | Seguro |
| EQ-05 | Sem ação | Baixa | Ficha do colaborador | Na aba Admissão aparecem "Cancelar / Salvar alterações", mas a aba salva sozinha; o botão só regrava as outras abas | colaborador-form.tsx:617 | Esconder o rodapé nessa aba | Seguro |
| EQ-06 | Redundante | Média | Perfis de acesso | /perfis-acesso e a gaveta de Configurações mostram o mesmo `PerfisAcessoTela` | perfis-acesso/page.tsx:25, components/config/telas/perfis.tsx:12 | Uma porta só (o menu é de outra tarefa) | Decisão |
| EQ-07 | Redundante | Média | Equipes | O montador da gaveta e a ficha /equipes/[id]/editar editam nome, cor, líder e membros; "Nova equipe" existe nos dois (EQP-01 da varredura anterior) | montador-equipes.tsx:236, equipe-form.tsx:122-216 | A ficha fica com veículos, observações e inativar | Decisão |
| EQ-08 | Redundante | Baixa | Ficha da equipe / colaborador | O select "Status: Inativa/Inativo" repete o botão Inativar do cabeçalho (no colaborador há ainda o Demitir) | equipe-form.tsx:140, colaborador-form.tsx:453 | Tirar a opção do select | Decisão |
| EQ-09 | Redundante | Baixa | Colaboradores | "Técnicos" é chip de Situação e também valor do filtro Função | colaboradores-lista-client.tsx:119, 243, 263 | Manter só em Função | Decisão |
| EQ-10 | Texto | Baixa | Desempenho, Admissões, Documentação | Parágrafos de ajuda visíveis e dicas de 3 a 4 frases; o subtítulo do Desempenho se repete em todas as abas | desempenho/configuracao-client.tsx:38-40, 352, 379, 417, 431; comum.tsx:221; admissoes/page.tsx:23, 190; documentacao-equipe/page.tsx:20; novo/page.tsx:168 | Cortar | Seguro |
| EQ-11 | Termos | Média | Desempenho | "Perfil" no Desempenho ("Novo perfil", "Excluir perfil") é outra coisa que o Perfil de acesso | desempenho/configuracao-client.tsx:83, 101, 167, 203, 249 | Outro nome (ex.: "Grupo do ranking") | Decisão |
| EQ-12 | Termos | Média | Admissões, Documentação | Matar um link tem quatro nomes: "Invalidar o link", "Revogar o link", "Desativado pela empresa", "Desligar/Trocar link" | acoes-admissao.tsx:106, acoes-envio.tsx:70, selo-link.tsx:9 | Um termo | Seguro |
| EQ-13 | Termos | Média | Equipes, Desempenho, Ficha | "Tirar" no lugar de "Remover" (docs/vocabulario.md) | montador-equipes.tsx:305, 438; configuracao-client.tsx:207; colaborador-form.tsx:495 | "Remover" | Seguro |
| EQ-14 | Termos | Baixa | Equipe | "Erro ao cadastrar o técnico." no modal "Novo colaborador" | lib/cadastros/definicoes.ts:186, 206 | "colaborador" | Seguro |
| EQ-15 | Termos | Baixa | Documentação | O módulo se chama "Documentação ao cliente" e a tela "Documentação da equipe" | lib/modulos/catalogo.ts:262 | Unificar | Decisão |
| EQ-16 | Sujeira | Baixa | Equipes | `components/equipes/equipes-view.tsx` só é importado por testes (EQP-05) | | Apagar com os testes | Seguro |
| EQ-17 | Sujeira | Baixa | API | Sem chamador: /api/tecnicos/proximos, /api/tecnicos/[id]/localizacao, /api/perfis-acesso e /[id] (shims; a tela usa /api/cadastros/perfis-acesso) | | Apagar se não houver cliente externo | Decisão |
| EQ-18 | Sujeira | Baixa | Desempenho, Admissão | Funções exportadas sem uso: `lerResposta` (components/desempenho/comum.tsx:94), `orientacoesDaEmpresa` (lib/admissao/admissao-server.ts:1092) | | Apagar | Seguro |
| EQ-19 | Sujeira | Baixa | Métricas do app | O voltar das Métricas aponta para /equipes/app-colaborador, que é só redirecionamento | components/equipes/metricas-app.tsx:40 | `hrefSecaoConfig("app-colaborador")` | Seguro |

Conferido OK: colaboradores (busca, filtros, novo rápido e completo, ficha em painel, inativar/reativar/readmitir, demitir, importar/exportar, ações em massa), documentos, assinatura, pagamento, folha, acesso ao app, montador de equipes, admissões (criar, enviar, invalidar, cancelar, admitir, baixar), documentação (envio único e em lote, zip, e-mail, revogar), desempenho (painel, revisar, premiação, fechamento, configuração, modo TV). Sem emoji; só setas "→" numa dica de Admissões.

## Início (Painel, Pendências, Atendimento, Clientes)

| ID | Classe | Grav. | Tela | Problema | Onde | Correção | Tipo |
|---|---|---|---|---|---|---|---|
| IN-01 | Quebrado | Média | Clientes › Editar no painel | O X e o Esc fecham a edição com `router.push` e perdem o que foi digitado sem perguntar; o aviso de saída só pega `<a href>` | cabecalho-cliente.tsx:91, painel-sobre-lista.tsx:81-83, proteger-saida.tsx:47 | X e Esc passam pela mesma confirmação | Seguro |
| IN-02 | Quebrado | Média | Ficha do cliente | "Exportar" chama `window.print()` e a lista por baixo do painel sai junto no papel | cabecalho-cliente.tsx:85, painel-sobre-lista.tsx:88 | `print:hidden` na lista sob o painel | Seguro |
| IN-03 | Quebrado | Média | Clientes | O nº de OS conta desde sempre, mas o link abre /ordens no período "mês"; "OS em aberto" da visualização rápida não filtra status | clientes/page.tsx:124, 184; visualizacao-rapida.tsx:97 | `&periodo=todos` e status em aberto | Seguro |
| IN-04 | Quebrado | Média | Painel | "OS abertas" conta todo status não final desde sempre; o link abre o mês com concluídas | components/dashboard/blocos.tsx:43 | Link com status abertos e `periodo=todos` | Seguro |
| IN-05 | Quebrado | Média | Pendências | "Cliente sem contato para receber relatório" leva à ficha em consulta, onde não se edita | lib/alertas/pendencias.ts:252 | `/clientes/{id}/editar?aba=comunicacao` | Seguro |
| IN-06 | Quebrado | Baixa | Ficha do cliente | Com o Financeiro desligado, "Inadimplente" e "Ver contas" ainda levam a Contas a receber | lib/clientes/cabecalho.ts:38, alerta-perdas-cliente.tsx:26 | Conferir o módulo | Seguro |
| IN-07 | Sem ação | Média | Novo cliente | A aba "Portal" aparece vazia no cliente novo | cliente-form.tsx:403, 853-871 | Esconder no novo, como Histórico e Comunicação | Seguro |
| IN-08 | Sem ação | Média | Painel | O botão "Frivo IA" aparece sempre; sem a chave, abre só para dizer "indisponível (chave da Anthropic não configurada)" | frivo-ia.tsx:106, 138 | Não mostrar sem a IA configurada | Seguro |
| IN-09 | Sem editar | Média | Contatos do cliente | Não há como trocar o contato principal; ao inativar o principal, o aviso manda "escolher outro depois" | contatos-manager.tsx:75, 84; regras-arquivar.ts:217 | "Tornar principal", como nos locais | Seguro |
| IN-10 | Sem editar | Média | Cliente | Telefone, celular e e-mail do próprio cadastro aparecem na lista (reserva) e a OS os edita, mas a ficha não mostra nem edita | lib/clientes/lista.ts:21, cliente-form.tsx:235 | Mostrar e editar em Dados | Decisão |
| IN-11 | Redundante | Baixa | Ficha do cliente | Dois "Editar" à vista para o mesmo destino (cabeçalho e bloco Dados) | cabecalho-cliente.tsx:79, dados-cliente-field.tsx:25 | Um só | Decisão |
| IN-12 | Texto | Média | Cliente › Portal | "Configurações › Conta › Módulos" não existe; Módulos fica em Empresa | cliente-form.tsx:858 | Corrigir o caminho | Seguro |
| IN-13 | Texto | Baixa | Cliente › Comunicação | "WhatsApp em breve" está desatualizado (o canal já é usado); a dica fala da aba "Dados", que na ficha se chama "Geral" | comunicacao-preferencias.tsx:163, cliente-form.tsx:839 | Corrigir | Seguro |
| IN-14 | Texto | Baixa | Pendências | A (i) explica a implementação ("Os números do sino, por área…") | pendencias/page.tsx:16 | Frase de uso | Seguro |
| IN-15 | Emoji | Baixa | Ficha do cliente | Selo de satisfação com "★" (a lista usa o ícone Star) | lib/clientes/cabecalho.ts:43 | Ícone | Seguro |
| IN-16 | Termos | Média | Cliente › Locais | Na mesma aba: "Local", "endereço" ("Novo endereço", "Inativar endereço") e "unidade" | unidades-manager.tsx:233-485, unidades-local.tsx:144 | "Local" (decidido em operacional.md §5.1) | Seguro |
| IN-17 | Termos | Baixa | Ficha do cliente | "Exportar" abre a impressão; na lista, "Exportar" baixa xlsx | cabecalho-cliente.tsx:86 | "Imprimir" | Seguro |
| IN-18 | Termos | Baixa | Atendimento | "dono"/"Sem dono" × "atendente"/"Sem atendente" nas Solicitações | atendimento-tela.tsx:187, 323, 507, 571 | "atendente" | Seguro |
| IN-19 | Termos | Baixa | Painel | Bloco "Solicitações pendentes" com descrição "Chamados do portal" | lib/dashboard/blocos.ts:40 | "Solicitações" | Seguro |
| IN-20 | Termos | Baixa | Cliente | O cliente se "Arquiva", locais e contatos se "Inativam"; a aba "Atendimento" do cliente é outra coisa que a tela Atendimento | cliente-acoes.tsx:42, cliente-form.tsx:394 | Decidir | Decisão |
| IN-21 | Sujeira | Baixa | Clientes | Sem uso: /api/clientes/[id]/interacoes (e as 50 interações carregadas na ficha), `cliente-contratos.tsx` + /api/clientes/[id]/contratos, `importar-clientes.tsx`, `PARAMS_FILTROS_CLIENTES`; comentário errado em cliente-acoes.tsx:15 | | Apagar | Seguro |

Conferido OK: links do Painel e Personalizar, destinos das Pendências, Atendimento (assumir, transferir, encerrar, anexos, modelos, painel do cliente e da OS, permissão e empresa em todas as rotas), Clientes (lista, filtros, massa, importar, exportar, mapa, novo, editar, arquivar, locais, contatos, anexos, portal).

## Comercial (Orçamentos, Contratos, Reajustes, Leads, Documentos, Licitações)

| ID | Classe | Grav. | Tela | Problema | Onde | Correção | Tipo |
|---|---|---|---|---|---|---|---|
| CO-01 | Quebrado | Média | Orçamento novo/editar | Ao salvar, `router.push` abre o painel interceptado; o X/Esc fazem `router.back()` e voltam ao formulário | orcamento-form.tsx:667, painel-orcamento.tsx:66 | `router.replace` ao salvar | Seguro (conferir no navegador) |
| CO-02 | Quebrado | Média | Leads do site | O filtro "Convertido" procura CONVERTIDA, que só a proposta antiga grava; lead que vira contrato fica "Em andamento" | leads-site/page.tsx:44, gerar-contrato/route.ts:97 | Contar contrato/OS gerados | Decisão |
| CO-03 | Quebrado | Baixa | Contrato | "Decidir em Contratos › Reajustes" aparece para quem só visualiza e leva a /sem-permissao | historico-contrato.tsx:106, contrato-visualizacao.tsx:236 | Só com editar | Seguro |
| CO-04 | Quebrado | Baixa | Licitações › Datas | A mensagem de erro da API se perde | licitacoes-tela.tsx:85-88 | Ler o JSON no erro | Seguro |
| CO-05 | Sem ação | Baixa | Licitações | Quem não edita não tem "Ver": não lê objeto, observação, portal | licitacoes-tela.tsx:241 | Abrir em leitura | Decisão |
| CO-06 | Sem editar | Baixa | Reajustes | Decisão aplicada/dispensada não se desfaz | api/contratos/[id]/reajuste/route.ts:11 | "Desfazer" | Decisão |
| CO-07 | Redundante | Média | Painel do orçamento | "Reabrir" e "Voltar para rascunho" (em Compartilhar) fazem o mesmo PUT; "Editar" aparece 3 vezes e PDF 2 | painel-orcamento.tsx:188-212, acoes-envio.tsx:169-202 | Compartilhar só compartilha | Decisão |
| CO-08 | Redundante | Baixa | Contrato | Dois "Renovar" ao mesmo tempo (cabeçalho e faixa) | contrato-visualizacao.tsx:177, 189 | Um só | Decisão |
| CO-09 | Redundante | Baixa | Licitações | "Avançar para X" e "Mover" no mesmo menu | licitacoes-tela.tsx:156 | Um só | Decisão |
| CO-10 | Texto | Média | Orçamentos | A (i) manda usar "Converter em contrato", que só existe na proposta antiga | orcamentos/page.tsx:37 | "Gerar contrato" | Seguro |
| CO-11 | Texto | Média | Orçamento vencido | "expirou e não pode mais ser editado", mas pode com Reabrir | lib/orcamentos/painel.ts:36 | Corrigir | Seguro |
| CO-12 | Texto | Média | Contratos, Orçamentos, Leads | (i) de 7 frases e confirmações longas | contratos-lista-client.tsx:65, orcamentos/page.tsx:210, leads-site/page.tsx:32, 159 | Encurtar | Seguro |
| CO-13 | Texto | Baixa | Reajustes, massa | "Vem chegando", "Quem cuida de contratos decide", "Não deu certo"; "Cancelar (inativar)" e status em MAIÚSCULAS nas ações em massa | reajustes-view.tsx:22, 70, 90, 114; lib/acoes-massa/acoes.ts:102-115 | Texto direto | Seguro |
| CO-14 | Termos | Média | Orçamento | Orçamento comum chamado de "proposta" (anexos, andamento, link, origem do contrato) | anexos-proposta.tsx:75-216, ciclo-orcamento.tsx:58, acoes-envio.tsx:221, contrato-visualizacao.tsx:209 | "orçamento" | Seguro |
| CO-15 | Termos | Média | Orçamentos, Leads | Cancelar pela linha avisa "Orçamento inativado." e "Lead inativado." | orcamentos/page.tsx:206, leads-site/page.tsx:155 | `avisoConcluido` certo | Seguro |
| CO-16 | Termos | Baixa | Orçamento | Validade/Data de expiração/expirou; Código/Identificador, Tipo/Modelo, Status/Situação entre lista e detalhe | orcamentos/[id]/page.tsx:160-164, 247 | Mesmos rótulos | Seguro |
| CO-17 | Termos | Baixa | Leads, Contratos | Filtro "Aguardando" × pílula "Rascunho"; "Próximos do término"/"Vencendo"/"Vence em breve"; "Pausar" × "Suspender"; "Excluir do contrato" que só desvincula | leads-site/page.tsx:42, contratos-lista-client.tsx:122, 314; contrato-form.tsx:1048 | Unificar | Seguro |
| CO-18 | Termos | Baixa | Relatório de contratos | "Pendentes" no resumo conta tudo que não foi concluído; a legenda conta só PENDENTE | relatorio-contratos-client.tsx:110, 133 | "Não concluídas" | Seguro |
| CO-19 | Sujeira | Baixa | Orçamentos, Contratos | Código morto: lib/orcamentos/numero-server.ts, `rotuloDesconto`, `servicosDosItens`, `compararCompetencias`, `competenciaMaisMeses`; rota lápide POST /api/contratos/[id]/gerar-os (410); GET /api/orcamentos/[id]/gerar-os sem chamador; `usaPedidoCliente` chamado duas vezes | orcamentos/page.tsx:83 | Apagar | Seguro |
| CO-20 | Sujeira | Baixa | Contratos | O filtro de frequência oferece Semanal e Quinzenal, que o formulário não aceita (CT-06) | contratos-lista-client.tsx:332 | Usar a lista do formulário | Seguro |
| CO-21 | Sujeira | Baixa | Orçamentos | "Proposta de Contrato" não se cria mais, mas o filtro e a coluna Tipo continuam | orcamentos/page.tsx:118, 174 | Esconder sem proposta | Decisão |

Conferido OK: lista e painel do orçamento (PDF, e-mail, WhatsApp, cancelar, reabrir, gerar OS, gerar contrato, anexos, marcadores), contratos (novo, editar, status, renovar, duplicar, ART, relatório), reajustes (aplicar, adiar, dispensar), leads (descartar, reabrir), documentos da empresa (CRUD e sites de emissão), licitações (CRUD, mover, datas, edital).

## Configurações

| ID | Classe | Grav. | Tela | Problema | Onde | Correção | Tipo |
|---|---|---|---|---|---|---|---|
| CF-01 | Sem ação | Alta | Preferências | 7 chaves salvam, mas nada as lê: e-mail, WhatsApp, telefone, CEP, RT e ART obrigatórios, exigir CPF/CNPJ | components/forms/configuracoes-client.tsx:381-391 | Implementar no cadastro de cliente ou tirar | Decisão |
| CF-02 | Sem ação | Média | Formulários | "Tipo de OS vinculado" não decide nada (vale o vínculo por tipo de equipamento) e a dica engana | formularios.tsx:308, lib/execucao/dados.ts:228 | Tirar o campo ou link aos vínculos | Decisão |
| CF-03 | Sem ação | Média | Modelos de e-mail | "Carregar modelos padrão" cria COBRANCA_ATRASO e CONTRATO_ASSINATURA, que nada envia | lib/email-templates.ts:65, 140 | Filtrar dos padrões | Seguro |
| CF-04 | Quebrado | Média | Integrações › Multa e juros | Antes de a leitura chegar (ou se falhar), Salvar grava 0% sem aviso | boleto-encargos-config.tsx:24-37 | Travar Salvar até carregar; recusar vazio | Seguro |
| CF-05 | Quebrado | Baixa | Busca do hub | "indicação" acha Comissões, mas a chave está em Pendências técnicas; as opções do portal (atenção, reclamação) não se acham | lib/navegacao/configuracoes.ts:151, 174 | Acertar `termos` | Seguro |
| CF-06 | Redundante | Média | E-mail × Envio do relatório | "OS concluída" e o envio automático mandam o relatório: o cliente recebe dois e-mails | lib/os/ao-concluir-server.ts:21-24 | Uma escolha só | Decisão |
| CF-07 | Redundante | Média | Preferências | ISS do orçamento e "Quando o orçamento é aprovado" fora do cartão Orçamentos | configuracoes-client.tsx:444-470 | Mover | Decisão |
| CF-08 | Redundante | Baixa | Dados da empresa × fiscais | Inscrição municipal editável nas duas telas | configuracoes-client.tsx:277, dados-fiscais-client.tsx:178 | Só em Dados fiscais | Decisão |
| CF-09 | Redundante | Baixa | Financeiro | Categorias e Centros de custo em Configurações e em Financeiro (mesma tela) | | Atalho assumido | Decisão |
| CF-10 | Redundante | Baixa | Comissões × Desempenho | Dois "dias de retorno" separados | comissoes-client.tsx:357, desempenho/configuracao-client.tsx:421 | Um valor | Decisão |
| CF-11 | Sujeira | Média | API | PUT /api/configuracoes/contratos, /veiculos, /prazos-aviso, /tipo-equipamento e /agenda sem tela | | Fazer o cartão ou registrar como só-API | Decisão |
| CF-12 | Sujeira | Baixa | Checklists de veículo | Única página de Configurações fora do hub e da busca | configuracoes/checklists-veiculo | Pôr nos `termos` | Seguro |
| CF-13 | Sujeira | Baixa | Código | Sem uso: DELETE /api/email/templates/[id], /api/termo-templates(/[id]), `secaoConfig`, props `backHref`/`voltar` para rotas antigas em 10 telas | | Apagar | Seguro |
| CF-14 | Texto | Baixa | Tela inicial, WhatsApp, Comissões, Categorias | Parágrafo que repete a (i); parágrafo solto de 156 caracteres; opção "Responsável (em breve)"; cartão e tela com descrições diferentes | tela-inicial-client.tsx:48, whatsapp-preferencias.tsx:64, comissoes-client.tsx:479, configuracoes.ts:135 | Cortar | Seguro |
| CF-15 | Termos | Baixa | Comissões, WhatsApp, Categorias, Tipos de OS | "Desativar" × "Inativar"; "Excluir categoria" que inativa; "Tipos de OS" descrito como "Tipos de serviço" | comissoes-client.tsx:276, whatsapp-modelos.tsx:88, 124; plano-categorias.tsx:110; telas/tipos-os.tsx:7 | "Inativar", rótulo pelo efeito, "Tipo de OS" | Seguro |

Conferido OK: hub e busca (todo id tem tela; as 37 rotas antigas redirecionam), cadastros padronizados (criar, editar, inativar, reativar, excluir com permissão e empresa), formulários, checklists, plano de categorias, ISS, comissões, modelos de WhatsApp, responsáveis técnicos, telas de salvar. Sem emoji. Nenhum fetch com URL ou método errado.

## Andamento (16/12)

### Corrigido, um tema por PR
| PR | Tema | IDs |
|---|---|---|
| #866 (entrou) | Links que levavam ao lugar errado ou a /sem-permissao | IN-03, IN-04, IN-05, IN-06, IN-12, ES-05, ES-06, CO-03, EQ-04, EQ-19 |
| #867 (entrou) | Código morto | IN-21, CO-19, EQ-16, EQ-18, ES-21, CF-13 (só `secaoConfig`) |
| #868 (entrou) | Cliques que perdiam o digitado ou não respondiam | IN-01, IN-02, IN-07, IN-17, ES-01, ES-04, CO-01, CO-04, EQ-05, CF-04 |
| #884 (entrou) | Textos e termos do Comercial | CO-10 a CO-18, CO-20 (CO-17 sem o "Excluir do contrato", que está no formulário do contrato) |
| #886 (entrou) | Cadastros sem editar e botões sem efeito | IN-08, IN-09, EQ-02, EQ-03, CF-03 |
| #887 (entrou) | Textos e termos do Estoque e Compras | ES-07, ES-13 a ES-19 |
| #888 (entrou) | Textos, termos e emoji de Início e Equipes | IN-13, IN-15, IN-16, IN-18 (em parte), IN-19, EQ-10, EQ-12, EQ-13, EQ-14 |
| #863 (entrou, menu) | Checklists de veículo entrou no hub de Configurações | CF-12 |
| #891 (entrou) | Configurações: busca do hub, textos e termos | CF-05, CF-14, CF-15 e a dica de notificação do Atendimento (resto do IN-18) |
| #899 (entrou) | "Ver só os próprios" nas filas A separar e A devolver, nas telas da OS e no sino | ES-02 |
| #902 (entrou) | Ficha do cliente: Tabela de preços só quando há uma vinculada | Anotação HOJE 3 |
| #903 (entrou) | Laudos saem da ficha do cliente; o aviso de laudo abre o PMOC | Anotação HOJE 4 |
| #905 (entrou) | Texto do campo CEP | Anotação C7 |
| #908 (entrou) | Locais: consulta automática do CNPJ e nome do primeiro local | Anotação C6 |
| #909 (entrou) | Tabela de preços sai do formulário do cliente (fica em Tabelas de preços) | Anotação C4 |
| #912 (entrou) | Sem correção automática de maiúsculas e minúsculas | Anotação F4 |
| #919 (entrou) | Painel sem cara de IA no botão do Frivo IA | Anotação do /dashboard |
| #925 (entrou) | Ajuda de Pendências diz como usar a tela | IN-14 |
| #930 (entrou) | Ajuda do Atendimento diz "atendente", não "dono" | IN-18 (resto) |
| #935 (entrou) | Portal do cliente: acesso pelo convite, senha provisória em "Avançado" | Anotação C8 |
| #945 (entrou) | Novo cliente e Novo orçamento: salvar abre a ficha do criado. Antes, aberto por link, pelo Painel ou por outra tela (e às vezes pela lista), o cadastro saía salvo e o formulário ficava na tela; um 2º clique duplicava | Achado na passada com dados de teste |
| #947 (entrou) | Gaveta Equipes: "1 equipe", não "1 equipes" | Achado na passada com dados de teste |
| #949 (entrou) | Orçamento: as abas trocam na tela. Pela lista, o clique na aba se perdia muitas vezes (Itens quase sempre); por link, a troca empilhava um 2º painel | Achado na passada com dados de teste |

### Junções do menu (tarefa de 16/12, 09:43)
Feitas como abas da mesma tela, sem perder nada; os links antigos continuam abrindo.

| PR | Junção |
|---|---|
| #876 (entrou) | Despesas de campo vira aba de Contas a pagar |
| #878 (entrou) | Pendências com Pendências técnicas |
| #880 (entrou) | Atendimento com Conversas (com o módulo de WhatsApp desligado, o item abre direto as Conversas) |

### Fora da varredura, achado no caminho
| PR | Tema |
|---|---|
| #920 (entrou) | NFS-e: o nº das NFs gravado na medição saía às vezes "2, 1" (a lista vinha sem ordem). Era a causa do `nfse-emissao-pg` que falhava de vez em quando no CI |

### Seguro, mas espera outro PR entrar
- **CO-17, resto:** "Excluir do contrato" que só desvincula, no formulário do contrato.

### Decisões do Edione (17/12)
O Edione aprovou os itens "Decisão" como recomendado. Um PR por grupo, saindo da master:

| PR | IDs | O que ficou |
|---|---|---|
| #985 (entrou) | ES-20 | Apagadas as rotas GET da API do Estoque sem chamador |
| #991 (entrou) | ES-08, ES-09, ES-10, ES-11, ES-12 | Motivo obrigatório ao cancelar pedido; "Trocar quem conta" com a contagem aberta; sem o botão Extrato; fica a linha clicável, sai o olho; fica o nº da OS como link |
| #998 (entrou, SQL) | ES-03 | Entrada manual com origem própria "Entrada manual", só nos lançamentos novos. SQL `2027-06-11_estoque_origem_entrada_manual.sql` |
| #995 (entrou) | EQ-01 | O perfil de acesso do colaborador vale para o login ligado, e "Acesso ao app" cria o login com o perfil escolhido. Trocar o perfil pede Configurações › Gerenciar; não dá para subir acima do próprio perfil nem trocar o próprio |
| #994 (entrou) | EQ-06, EQ-07, EQ-08, EQ-09, EQ-11, EQ-15, EQ-17 | Perfis de acesso só na gaveta de Configurações (`/perfis-acesso` redireciona); Nova equipe abre o montador; colaborador inativo sem a opção no select; só em Função; "Grupo do ranking"; "Documentação da equipe"; apagados os shims sem chamador |
| #989 (entrou) | IN-10, IN-11, IN-20 | Telefone, celular e e-mail em Dados, com edição; um Editar só, no cabeçalho; cliente "Inativa"/"Reativar"; a aba Atendimento juntou-se ao Histórico (Atividades, Ordens de serviço, Cadastro, Tudo o que aconteceu) e `?aba=atendimento` abre o Histórico |
| #1001 (entrou) | CO-07, CO-21 | Compartilhar só compartilha; um Editar (o lápis) e um PDF (Mais ações); "Baixar PDF" não muda mais a situação do pedido de compra; filtro e coluna "Tipo" só com proposta de contrato |
| #1015 (entrou, SQL) | CO-02, CO-05, CO-06, CO-08, CO-09 | Lead convertido quando gerou contrato ou OS (sem mudar o status gravado); licitação abre em leitura; "Desfazer" do último reajuste enquanto nenhuma cobrança saiu com o valor novo; um Renovar; um "Mover". SQL `2027-06-12_reajuste_desfazer.sql` |
| #1012 | CF-01 | As preferências do cadastro de cliente passam a valer no formulário, na API e na importação: E-mail, Celular (WhatsApp), Telefone e CEP |
| #1013 (entrou) | CF-02, CF-06, CF-07, CF-08, CF-10 | Formulários ligados pelos vínculos por tipo de equipamento; uma escolha só para o envio do relatório; ISS e aprovação no cartão Orçamentos; Inscrição municipal só em Dados fiscais; um valor de dias de retorno (1 a 365) para Comissões e Desempenho |
| sem PR | CF-09 | Mantido o atalho de Categorias e Centros de custo em Configurações |
| #1017 | Achado da passada | Listas com painel por cima (Orçamentos, Clientes, Equipamentos, Colaboradores): o `?aba=` do registro aberto não vira mais filtro lembrado. Opção `rota` em `useListagemUrl` |
| #1019 | Achado da passada | Novo equipamento: salvar abre a ficha do criado (ou volta para a origem do `?de=`), como o #945 |

**Sem decisão:** CF-11 (PUTs de Configurações sem tela) não estava na lista aprovada.

No PR #888, "Tirar" virou "Excluir" em Equipes e no Desempenho ("Excluir da equipe", "Excluir do ranking"), seguindo o vocabulário da casa (Pesquisar, Excluir), que o teste `padronizacao-leva4b-ui` confere. A linha 28 de `docs/vocabulario.md` ainda diz "Remover" para tirar um colaborador da equipe. Falta acertar o documento.

Dois termos entraram em `docs/vocabulario.md` pelo PR #888 marcados "Varredura 16/12", e não "Aprovado": "Atendente" e "Desativar o link". Falta o Edione confirmar.

### Passada no navegador (build de produção, 1366x768)
- **Abriram sem erro:** as 87 telas de Início, Estoque, Comercial, Equipes e Configurações. Nenhuma tela tem emoji nem passa de 1366 px de largura, e o console fica sem erro.
- **Rotas antigas de Configurações:** todas as 37 redirecionam para o cartão certo do hub (`/configuracoes?aba=...&secao=...`).
- **Leads do site, Documentos da empresa e Licitações:** levam a /sem-permissao com o módulo desligado na empresa de teste, como esperado.
- **Ficha do Desempenho de quem não participa:** a API responde 404 com "Este colaborador não participa do Desempenho.", e a tela mostra a mensagem. Só se chega lá pelo endereço, porque o painel lista só quem participa.
- **Com dados criados na hora (17/12):**
  - **Equipes (gaveta em Colaboradores):** funcionam criar e renomear equipe, arrastar para a equipe, o "+", o menu do membro (líder, mover, excluir da equipe), Descartar, Salvar composição com recarga e o link para a ficha da equipe.
  - **Orçamento:** criado pela tela (da lista, por link e pelo Painel). No painel, cliquei em cada botão: lápis, Mais ações, Compartilhar, X, as 6 abas, Marcadores, Trocar vendedor, Definir contratante, Solicitar compra de material e a ajuda. Os problemas encontrados viraram os PRs #945 e #949.
  - **Pedido de compra:** criado pela sugestão de reposição. Funcionam Baixar PDF, Editar, Concluir sem NF e Cancelar. E-mail e WhatsApp ficam desligados sem fornecedor, com o aviso.
  - **Nota de compra:** importada de um XML de teste. Funcionam vincular a produto, criar produto novo (para um item e para todos), categoria, centro de custo, ligar ao pedido, Salvar rascunho, Descartar e Gravar obra. "Confirmar e lançar" fica desligado enquanto houver item sem produto.

### Achado na passada com dados, para outra sessão ou para depois
- **Equipamentos:** criar com a mesma falha do #945. Corrigido no #1019.
- **Listas com painel por cima:** o `?aba=` do registro virava filtro lembrado da lista. Corrigido no #1017.
- **Editar um orçamento aberto por link:** ao salvar, o orçamento abre no painel, mas o formulário de edição continua visível por baixo. A navegação não se perde.
- **Voltar do navegador logo depois de criar:** volta ao formulário em branco, porque o "Sair sem salvar?" empilha uma entrada no histórico enquanto o formulário está alterado.

### O que falta
Desde 16/12 (noite), Configurações, o comportamento do menu lateral e o Painel são de outra sessão. Ficam com esta: Clientes, Colaboradores, Equipes, Estoque e Comercial.
- **Formulário do contrato** (é de outra sessão): CO-17, resto ("Excluir do contrato" que só desvincula) e "Agrupa adicionais na fatura" no contrato.
- **Decisões do Edione ainda abertas:** CF-11, os conflitos com o menu (abaixo), "Atendente" e "Desativar o link" no vocabulário e a linha 28 de `docs/vocabulario.md` ("Remover" × "Excluir"). O "Baixar PDF" do pedido de compra e o "Editar" repetido no orçamento ficaram resolvidos pelo CO-07 (#1001).
- **Depois das decisões de 17/12:**
  - **CF-01:** ficaram de fora "Exigir RT/ART" (o cliente não tem esse campo) e "Exigir CPF/CNPJ" desligado (o campo é obrigatório no banco). O cliente criado sozinho por lead do site não passa pela regra.
  - **CF-02:** o catálogo `/api/tipos-os` (`lib/cadastros/registro.ts:886`) ainda conta formulários pelo campo antigo. Nenhuma tela usa esse número.
  - **CF-06:** o modelo de e-mail "OS concluída" ficou sem uso e não foi apagado. O envio automático do relatório deixou de pedir a confirmação do cliente.
  - **IN-20:** a aba Atendimento do cliente juntou-se ao Histórico, que já existia, em vez de só trocar de nome. Falta o Edione confirmar.
  - **EQ-06:** quem tem só Equipes › Gerenciar, sem Configurações, perdeu a lista de perfis.
  - **Teste sensível à meia-noite:** `tests/unit/pronto-janeiro-2-pg.test.ts:355` ("Cheguei inicia a atividade") falha quando o CI roda perto de 00:00 de Brasília, porque a atividade fica agendada para "hoje" e o toque é de um minuto antes. Correção sugerida: `dataAgendada: new Date(tocouEm)`.
  - **Novo equipamento aberto pela lista:** a ficha carrega com `?unidadeId=` no endereço. Inofensivo.

## Anotações abertas do Edione (lista de 16/12), parte desta sessão

Conferido na master de 16/12 (depois do #891). As anotações de 07/12 a 09/12 que já estavam feitas entraram até o #770; o histórico raso desta cópia não mostra o PR exato. O código traz o comentário "anotação do Edione (07/12)" em cada uma.

### Hoje (16/12)
| Anotação | Situação |
|---|---|
| 3. /clientes/[id], "Preços do catálogo" só com tabela vinculada | PR #902 |
| 4. /clientes/[id], tirar "Laudos do ar" por enquanto | PR #903. Os laudos seguem no PMOC do local, e o aviso do sino leva ao PMOC em vigor do local |

### /dashboard
| Anotação | Situação |
|---|---|
| Tirar a cara de IA e profissionalizar | Corrigido: sem saudação nem texto, o painel abre nos indicadores; o botão "Frivo IA" só aparece com a IA configurada (#886); o ícone de brilho do botão e do cabeçalho virou ícone de conversa e a mensagem de indisponível não fala mais de chave nem de fornecedor (#919) |

### /clientes (lista)
| Anotação | Situação |
|---|---|
| Visualização rápida, com o telefone abrindo o WhatsApp | Já feito (gaveta `VisualizacaoRapidaCliente`) |
| CNPJ: clicar copia | Já feito (`CopiarDocumento`) |
| Status financeiro só como aviso de inadimplente | Já feito (`SeloInadimplente`) |
| Número de OS clicável | Já feito (abre as OS do cliente; o #866 acertou o link) |
| "Mostrar inativos" mostra só os inativos | Já feito (lib/listas/filtros.ts) |

### /clientes/[id] e editar
| Anotação | Situação |
|---|---|
| "Exige pedido do cliente" vira caixa que mostra as opções do pedido | Já feito |
| Tirar "Reembolsa as despesas de campo" e "Boleto único mensal" | Já feito (as colunas ficam no banco) |
| Tirar a seleção de tabela de preços (fica em Tabelas de preços) | Corrigido no #909 (o vínculo continua em Cadastros › Tabelas de preços › Clientes desta tabela) |
| "Agrupa adicionais na fatura" vai para o contrato | Em parte: o campo existe no contrato (schema e regra de faturamento, #774), mas a chave segue no cliente e não há campo na tela do contrato. Depende do formulário do contrato, que é de outra sessão. Levar ao Edione/coordenação |
| Locais: CNPJ com consulta, contato responsável, copiar, compartilhar e mapa | Já feito, menos a consulta automática (hoje é pelo botão "Consultar") |
| Locais: consulta automática do CNPJ e nome do primeiro local | Corrigido no #908 |
| Texto "Digite o CEP: o endereço é preenchido sozinho" | Corrigido no #905 |
| Portal: e-mail de login mais profissional, com "Enviar convite de acesso" | PR #935: "Enviar convite de acesso" libera e manda o convite (o contato cria a senha pelo link); a senha provisória só aparece se o e-mail não sai, ou em "Avançado" |
| Aba Comunicação: ir para as últimas abas; filtro de data pelas OS agendadas | Já feito |

### /colaboradores e /equipes/app-colaborador
| Anotação | Situação |
|---|---|
| Tirar o símbolo de líder | Já feito (só o texto "Líder") |
| Arrastar e soltar das equipes não interativo e cortando nomes | Feito no código (dnd-kit com mouse, toque e teclado; nomes quebram linha; "+" e menu como alternativa). Não conferido na tela nesta passada |
| Usuários do sistema não aparecem, só colaboradores | Já feito (a lista lê só colaboradores) |
| App do colaborador para Configurações | Já feito (Configurações › Pessoas e acesso; o link antigo redireciona) |

### /configuracoes
| Anotação | Situação |
|---|---|
| Organização geral e aba Conta | Já feito: a aba Conta saiu (redireciona para Empresa), "Empresas (Frivo)" é link de rodapé só para o suporte |
| Menu lateral: ícone de recolher e abrir ao passar o mouse | O abrir/fechar ao passar o mouse e fixar ao clicar já funciona. O botão de recolher (círculo de 24px na borda) segue igual |
| Usuários x colaboradores | Já separados: usuários em Configurações › Pessoas e acesso; colaboradores em Equipes |
| Empresa: vários responsáveis técnicos | Já feito (lista de responsáveis técnicos) |
| Empresa: tirar a padronização de digitação | Corrigido no #912 (a coluna fica no banco, sem SQL) |
| Termos de referência | Já saiu do menu. Segue em uso só para ler e imprimir propostas antigas que têm termo; não remover |

### Conflitos com o menu aprovado em 16/12 (vale o menu; levar ao Edione)
- **Conferir materiais:** o Edione acha que deveria ser feito dentro da OS. Pelo menu aprovado, fica em Relatórios.
- **ARTs:** o Edione acha que a ART deveria ficar no PMOC, replicada para os locais. O #849 já herda o RT e a ART do PMOC; o menu mantém ARTs em Equipamentos.
- **Conferir cadastro:** pelo menu aprovado, fica em Configurações.
