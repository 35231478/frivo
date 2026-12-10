# OS aberta: diagnóstico

Fase 1, só documento. A tela da OS aberta do Frivo (o detalhe, `/ordens/[id]`), seção por seção e ação por
ação, contra o que o Field Control faz na mesma tela. Regra desta fase (Edione, 10/12): seguir o Field de perto
(mesma ordem, mesmos blocos, mesmo caminho), com componentes, cores e identidade do Frivo. As melhorias próprias
ficam para depois. A coluna "Falta" diz o que o Frivo precisa para ficar igual. O como está em `proposta.md`.

Prints com a empresa de demonstração (dados fictícios), banco local, master `497dfa0e`: a OS-1220 (concluída,
falta conferir) e a OS-1229 (agendada). Nenhum print do Field entra aqui. O que o Field faz está descrito com
palavras próprias, sem nomes de clientes, sem números de OS e sem valores.

Legenda da última coluna:
- **Tela**: só tela.
- **Banco**: precisa de coluna ou tabela nova, sempre aditiva.
- **Já tem**: o Frivo já resolve.
- **Fora**: não entra, com o motivo ao lado.
- **Pergunta**: dependia de uma resposta do Edione (`perguntas.md`). Ele respondeu em 10/12: "Quero igual ao
  Field e depois iremos melhorar". A coluna "Falta" já está com a resposta.

## 0. Por que a tela de hoje está confusa

Medido nos prints de hoje (`prints/antes-*`), não é opinião:

1. **O atendimento ocupa quase tudo.** Na OS-1220 (1 visita, 3 equipamentos), a tela inteira tem 1.915 px de
   altura a 1366 e 3.142 px a 390. Com a visita aberta, o atendimento leva uns 1.350 px desses 1.915. Itens,
   materiais, cobrança, relatório e prazos ficam embaixo, em cinco seções fechadas que só se acham rolando.
2. **O mesmo assunto em três lugares.** O prazo aparece na ficha ao lado ("Prazo 04/12/2026 Encerrada"), na seção
   "Prazos e etapas" e no "Também falta". As fotos aparecem dentro de cada equipamento do atendimento e de novo
   em "Relatório, fotos e anexos". Os valores aparecem no card Valores ao lado e de novo em "Itens e valores"
   (Previsto × executado).
3. **Ações espalhadas por quatro portas.** Há ações no botão principal (Conferir e faturar), no menu Mais, no
   rodapé de cada visita (status, lápis, lixeira, Executar, Revisar e enviar, Corrigir, Escrever) e dentro das
   seções fechadas (Faturar, Vincular orçamento, Adicionar foto). Quem procura "mandar o relatório" ou "editar a
   data" precisa saber em qual porta está.
4. **Conversa e histórico numa gaveta.** Fica atrás de um botão e cobre a tela. O histórico não mostra o que
   mudou: grava "OS editada", mas não o valor de antes e o de depois. As edições da OS (descrição,
   prioridade, observações, responsável, prazo) nem são gravadas.
5. **A visita aberta mistura campo e escritório.** No mesmo bloco estão o checklist e as fotos do técnico, o
   adicional para decidir, o envio ao cliente, "Quem estava", o resumo do formulário, o recado para a próxima
   equipe e o status. No Field, o card da atividade é curto e o detalhe fica em abas próprias (Formulários,
   Anexos).

O Field resolve isso com **abas no topo e uma aba Geral de duas colunas**: os dados da OS à esquerda e as
atividades em cards curtos à direita. Cada outro assunto tem uma aba, e o número entre parênteses no nome da aba
diz se há algo lá.

| 1366 hoje, OS concluída | 390 hoje |
|---|---|
| ![OS concluída inteira](prints/antes-concluida-inteira-1366.png) | <img width="240" src="prints/antes-concluida-inteira-390.png"> |

| 1366 hoje, OS agendada | 390 hoje |
|---|---|
| ![OS agendada inteira](prints/antes-agendada-inteira-1366.png) | <img width="240" src="prints/antes-agendada-inteira-390.png"> |

## 1. Como a tela abre

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Abre a OS num painel grande por cima da lista, com um X para fechar e voltar à lista | Página própria, com a seta de voltar e a trilha "Ordens de serviço › OS-1220" | Abrir como painel por cima da lista, com o X; o endereço da OS continua abrindo (resposta 1) | Tela |
| O endereço não muda por aba | `?aba=` grava a seção aberta, e os links antigos (`?aba=financeiro`, `?aba=historico`…) abrem o lugar certo | Os links antigos têm de abrir a aba nova certa (proposta, parte 1) | Tela |

## 2. O topo

| 1366 | 390 |
|---|---|
| ![Topo da OS concluída](prints/antes-concluida-topo-1366.png) | <img width="240" src="prints/antes-concluida-topo-390.png"> |

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Número da OS em destaque e, embaixo, "Atualizado em" com data e hora | Número, prioridade, cliente · local. Sem "Atualizado em" (o dado existe: `atualizado_em`) | "Atualizado em" embaixo do número | Tela |
| Botão **Compartilhar** (seção 15) | Não há um botão. O envio fica no rodapé de cada visita ("Revisar e enviar") e o aceite no Mais | Botão Compartilhar no topo | Tela |
| Botão **Exportar em PDF** | Não há no topo. O PDF existe por atividade, na página pública do relatório (Baixar PDF), e a impressão interna em `/ordens/[id]/relatorio` | Botão Exportar em PDF, que gera o relatório da OS | Tela |
| Menu **Mais opções** (seção 16) | Menu "Mais" | Reordenar como no Field | Tela |
| Não mostra situação por extenso, trilha de etapas nem "próxima ação" no topo | Frase da situação ("Concluída em sex, 04/12 · falta conferir"), trilha de 6 etapas e o botão da próxima ação (Conferir e faturar) | Nada: é do Frivo e fica, mais compacto, até o Edione confirmar (lista em `perguntas.md`, item 1) | Pergunta |
| Não tem botão de conversa no topo: os comentários são uma aba | Botão "Conversa e histórico" com contador de não lidas, que abre a gaveta | Vira as abas Comentários e Histórico (seções 13 e 14) | Tela |

## 3. As abas

O Field tem 11 abas fixas, nesta ordem, com o número de itens entre parênteses quando há: **Geral, Formulários (n),
Vínculos (n), Produtos, Serviços, Despesas (n), Movimentações, Anexos (n), Orçamentos (n), Comentários,
Histórico**.

O Frivo teve abas até a parte 3 da direção A (Resumo, Comercial, Materiais & Compras, Financeiro,
Relatórios & Anexos). Elas saíram para dar lugar ao atendimento na frente e às seções fechadas. A volta às abas
agora é diferente: são as do Field, uma por assunto, e não uma por departamento.

| Aba do Field | O que tem no Frivo hoje | Onde está hoje | |
|---|---|---|---|
| Geral | Ficha, descrição, valores e o atendimento | A tela principal | Tela |
| Formulários (n) | Checklist e respostas por equipamento, resumo do formulário | Dentro de cada visita aberta | Tela |
| Vínculos (n) | Contrato, PMOC, obra, pedido do cliente, conversa do WhatsApp, pedidos de compra, retorno combinado, OS de origem | Espalhados: Contrato e Obra na ficha, pedidos de compra em Materiais, os demais só no histórico ou em outras telas | Tela |
| Produtos | Itens de produto do catálogo, materiais previstos e de campo | Itens e valores + Materiais e compras | Tela |
| Serviços | Itens de serviço do catálogo, linhas livres e adicionais | Itens e valores + o bloco de adicionais da visita | Tela |
| Despesas (n) | Despesas de campo (`despesas_campo.ordem_servico_id`) | Dentro de Cobrança | Tela |
| Movimentações | Separação, consumo, devolução e compras (movimentos de estoque com origem OS) | Materiais e compras | Tela |
| Anexos (n) | Fotos do atendimento, anexos da OS, assinatura do aceite | Relatório, fotos e anexos (as fotos também na visita) | Tela |
| Orçamentos (n) | Orçamentos vinculados, criar e vincular, orçamento a fazer | Itens e valores | Tela |
| Comentários | Conversa com o técnico e entre as equipes | Gaveta | Tela |
| Histórico | Resumo e registro completo, com filtros | Gaveta | Tela + Banco (antes e depois) |
| (não tem) | Cobrança: medições, faturas, NFS-e, contas a receber | Seção Cobrança | Fica até o Edione confirmar (lista, item 2) |
| (não tem) | Prazos e etapas | Seção Prazos e etapas | Vai para Dados da OS (seção 4.4) |
| (não tem) | Relatório: versão interna, versão do cliente, conteúdo editável | Relatório, fotos e anexos | Vai para Editar atividade e Compartilhar (seções 5 e 15) |

## 4. Geral, coluna da esquerda

O Field empilha quatro cards: Resumo da OS, Dados do cliente, Localização e Dados da OS. O Frivo tem a ficha
(cliente, local, contrato, obra, responsável, datas), a descrição e os valores, na coluna da direita.

### 4.1 Resumo da OS

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Um texto corrido no topo da Geral, que diz o que foi pedido, o que foi feito e como terminou. Gerado por IA, com botão de refazer, de editar e "Mostrar mais" | Não há. O mais perto é a frase da situação no topo e o "Resumo do formulário" dentro da visita. O Frivo já usa IA em dois lugares: o assistente Frivo IA (`lib/ia/`) e a descrição do orçamento (`/api/orcamentos/descricao-ia`) | Card Resumo da OS | Tela + Banco (pergunta 4) |

### 4.2 Dados do cliente

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Um seletor com o nome do cliente, com botões de copiar e de editar | "Cliente" na ficha, com lápis | Botão de copiar | Tela |
| Um quadro embaixo com o documento (CPF/CNPJ) e "Ver mais detalhes" | Não mostra o documento; o nome não leva ao cadastro | Documento e o link para o cadastro do cliente | Tela |

### 4.3 Localização

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Um seletor com a localização do cliente | "Local" na ficha, com lápis | Nada | Já tem |
| "Endereço da OS" embaixo, com o endereço por extenso e um botão de mapa | Mostra só o nome do Local ("Matriz — Goiânia/GO") | Endereço por extenso e o botão Abrir no mapa | Tela |

### 4.4 Dados da OS

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| **Etiquetas**: marcadores coloridos livres na OS | Não há. E no Frivo "Etiqueta" já quer dizer o adesivo com QR do equipamento (`docs/vocabulario.md`) | Entra (resposta 5). Nome na tela: "Marcadores" até o Edione decidir (lista, item 11) | Banco |
| **Identificador**: um código livre da OS, além do número | "Nº do chamado" (`chamado_numero`): quando existe, toma o lugar do número da OS no topo, e o número some da tela | Número da OS no topo e o Nº do chamado em Dados da OS, como "Identificador" | Tela |
| **Prazo** | Prazo na ficha, com o selo, e de novo em Prazos e etapas | Um lugar só: aqui | Tela |
| **Tipo de OS**, com a duração prevista ao lado | O tipo é da atividade (cada visita tem o seu), não da OS. A duração prevista existe por atividade (`duracao_min`) | Tipo de OS na OS, como no Field; a atividade nova vem com ele | Banco |
| **Descrição**, com contador de caracteres e um botão de reescrever com IA | Card Descrição, com as observações. Sem contador. O orçamento já tem "descrição com IA" | Mover a descrição para cá, com o contador e o mesmo botão de IA do orçamento | Tela (pergunta 4) |
| **Acordo de atendimento**: o prazo de comparecer e de resolver | Existe (`atendimento_comparecer_ate`, `atendimento_resolver_ate`) e aparece em Prazos e etapas | Mostrar aqui | Já tem (muda de lugar) |
| (não tem) | Prioridade, Contrato, PMOC, Obra, Responsável, Origem, Aberta, Data prevista, Início, Conclusão | Ficam em Dados da OS. Contrato, PMOC e Obra também aparecem em Vínculos | Fica |
| (não tem) | Card Valores (orçado, executado, faturado, pagamento), só para quem tem `financeiro.visualizar` | Fica embaixo de Dados da OS, com a mesma permissão | Fica |

## 5. Geral, coluna da direita: as atividades

| 1366, visita aberta | 390 |
|---|---|
| ![Atendimento](prints/antes-concluida-topo-1366.png) | <img width="240" src="prints/antes-concluida-topo-390.png"> |

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Título "Atividades (n/20)": quantas há e o limite | "Atendimento · 1 de 1 concluída". O limite de 20 existe (`ATIVIDADES_MAX`), mas não aparece: o botão some ao chegar a 20 | Mostrar "Atividades (1/20)" | Tela |
| Botão **Nova atividade** | "Nova atividade" | Nada | Já tem |
| Filtro por situação acima dos cards | Não há | Filtro por situação | Tela |
| Um **card curto** por atividade: situação, responsável, duração estimada e real, agendamento, observação | Um bloco que abre e fecha. Fechado: título, tipo, situação, "3 de 3 feitos", "Formulário respondido", equipe, pessoas, veículo, data, minutos e as especialidades de cada um. Aberto: tudo da seção 0 item 5 | Card curto como o do Field. O detalhe vai para Formulários, Anexos e Editar atividade | Tela |
| No card, ícones de **compartilhar**, **editar** e **arquivar** | No rodapé da visita aberta: seletor de status, lápis, lixeira, Executar, Revisar e enviar | Os três ícones no card. Status, Executar e Revisar e enviar mudam de lugar (seções 5.1 e 15) | Tela |
| Duração **real** no card | Não mostra a real. Dá para calcular (`iniciada_em`, `concluida_em` e as pausas) | Mostrar a real ao lado da estimada | Tela |

### 5.1 O que sai do card e para onde vai

Nada some. Cada coisa que hoje está dentro da visita aberta ganha um lugar:

| Hoje, dentro da visita | Vai para |
|---|---|
| Equipamentos com checklist, relato e fotos | Aba Formulários (um formulário por equipamento) |
| Fotos antes e depois | Aba Formulários (junto da resposta) e aba Anexos |
| Adicional pedido aqui (A avaliar, Cobrar, Não cobrar) | Aba Serviços (a linha do adicional, com os três botões). O aviso "1 adicional para decidir" continua no topo |
| Envio ao cliente (Revisar e enviar, Reenviar, Ver relatório) | Ícone de compartilhar do card e botão Compartilhar do topo |
| Quem estava (Corrigir) | Editar atividade, em "Atribuição de equipe" |
| Resumo do formulário | Editar atividade, em "Descrição da conclusão" |
| Recado para a próxima equipe | Editar atividade, campo próprio. O card mostra o recado quando há |
| Seletor de status | Editar atividade, campo Situação (como no Field) |
| Lápis (Editar atividade) | Ícone de editar do card |
| Lixeira (Excluir) | Ícone de arquivar do card, como no Field (resposta 7). Excluir continua para a que nunca começou, até o Edione confirmar (lista, item 8) |
| Executar | Fica no card, só para quem executa |
| Lista de equipamentos da visita (adicionar, tirar, editar) | Aba Formulários, botão "Equipamentos da visita" |
| Plano de visitas (Visita N de M) | Fica acima dos cards, como hoje |
| "Precisa de você" (OS grande) | Fica acima dos cards, como hoje |

## 6. Editar atividade

| 1366 hoje | 390 hoje |
|---|---|
| ![Editar atividade](prints/antes-editar-atividade-1366.png) | <img width="240" src="prints/antes-editar-atividade-390.png"> |

No Field, Editar atividade **não é uma janela**: toma o lugar da aba Geral, com a trilha "Geral › Editar atividade"
no alto, os campos à esquerda e um painel "Atribuição de equipe" à direita, com "Salvar e continuar".

| Campo do Field | Frivo hoje (janela Editar atividade) | Falta | |
|---|---|---|---|
| Situação | Fora da janela: é o seletor no rodapé da visita | Trazer para cá | Tela |
| Classificação | Não há | Um campo de lista que cada empresa cadastra (resposta 6) | Banco |
| Duração estimada | Duração | Nada | Já tem |
| Data / hora do agendamento | Data/hora agendada | Nada | Já tem |
| Observação | Observação | Nada | Já tem |
| Data / hora de início | Não se edita: vem do app (`iniciada_em`) | Editável, com o aviso "Ajuste se necessário" | Tela |
| Data / hora de conclusão | Não se edita: vem do app (`concluida_em`) | Editável, com o mesmo aviso | Tela |
| Descrição da conclusão | Existe (`relatorio_conclusao`) e se edita em Relatório, fotos e anexos | Trazer para cá, com o próximo passo (`relatorio_proximo_passo`) | Já tem (muda de lugar) |
| "Visualizado em": quando o técnico abriu a atividade no celular | Não há | Gravar a primeira abertura no app (resposta 8) | Banco |
| Painel **Responsável** | Em "Quem executa": um é o responsável, com "Tornar responsável" | Nada | Já tem |
| Painel **Outros colaboradores (0/10)** | Os outros de "Quem executa" e a equipe, sem limite | Mostrar o contador, sem travar em 10 até o Edione decidir (lista, item 12) | Tela |
| (não tem) | Título, Tipo de OS, Veículo, Prazo da atividade, a habilitação de competência | Ficam | Fica |
| (não tem) | Quem estava, conteúdo do relatório (quem acompanhou, produto aplicado, situação de cada equipamento) | Entram aqui, numa parte "Relatório ao cliente" | Fica |

## 7. Formulários

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| À esquerda, a lista dos formulários da OS: situação, pontos, nome, visibilidade (cliente vê ou não), quem respondeu e quando, quem editou e quando | Por equipamento, dentro da visita: nome do equipamento, "Feito", "Checklist: 19 de 19" e as fotos | A lista à esquerda, um item por equipamento (e por formulário avulso), com situação, quem respondeu e quando | Tela |
| À direita, as respostas do formulário escolhido, editáveis, com fotos e legendas | O checklist abre em outra camada; o relato e as fotos aparecem na visita | Respostas à direita, editáveis por quem tem permissão | Tela |
| Botões Responder, Arquivar, Salvar e Visibilidade | Não há arquivar nem visibilidade. O escritório corrige pelo relatório | Os quatro botões (resposta 9) | Tela + Banco |
| Pontos (nota do formulário) | Não há | Pontos por pergunta no modelo e o total no formulário (resposta 9) | Banco |
| (não tem) | Na OS grande (mais de 12 equipamentos), filtro e busca por equipamento (parte 6) | A lista da esquerda recebe a busca e o filtro | Fica |

## 8. Vínculos

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Lista do que está ligado à OS, com filtro e "Adicionar vínculo" | Ligações fixas: contrato, PMOC, obra, orçamento de origem, pedido do cliente, pedidos de compra, conversa do WhatsApp, retorno combinado e OS de onde veio. Cada uma aparece num lugar diferente, ou em nenhum | Uma aba que junta todas, cada uma com link | Tela |
| Vínculo livre entre OS (ligar esta OS a qualquer outra) | Não há | "Adicionar vínculo" livre, como no Field (resposta 10) | Banco |

## 9. Produtos e Serviços

| 1366 hoje (Itens e valores) | 390 |
|---|---|
| ![Itens e valores](prints/antes-secao-comercial-1366.png) | <img width="240" src="prints/antes-secao-comercial-390.png"> |

Não há print do Field com produtos e serviços preenchidos: só com a lista vazia e o botão "Adicionar". Esta parte
fica para confirmar com os prints que vou pedir (`README.md`).

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Aba **Serviços**: lista dos serviços da OS e "Adicionar" | Itens e valores mistura serviço, produto e linha livre numa lista só | Separar em duas abas pela natureza do item do catálogo | Tela |
| Aba **Produtos**: lista dos produtos da OS e "Adicionar" | Os produtos estão em Itens e valores e os materiais em Materiais e compras | Produtos junta os itens de produto e os materiais (previstos e usados em campo) | Tela |
| Lista vazia com um texto e o botão Adicionar | Lista vazia com "Adicionar item" | Nada | Já tem |
| (não tem) | Previsto × executado, marcar executado, valor manual, motivo da troca de preço | Ficam dentro das abas, com a mesma permissão | Fica |
| (não tem) | Adicionais pedidos em campo (Cobrar, Não cobrar) | Ficam na aba Serviços | Fica |

## 10. Despesas

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Aba com as despesas da OS e o número delas | Despesas de campo dentro de Cobrança, com custo aprovado e o link para a despesa | Aba própria | Tela |

Não há print do Field com despesas preenchidas (pedido no `README.md`).

## 11. Movimentações

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Aba com as movimentações de estoque da OS | Materiais e compras: separar, consumir, devolver a sobra, compras. Os movimentos de estoque têm origem OS | Aba Movimentações com a linha do tempo dos movimentos e os mesmos botões | Tela |
| (não tem) | Conferir materiais (a etapa "A conferir") | Fica: o botão da próxima ação leva para esta aba | Fica |

## 12. Anexos

| 1366 hoje (Relatório, fotos e anexos) | 390 |
|---|---|
| ![Relatório, fotos e anexos](prints/antes-secao-relatorios-1366.png) | <img width="240" src="prints/antes-secao-relatorios-390.png"> |

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Grade de cards com miniatura, título (ou "Sem título") e data | Fotos e anexos em grade, com legenda e "No relatório" | Mostrar título e data em cada card | Tela |
| A assinatura do cliente aparece como anexo | A assinatura fica no aceite (`os_aceite`), fora dos anexos | Mostrar a assinatura como um card da grade | Tela |
| Limite de 20, busca e Adicionar | Adicionar foto (com referência e legenda) e anexo, sem limite. Sem busca | Busca por título e o contador, sem travar em 20 até o Edione decidir (lista, item 12) | Tela |
| (não tem) | "No relatório" (sai ou não no relatório do cliente), Ver, Baixar, Excluir | Ficam | Fica |

## 13. Orçamentos

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Aba com os orçamentos ligados à OS e o número deles | Em Itens e valores: orçamentos do comercial (vincular, criar, remover) e "orçamento a fazer" | Aba própria | Tela |

## 14. Comentários

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Duas conversas: **Comunicação interna** e **Comunicação externa** (com o cliente) | Com o técnico (interna, com o app) e Entre as equipes. Não há conversa com o cliente | A do técnico vira a "interna"; a externa entra, vista pelo cliente no Portal e por e-mail (resposta 11). A entre as equipes fica até o Edione confirmar (lista, item 7) | Tela |
| "Comentar para": escolher quem recebe | O escritório escreve para um técnico ou para todos os técnicos da OS (`para_usuario_id`) | Mostrar o "para" como no Field | Já tem |
| Anexos no comentário (até 10, de 2 MB cada) | Uma foto por mensagem | Até 10 anexos de 2 MB, como no Field (resposta 11) | Banco |
| Responder a um comentário | Responder com a citação no topo do balão (`resposta_a_id`) | Nada | Já tem |

## 15. Histórico

| 1366 hoje (gaveta) | 390 |
|---|---|
| ![Histórico](prints/antes-historico-1366.png) | <img width="240" src="prints/antes-historico-390.png"> |

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Agrupado por dia | Resumo e registro completo, com filtros (Tudo, Atendimento, Valores, Sistema) | Agrupar por dia | Tela |
| Quem, o quê e quando em cada linha | Quem, ação e quando | Nada | Já tem |
| Ao editar, dois quadros com o **antes e o depois** de cada campo | Só "OS editada" ou um texto livre (`os_historico.detalhes`). As edições pelo Editar a OS (descrição, prioridade, observações, responsável, prazo) **não são gravadas** | Uma coluna nova com os campos alterados (antes e depois) e gravar toda edição | Banco |
| E-mail enviado, com a lista de quem recebeu | Os envios do relatório ficam em `relatorio_envios`, fora do histórico | Mostrar os envios no histórico, com os destinatários | Tela |

## 16. Compartilhar

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Uma janela com duas partes: **a OS** (E-mail, WhatsApp, Copiar link) e **o link de assinatura** (E-mail, WhatsApp, Copiar link) | O relatório de cada visita se manda pelo "Revisar e enviar" (e-mail, WhatsApp, copiar). O aceite se pede pelo Mais (e-mail e WhatsApp, copiar o link, colher na hora) | Uma janela só, no topo, com as duas partes. "A OS" é o relatório do cliente (`/relatorio/os/[token]`); o link de assinatura é o aceite (`/relatorio/aceite/[token]`) | Tela |
| (não tem) | "Revisar e enviar": o escritório lê e corrige o texto do técnico antes de mandar | Fica: o botão da janela passa pela revisão quando a empresa a usa | Fica |
| (não tem) | "Colher a assinatura na hora" | Fica, como terceira linha da parte de assinatura | Fica |

## 17. Exportar em PDF e Mais opções

| 1366 hoje (Mais) | 390 |
|---|---|
| ![Mais](prints/antes-mais-acoes-1366.png) | <img width="240" src="prints/antes-mais-acoes-390.png"> |

| O que o Field faz | Frivo hoje | Falta | |
|---|---|---|---|
| Exportar em PDF (botão no topo) | PDF só por atividade, na página pública | Botão no topo, com o relatório da OS inteira | Tela |
| Mais opções › Imprimir | Impressão interna em `/ordens/[id]/relatorio`, sem botão na tela | Item Imprimir | Tela |
| Mais opções › Exportar para o sistema financeiro | Faturar, Faturar o saldo, Gerar medição, Emitir NFS-e (o Frivo é o próprio financeiro) | Esses itens ficam aqui, no lugar do "Exportar". A diferença fica escrita | Já tem |
| Mais opções › Arquivar atividades | Excluir a atividade (lixeira) | Arquivar várias de uma vez (resposta 7) | Banco |
| Mais opções › Abrir relatório | "Ver relatório" na visita | Item Abrir relatório | Tela |
| (não tem) | Editar a OS, Ajustar o status à mão, Cancelar a OS, pedir a confirmação do cliente | Ficam no Mais. "Pedir a confirmação" passa para o Compartilhar | Fica |

## 18. O relatório que o cliente vê

O Field monta, nesta ordem: cabeçalho com a marca da empresa; número e tipo da OS; um seletor de idioma
(português, inglês, espanhol); Resumo; Dados do cliente e Localização; Informações complementares; Descrição do
serviço; o Atendimento de cada atividade (observação, data, início, fim, duração, responsável e descrição da
conclusão); os Formulários (abrem e fecham); uma linha de totais (serviços + produtos = total); os Anexos com
legenda; a Assinatura com nome e data.

| O que o Field faz | Frivo hoje (`/relatorio/os/[token]` e `/relatorio/atividade/[id]`) | Falta | |
|---|---|---|---|
| Cabeçalho com a marca, número e tipo | Tem | Nada | Já tem |
| Seletor de idioma | Não há | Títulos e rótulos em português, inglês e espanhol (resposta 12) | Tela |
| Resumo | Não há | Entra junto com o Resumo da OS (pergunta 4) | Tela |
| Dados do cliente e Localização | Tem | Nada | Já tem |
| Atendimento por atividade, com início, fim e duração | Tem por atividade, sem a duração | Mostrar a duração | Tela |
| Descrição da conclusão | Tem (conclusão e próximo passo) | Nada | Já tem |
| Formulários que abrem e fecham | Situação de cada equipamento, checklist e fotos, em seções fixas | Abrir e fechar por equipamento | Tela |
| Linha de totais | Não mostra valores ao cliente | Serviços + produtos = total (resposta 13) | Tela |
| Anexos com legenda | Fotos com legenda e referência (antes, depois) | Nada | Já tem |
| Assinatura com nome e data | Tem, quando há aceite | Nada | Já tem |
| Baixar PDF e Imprimir | Tem | Nada | Já tem |

## 19. O que o Frivo tem e o Field não

Fica onde está, sem crescer. Nada some. Cada ponto está na lista "Para confirmar com o Edione" de
`perguntas.md`, para ele dizer se fica, sai ou vai para a rodada de melhorias.

| Do Frivo | Onde fica na tela nova |
|---|---|
| Frase da situação, trilha de etapas e botão da próxima ação, com "Também falta" | Topo, numa linha só, até o Edione confirmar (lista, item 1) |
| Conferência dos materiais e dos valores antes de faturar | Próxima ação; o trabalho é na aba Movimentações |
| Adicionais pedidos em campo (A avaliar, Cobrar, Não cobrar) | Aba Serviços; o aviso no topo |
| Card Valores e Cobrança (medições, faturas, NFS-e, contas a receber) | Valores na Geral; Cobrança numa aba a mais, até o Edione confirmar (lista, itens 2 e 3) |
| Prazos e etapas com justificativa de atraso | Dados da OS (prazo e acordo); as etapas com prazo numa linha embaixo, com "Ver etapas" |
| Revisar e enviar (o escritório lê antes de mandar) | Compartilhar |
| Quem estava, recado para a próxima equipe | Editar atividade |
| Plano de visitas (Visita N de M), "Precisa de você" na OS grande | Acima dos cards de atividade |
| Conversa entre as equipes | Aba Comentários |
| Ajustar o status à mão, Cancelar a OS | Mais opções |
| Permissões por perfil (valores e cobrança só com `financeiro.visualizar`) | As mesmas, checadas no servidor. A aba some para quem não pode |

## 20. No celular

Não há print do Field no celular, então a proposta segue a mesma ordem da tela grande. Hoje, a 390, a OS-1220 tem
3.142 px de altura. O topo ocupa a primeira tela inteira (número, cliente, situação, trilha e dois botões) e a
ficha vem depois do atendimento.

| 390, OS concluída, topo | 390, OS agendada, topo |
|---|---|
| <img width="240" src="prints/antes-concluida-topo-390.png"> | <img width="240" src="prints/antes-agendada-topo-390.png"> |
