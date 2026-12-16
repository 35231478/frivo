# OS aberta: o que cada clique faz

Regra do Edione (10/12, 18:28): copiar o desenho não basta. Cada botão, aba e função do Field tem que funcionar de
verdade no Frivo. Nenhum botão fica sem ação: o que fica para depois não aparece ou aparece desabilitado, com o
motivo, e entra nas pendências (no fim deste documento). Pedido das 20:04: uma varredura de todas as telas, e não só
do que ele aponta.

**Como foi conferido.** Uma varredura automática abriu a OS de demonstração no navegador. Em cada aba, ela abriu os
blocos recolhidos e listou cada botão, link e seletor visível. Para cada um, conferiu se há ação (clique, link ou
troca de valor) ou, se está desabilitado, o motivo. Outra varredura conferiu como se entra, como se sai e como se
volta. O Field vem descrito com palavras nossas: os prints dele não entram no repositório.

**Resultado.** Nenhum botão sem ação em nenhuma das 12 abas. Os desabilitados têm motivo:
- a foto da execução, quando a atividade está concluída: "reabra a atividade para excluir";
- a linha de serviço que veio do orçamento aprovado: "edição travada";
- a paginação com uma página só;
- o Enviar, sem texto.

A varredura achou um vazio: a aba Despesas sem nenhuma despesa ficava em branco. Corrigido nesta parte (ver
Despesas).

"Ligado" quer dizer que o clique grava, busca ou leva aonde diz, conferido de ponta a ponta. Os testes estão citados
em cada bloco.

## Entrar, sair e voltar

| Ação | Field | Frivo | Ligado |
|---|---|---|---|
| Abrir a OS | Clicar na OS da lista abre a OS por cima | Igual: abre por cima da lista; o link direto `/ordens/<id>` também abre | Sim |
| Abrir numa aba | A aba escolhida fica marcada | Cada aba põe `?aba=` no endereço; o link `?aba=formularios` (ou outra) abre direto nela | Sim, nas 12 abas |
| Trocar de aba | Clicar no nome da aba | Igual; o número no selo e a aba marcada acompanham | Sim |
| Sair (X do topo) | Fecha e volta à lista | Igual: aberta por cima da lista, volta a ela; aberta por link, vai à lista | Sim |
| Voltar do navegador | Volta à tela anterior | Volta à tela anterior à OS (a lista). Trocar de aba não cria um passo a mais | Sim |
| Avançar do navegador | Abre de novo | Reabre a OS por cima da lista | Sim (conferido em 11/12) |
| Esc | — | Fecha a OS, como o X (varredura de 11/12: antes não fechava). Não fecha se há janela, gaveta, painel do lançamento ou menu por cima (fecha o de cima), nem com o foco num campo; na aba Comentários, com texto digitado, o rascunho fica e a OS não fecha | Sim (`os-painel`, conferido no navegador) |
| Fechar e abrir de novo | — | Fechar pelo X e clicar outra vez na mesma OS ou em outra abre normalmente (no servidor de desenvolvimento leva de 1,5 a 3 s) | Sim |
| Editar atividade (entrar) | O lápis do cartão troca a Geral por "‹ Geral › Editar atividade" | Igual | Sim |
| Editar atividade (voltar) | "‹ Geral" ou Cancelar | Igual; o Voltar do navegador também fecha a edição e fica na OS | Sim |
| Janelas (Compartilhar, Arquivar atividades, Editar a OS) | X ou fora da janela | Igual; Esc também fecha | Sim |
| Menu Mais opções | Clicar fora fecha | Igual. O Esc também fecha, com o foco em qualquer lugar, e só o menu: a OS fica aberta (parte 13) | Sim |

## Lista de OS

Varredura de 11/12 em `/ordens` (empresa de demonstração, 1366): 183 controles visíveis, nenhum sem ação. O único
desabilitado sem motivo era "Limpar filtros" sem filtro: agora diz "Nenhum filtro aplicado".

Parte 11 (12/12): comparada com os prints fl-01 a fl-04 do Field. Prints do Frivo: `prints/parte11-lista-1366.png`,
`parte11-filtros-1366.png`, `parte11-colunas-1366.png`, `parte11-lista-390.png` e `parte11-filtros-390.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Alto da lista | Colunas, Filtrar, Atualizar, Exportar (ícone) e Nova OS | Igual, na mesma ordem. No celular, Colunas sai (lá a lista é de cartões) e Atualizar fica só o ícone | Sim (`lista-os-field-ui`) |
| Colunas | Pesquisar, "Todas as colunas", marcar cada uma, arrastar para mudar a ordem, Restaurar padrão | Igual: "Pesquisar coluna…", "Todas as colunas" (as obrigatórias ficam), arrastar ou setas ↑ ↓, Restaurar padrão (no padrão, apagado com o motivo). Guardado por pessoa. Vale para todas as tabelas do Frivo | Sim |
| Filtrar | Gaveta "Filtros" à direita: aba Todos, aviso, "Buscar filtros…", um cartão por filtro com estrela e seta | Igual: aba Todos e, com estrela, Favoritos; o aviso diz o que a lista mostra; "Pesquisar filtros…"; cada cartão com a estrela (guardada para a pessoa, no navegador e no servidor), a seta que recolhe e, ligado, o X que tira só ele. No rodapé, "Limpar filtros" e "Ver a lista". O número no botão diz quantos estão ligados | Sim (`lista-os-field-ui`, `preferencias-api-pg`) |
| Filtros do Field | Por identificador, descrição, tipo de OS, campo customizado, etiqueta, data de criação, data de abertura, estado, cliente, etiqueta do cliente, localização, CEP | Número da OS, Descrição, Tipo de OS, Marcador (as etiquetas da OS), Data de abertura (de/até), Estado (só os estados onde há local), Cliente, Localização e CEP, nessa ordem. Depois os do Frivo: Status, Prioridade, Prazo de execução, Prazo de atendimento, Técnico responsável, Atribuição, Origem, Contrato e Obra. **Sem par no Frivo:** campo customizado e etiqueta do cliente (o Frivo não tem esses cadastros); data de criação e de abertura são a mesma data no Frivo | Sim |
| Atualizar | Carrega a lista de novo | Igual, girando enquanto carrega | Sim |
| Exportar | Baixa a planilha | Baixa a planilha da lista com os filtros (`/api/ordens/export`) | Sim |
| Nova OS | Abre a OS nova | Abre `/ordens/nova` no lugar (página fixa, sem painel) | Sim |
| Colunas da tabela | Identificador, Tipo, Cliente, Localização, Endereço, Territórios, Subterritórios, Descrição… e Editar | Número, Cliente, **Localização** (a unidade), Status, Tipo de OS, Responsável, Abertura, Prevista, Prioridade, Equipe e Editar; **Endereço**, **Descrição**, **Marcadores**, Vendedor e Prazo ligam em Colunas. Territórios não existem no Frivo | Sim |
| Editar (lápis na linha) | Abre a OS por cima da lista | Igual; ao lado, só no Frivo, Cancelar a OS | Sim |
| Abrir a OS e o X | Abre por cima; o X volta à lista no mesmo lugar | Igual (ver "Entrar, sair e voltar") | Sim |
| Itens por página e paginação | "Itens por página", "Exibindo 1-25 de 560", primeira, anterior, próxima e última | "Mostrando 1–25 de 47", itens por página (25, 50, 100, lembrado) e os números das páginas no lugar de primeira e última; anterior e próxima desabilitadas nas pontas | Sim |
| Período, Pesquisar e filtros rápidos (Frivo) | — | Ficam na faixa logo abaixo do título: o período, a busca pelo número, cliente e descrição, e os filtros rápidos (Sem agendamento, A faturar…). "Limpar filtros" ali tira também os da gaveta | Sim |
| Ajuda (ícone ao lado do título e do período) | — | Abre a dica | Sim |
| Ordenar (Número, Cliente, Status, Abertura, Prevista, Prioridade) | Ordena pela coluna | Igual; outro clique inverte | Sim |
| Selecionar (todos da página e cada linha) | Marca | Marca para as ações em lote | Sim |
| Cancelar OS (na linha, Frivo) | — | Pergunta "Cancelar a OS-n?" com o impacto e cancela (nada é apagado; "Reabrir" desfaz). Só com `ordens.excluir` | Sim |

## Cabeçalho

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Lápis no círculo | Edita a OS | Abre "Editar a OS": responsável, dia e hora, prazo, Tipo de OS, observações, prioridade e descrição | Sim (PUT da OS, com histórico) |
| Compartilhar | Janela "Compartilhar OS" | Igual: Link da OS e Link de assinatura, cada um com E-mail, WhatsApp e Copiar | Sim (os-compartilhar-relatorio-field) |
| Exportar em PDF | Baixa o relatório | Abre o relatório do cliente para salvar em PDF | Sim |
| Mais opções › Imprimir | Imprime | Abre o relatório e chama a impressão | Sim |
| Mais opções › Exportar para o financeiro | Manda ao sistema financeiro | **Faturar**: leva à aba Cobrança, já no faturamento (o financeiro é o próprio Frivo) | Sim |
| Mais opções › Arquivar atividades | Escolher quais saem da lista | Igual; ficam no filtro "Arquivadas" | Sim |
| Mais opções › Abrir relatório | Abre o relatório | Igual, a versão do cliente | Sim |
| Mais opções (Frivo) | — | Gerar medição, Emitir NFS-e, Ajustar a situação à mão, Cancelar a OS (cada um com a permissão dele) | Sim |
| Acompanhar (Frivo, faixa da situação) | — | A próxima ação da OS (agendar, conferir, faturar…) | Sim |

## Geral

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Resumo da OS › Refazer | A IA refaz o resumo | Igual. Se foi escrito à mão, pergunta antes | Sim (parte 7) |
| Resumo da OS › Lápis | Edita o resumo | Igual; o escrito à mão não é trocado sozinho | Sim (parte 7) |
| Resumo da OS › Mostrar mais | Abre o texto inteiro | Igual | Sim |
| Cliente › Copiar | Copia nome e endereço | Igual | Sim |
| Cliente › Lápis | Edita o cadastro | Igual (janela do cadastro, sem sair da OS) | Sim |
| Ver mais detalhes | Telefone, e-mail, endereço | Igual, e o link para o cadastro | Sim |
| Localização › Copiar e Lápis | Copia e edita o local | Igual | Sim |
| Endereço da OS › Mapa | Abre o mapa | Igual | Sim |
| Marcadores › + Adicionar | Marca etiquetas na OS | Abre a lista da empresa com Pesquisar; marca, desmarca e cria um marcador novo (nome e cor). Renomear, inativar e excluir ficam em Configurações › Marcadores (parte 12) | Sim (parte 7) |
| Marcadores › X | Tira a etiqueta | Igual ("Remover": só desmarca da OS) | Sim (parte 7) |
| Descrição › Reescrever texto | A IA reescreve | Igual; mostra a sugestão para "Usar este texto" ou "Descartar" | Sim (parte 7) |
| Mais informações e Valores (Frivo) | — | Abrem e fecham os blocos recolhidos; dentro, cada link leva ao lugar | Sim |
| Atividades › + Nova atividade | Cria atividade | Igual; já vem com o Tipo de OS da OS | Sim |
| Filtrar por | Filtra por situação | Igual, mais "Arquivadas" | Sim |
| Cartão › Compartilhar | Manda a atividade ao cliente | Abre os relatórios da atividade (link e envio) | Sim |
| Cartão › Editar | Abre Editar atividade | Igual | Sim |
| Cartão › Arquivar | Arquiva a atividade | Igual | Sim |
| Planejar visitas, Linha do tempo, Ver relatório, Executar (Frivo) | — | Cada um abre o que diz | Sim |

## Editar atividade

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Situação | Troca a situação | Igual (concluir confere as travas) | Sim |
| Classificação | Escolhe da lista da empresa | Igual; "+ Nova classificação" cria sem sair. Renomear, inativar e excluir ficam em Configurações › Classificações da atividade (parte 12) | Sim (parte 7) |
| Datas e horas, observação, conclusão | Edita | Igual, com os contadores | Sim |
| Atribuição de equipe | Responsável e outros colaboradores | Igual, com equipe e veículo | Sim |
| Visualizado em | Mostra quando o colaborador abriu | Igual: o app grava a 1ª abertura do técnico da atividade, mesmo sem sinal (parte 14) | Sim |
| Salvar e continuar | Grava | Igual; o histórico guarda o antes e o depois | Sim |

## Formulários

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Tipo de formulário, Pesquisar, Atualizar | Filtra e recarrega | Igual | Sim |
| Cartão do formulário | Abre as respostas à direita | Igual | Sim |
| Visibilidade (Público/Privado) | Esconde do cliente | Igual; o privado não sai em nenhum relatório do cliente | Sim |
| Arquivar, Salvar, Inserir imagem | Grava | Igual | Sim |
| Paginação | Troca de página | Igual (desabilitada com uma página só) | Sim |

## Vínculos, Produtos, Serviços, Orçamentos, Movimentações e Cobrança

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Vínculos › Filtrar e Adicionar vínculo | Liga outra OS | Igual; junta contrato, PMOC, obra e orçamentos | Sim |
| Produtos/Serviços › Adicionar | "Adicionar serviço" e, em Produtos, "Registrar uso do produto"; vazio, o botão fica no centro, sem o cabeçalho | Igual (nomes e vazio acertados em 11/12) | Sim (`os-vinculos-servicos-ui`) |
| Produtos/Serviços › Editar e Excluir | Muda a linha | Igual; a linha do orçamento aprovado fica travada, com o motivo | Sim |
| Marcar executado (Frivo) | — | Marca o previsto como feito | Sim |
| Orçamentos › Lista | "Orçamentos (n)" e "Adicionar orçamento" no alto | Igual; cada linha com o código, a situação, o nome, as datas e o valor, e leva ao orçamento | Sim |
| Orçamentos › Vazio | O 0, a frase e "Adicionar orçamento" | Igual (com "Vincular existente", do Frivo, ao lado) | Sim (`os-orcamento-inline-ui`) |
| Orçamentos › Adicionar orçamento | Cria orçamento da OS | Abre o construtor do comercial numa gaveta, sem sair da OS; o orçamento já nasce ligado | Sim |
| Orçamentos › Vincular existente (Frivo) | — | Liga um orçamento do mesmo cliente, em rascunho ou enviado | Sim |
| Orçamentos › Remover da OS (Frivo) | — | Só desfaz a ligação: pergunta antes e diz que o orçamento não é apagado | Sim |
| Movimentações | Filtro, busca e lista | Ver a seção Movimentações, abaixo | Sim |
| Cobrança (Frivo) › Abrir | — | Abre ali mesmo o painel comum "Detalhe do lançamento" (o mesmo da lista de Contas a receber, #731), com `?conta=` no endereço. Ctrl/⌘ + clique abre a lista numa aba nova | Sim (conferido no navegador em 11/12) |
| Cobrança › fechar o painel | — | Voltar (rodapé), X, Esc e o voltar do navegador fecham e deixam na aba Cobrança; depois de fechado, o voltar do navegador sai da OS (não reabre o painel) | Sim (conferido no navegador) |
| Cobrança › links do título do painel | — | Orçamento, contrato e outras OS levam a elas. O link da **própria OS** fecha o painel (a pessoa já está nela; antes não fazia nada) | Sim (`detalhe-lancamento-ui`) |

## Movimentações

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Filtrar por | Depósito ou Inventário | Igual, com quantas há em cada um. **Depósito** = o estoque da empresa para esta OS (separado, usado em campo, devolvido e os estornos, do razão do estoque). **Inventário** = o que foi carregado no veículo para esta OS ("O que levar"). Abre no Depósito; se só o veículo tem algo, abre no Inventário | Sim (`os-movimentacoes-ui`) |
| Busca | Acha a movimentação | Igual: produto, código, o que aconteceu, local e quem, sem diferença de acento | Sim |
| Lista | Uma linha por movimentação | Produto (com o código), o que aconteceu, de onde, quem, a quantidade com o sinal (− sai, + volta) e quando | Sim (GET `/api/ordens/[id]/movimentacoes`) |
| Vazio | O 0 e o texto | Igual, com o texto do filtro escolhido (e outro quando a busca não acha) | Sim |
| Erro ao carregar | — | Diz que não carregou e oferece "Tentar de novo" (não finge que está vazio) | Sim |
| Conferir materiais (Frivo) | — | Abre, logo abaixo, "Materiais da OS" (a conferência com o Aprovar, a separação e o material lançado em campo) e rola até ele. Só para quem tem "Conferir materiais do campo" | Sim |
| Solicitar compra (Frivo) | — | Abre, logo abaixo, "Compras" já com o pedido novo aberto e rola até ele. Mesma permissão do pedido de compra da OS | Sim |
| Links antigos `?aba=materiais` e `?aba=compras` | — | Abrem Movimentações com o bloco certo já aberto | Sim |

Separar, usar e devolver material (nos blocos de baixo) recarrega a lista de cima.

## Despesas

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Lista | As despesas da OS | Igual, com a situação (a aprovar, aprovada, recusada) e o custo aprovado | Sim |
| Vazio | O 0, "Nenhuma despesa adicionada." e o botão | Igual (corrigido nesta parte: antes a aba ficava em branco) | Sim |
| Adicionar despesa | Janela com Atividade, Tipo, Colaborador, Valor, Observação e Comprovante | Igual, mais o Dia e Quem pagou (é isso que diz o que ela vira no financeiro). Com uma atividade só, ela e o responsável já vêm escolhidos; trocar a atividade traz o colaborador dela. O botão Adicionar diz o que falta. O comprovante segue a política da empresa (o padrão exige a foto do cupom). A despesa entra "A aprovar", a lista e o número da aba se atualizam. Desabilitado, com o motivo, sem a permissão de editar OS, com a OS cancelada ou sem atividade | Sim (`os-despesa-escritorio-ui`, `os-despesa-escritorio-pg`, conferido no navegador em 11/12) |
| Despesa lançada pelo escritório, no app | — | O colaborador vê, marcada "Lançada pelo escritório", mas não corrige, não exclui nem reenvia (quem corrige é o escritório) | Sim (`os-despesa-escritorio-pg`) |
| Linha da despesa (Frivo) | — | Diz o que ela virou no financeiro: "Reembolso na conta a pagar n · a pagar/paga", "Paga pela empresa: entra no custo da OS", ou o que acontece ao aprovar | Sim |
| Abrir no financeiro | — | Leva a Financeiro › Despesas de campo já filtrado por esta OS (aprovar, recusar, ver o reembolso) | Sim |

**Ligação com o financeiro (nativo), conferida no banco real** (`app-campo-leva2-despesas-pg`): a despesa do bolso do
colaborador, ao ser aprovada, vira sozinha **uma** conta a pagar de reembolso (dois cliques não geram duas), no dia da
regra da empresa; a paga pela empresa (cartão ou dinheiro) só entra no custo da OS, sem conta a pagar, porque o
dinheiro já saiu. Quem aprova é o escritório, em Despesas de campo. A despesa lançada pelo escritório na OS segue
exatamente esse caminho (entra "a aprovar"; nada vai ao financeiro no lançamento): o comportamento da paga pela
empresa não mudou e continua à espera da resposta do Edione.

## Anexos

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Adicionar anexo | Foto ou documento | Igual (foto do serviço ou documento) | Sim |
| Cartão › Ampliar, Legenda | Abre e edita | Igual | Sim |
| Cartão › Excluir | Apaga | Igual; a foto da execução com a atividade concluída fica desabilitada, com o motivo | Sim |
| No relatório (Frivo) | — | Liga e desliga a foto no relatório do cliente | Sim |

## Comentários e Histórico

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Comunicação interna / externa | Troca a conversa | Igual; "Entre as equipes" (Frivo) é o terceiro botão | Sim |
| Comentar para, Adicionar anexo, Responder | Manda ao cliente (portal e e-mail) | Igual (10 anexos de 2 MB) | Sim |
| Resposta do cliente (parte 16, pendência 6 feita) | O cliente responde pelo portal | Igual: no chamado do portal, a seção Comentários fica sempre (menos na OS cancelada) com "Responder", "Adicionar anexo" (10 de 2 MB) e "Enviar resposta" (diz o que falta enquanto não dá). A resposta entra na comunicação externa marcada "Cliente, pelo portal", vai ao Histórico ("Resposta do cliente (portal)") e avisa o escritório (push do chamado do portal). Não manda e-mail. No portal, as do próprio contato saem como "Você". Prints `prints/parte16-*.png` | Sim (`portal-responder-chamado-pg`) |
| Histórico › Ordem de serviço n | Filtra a OS ou uma atividade | Igual | Sim |
| Por dia / Resumo | — | "Por dia" é o do Field; "Resumo" (Frivo) agrupa | Sim |

## Relatório do cliente (link público)

Parte 15 (11/12). Prints: `prints/parte15-antes-relatorio-*.png` e `parte15-depois-*.png`.

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| PT, EN, ES no alto | Troca os títulos e os rótulos | Igual. Cada sigla é um link para o mesmo relatório (`?idioma=en`); a escolhida fica marcada. Traduz os títulos, os rótulos, a situação, a linha do Resumo, o "Emitido em" e os botões do alto; o texto da equipe (descrição, conclusão, respostas, nomes) sai como foi escrito. Não sai na impressão | Sim (`relatorio-idioma-totais`) |
| Imprimir / PDF | Baixa o PDF | Abre a impressão **no idioma escolhido** | Sim |
| Enviar por E-mail e WhatsApp | — | O link enviado leva o idioma escolhido | Sim |
| Formulários › Ver mais | Abre o resto do formulário | Cada equipamento mostra o cabeçalho e os 3 primeiros itens; "Ver mais" abre o resto (itens, observação do técnico e fotos) e vira "Ver menos". No PDF e na impressão sai tudo aberto. Formulário curto não ganha o botão | Sim |
| Linha de totais | Serviços + produtos = total, depois dos formulários | Igual: a soma das abas Serviços e Produtos da OS. Sem nenhuma linha de valor, não aparece. Configurações › Impressão da OS ganhou a seção "Valores", ligada e visível ao cliente por padrão (a empresa desliga) | Sim |

Ainda em português nos outros idiomas: o texto do aceite ("Confirmado por … no local") e o bloco "Executado por"
(componentes comuns a outros documentos).

## Pendências (entram no plano, nada fica sem ação na tela)

1. ~~**Lançar despesa pelo escritório.**~~ Feito em 11/12 (parte 10): "Adicionar despesa" na aba Despesas, com a
   aprovação e o custo da OS do mesmo jeito que a despesa do app, sem lançamento no financeiro antes da aprovação.
2. ~~**Esc no menu Mais opções.**~~ Feito em 11/12 (parte 13), no componente comum (`components/ui/menu-acoes`), e
   vale para todo menu de ações do sistema: o Esc fecha o menu com o foco em qualquer lugar, fecha só o menu (a OS,
   a gaveta ou a janela de trás ficam) e devolve o foco ao botão.
3. ~~**"Visualizado em" gravado pelo app.**~~ Feito em 11/12 (parte 14). A 1ª abertura da atividade no app vai na
   fila do aparelho, com ou sem sinal, como a operação `visualizada`, e o servidor grava a hora do toque. Só a 1ª vale
   e só a do técnico da atividade: o gestor que abre pelo app não conta. Não muda o status, não inicia a atividade e,
   se for recusada, não trava a fila.
4. ~~**Cadastro de Marcadores e Classificações.**~~ Feito em 11/12 (parte 12): Configurações › Operação › Ordens de
   serviço › **Marcadores** e **Classificações da atividade**, na gaveta lateral dos cadastros. Dá para criar, editar
   (nome e, no marcador, a cor), inativar e reativar. A lixeira exclui só o que não está em uso; em uso, avisa quantas OS
   ou atividades usam e manda inativar. Nome repetido é recusado, e um nome igual a um inativo reativa o inativo.
5. ~~**Relatório do cliente:** idioma, "Ver mais" e totais.~~ Feito em 11/12 (parte 15). Ver "Relatório do cliente",
   abaixo.
6. **Responder pelo portal.** O cliente lê os comentários externos no portal; responder por lá vem depois.
