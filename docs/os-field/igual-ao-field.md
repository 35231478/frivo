# OS aberta bem igual ao Field

Pedido do Edione (10/12, 15:07): "a tela da ordem de serviço não ficou igual ao Field, muito diferente; a ideia era
seguir exatamente como estamos fazendo no Conta Azul; quero bem igual e depois começamos as melhorias; o que temos a
mais podemos deixar da melhor forma".

**Regra.** Copiar o Field tela por tela e bloco por bloco: mesma ordem, mesmos rótulos, mesmo caminho. Muda só a
casca, com componentes, cores e identidade do Frivo, sem a marca do Field e sem os textos de ajuda dele (os nossos
dizem o mesmo com outras palavras). O que só o Frivo tem continua na tela, mas no lugar mais natural do desenho do
Field: num espaço que o Field deixa livre, recolhido no fim da coluna ou num menu, sem tomar o lugar de um bloco do
Field. No rascunho, esses pontos levam o selo **Frivo**.

O erro das partes 1a e 1b foi encaixar a tela de hoje dentro das abas do Field. O topo e as abas ficaram parecidos,
mas por dentro continuou sendo o Frivo (Ficha, atendimento com os equipamentos abertos, Produtos e serviços
juntos). Este documento substitui o plano de partes da `proposta.md`. O SQL de cada parte continua o de lá.

Os prints do Field só serviram para olhar. Não entram no repositório nem em PR. Abaixo, o Field vem descrito com
palavras nossas.

Rascunho navegável: `rascunho/index.html`, uma tela por endereço (`#geral`, `#editar-atividade`, `#formularios`…).
Os prints saem com `node docs/os-field/rascunho/prints.mjs`. Prints do Frivo publicado hoje: `prints/parte1a-*` e
`prints/parte1b-*`.

## 1. Tela por tela

### Cabeçalho

| Field | Frivo hoje | Como fica |
|---|---|---|
| Lápis num círculo (edita a OS), "OS" e o número, "Atualizado em" com data e hora. À direita: Compartilhar, Exportar em PDF, Mais opções e o X | Seta, número, prioridade, "Atualizado em", os três botões. Embaixo: cliente · local, a frase da situação, a trilha de etapas, "Também falta" e a próxima ação (Conferir e faturar) | Igual ao Field, numa linha só. O lápis abre "Editar a OS". Cliente e local saem do topo e ficam só em Dados do cliente, como no Field |
| Não tem a situação nem a próxima ação | Ocupam a segunda e a terceira linha do topo | **Frivo:** uma faixa fina no alto da Geral, à esquerda, no espaço livre que o Field deixa acima do Resumo: situação, trilha pequena, "Também falta" e o botão da próxima ação. Só na Geral |

### Abas

| Field | Frivo hoje | Como fica |
|---|---|---|
| Geral, Formulários, Vínculos, Produtos, Serviços, Despesas, Movimentações, Anexos, Orçamentos, Comentários, Histórico | Geral, Produtos e serviços, Despesas, Movimentações, Anexos, Orçamentos, Comentários, Histórico, Cobrança | As 11 do Field, nessa ordem. **Frivo:** Cobrança no fim, separada por uma linha, só para quem vê o financeiro |
| Selo redondo com o número em Formulários, Vínculos, Despesas, Anexos e Orçamentos, inclusive o 0 | Selo nas que temos | Igual. Comentários sem número, como no Field. As não lidas aparecem dentro da aba |

### Geral, coluna larga (esquerda)

| Field | Frivo hoje | Como fica |
|---|---|---|
| **Resumo da OS**: fundo azul claro, título no centro com o ícone de IA, botões refazer e editar à direita, texto cortado e "Mostrar mais" no centro | Não há | Igual (a IA entra na parte 7; até lá, o card mostra a descrição e as conclusões da OS) |
| **Dados do cliente**, um card só: "Cliente *" com o nome e o endereço, botões copiar e editar; quadro com logo, nome, CPF/CNPJ e "Ver mais detalhes"; "Localização do cliente *" com o nome e o endereço, copiar e editar; quadro "Endereço da ordem de serviço" com o botão do mapa | Card "Ficha" com Cliente, Local e Responsável em linhas, com lápis | Igual ao Field |
| **Dados da OS**: Marcadores (com "+ Adicionar"), Identificador * e Prazo lado a lado, Tipo de OS * com os minutos, Descrição com contador e "Reescrever texto", Acordo de atendimento | Card "Ficha" (Aberta, Data prevista, Prazo, Início, Conclusão) e card "Descrição" | Igual ao Field. Identificador é o Nº do chamado |
| Não tem | Valores, Prioridade, Responsável, Origem, Aberta, Data prevista, Contrato, PMOC, Obra, "Prazos e etapas" | **Frivo:** dois cards recolhidos no fim da coluna, "Mais informações" e "Valores" (só para quem vê o financeiro), com o resumo numa linha |

### Geral, coluna estreita (direita)

| Field | Frivo hoje | Como fica |
|---|---|---|
| "Atividades (n/20)" e "+ Nova atividade"; "Filtrar por: Todas as situações" | "Atendimento · 1 de 1 concluída" e Nova atividade | Igual ao Field |
| Um card por atividade: em cima, a situação (bolinha e nome) e os botões compartilhar, editar e arquivar; embaixo, foto e nome do responsável, "Duração estimada", "Duração real", "Data/hora do agendamento" e "Observação" (cortada) | A visita aberta, com equipe, veículo, especialidades, cada equipamento com checklist e fotos, adicionais, envio ao cliente e aceite | Igual ao Field. **Frivo:** uma linha no pé do card com "3 de 3 equipamentos feitos" (leva a Formulários), o adicional a decidir, o recado e o Executar |
| O detalhe da atividade não está no card | Tudo na visita aberta | Equipamentos, checklist e fotos vão para Formulários e Anexos; adicionais para Serviços; envio ao cliente para o compartilhar do card e do topo |

### Editar atividade

| Field | Frivo hoje | Como fica |
|---|---|---|
| Toma o lugar da Geral: no lugar das abas, "‹ Geral › Editar atividade" | Janela por cima | Igual ao Field |
| Card "Informações gerais": Situação * e Classificação; Duração estimada, Data * e Hora do agendamento; Observação da atividade (contador); Data e Hora de início *, Data e Hora de conclusão *, com "Ajuste se necessário"; Descrição da conclusão (contador); "Visualizado em" no pé | Título, tipo, duração, agendamento, observação, veículo | Igual ao Field. **Frivo:** "Mais campos" recolhido no fim (título, tipo, prazo, próximo passo, recado, relatório ao cliente, quem estava, veículo) |
| À direita, "Atribuição de equipe": Responsável (cartão com foto, nome e e-mail), "Outros colaboradores (n/10)" e "Adicionar colaboradores"; "Salvar e continuar" embaixo | "Quem executa", na mesma janela | Igual ao Field. O contador n/10 não trava |

### Formulários

| Field | Frivo hoje | Como fica |
|---|---|---|
| Esquerda: "Tipo de formulário: Todos", Responder, busca, Atualizar, um cartão por formulário (situação, "Pontos: n", nome, Público ou Privado, respondido por e em, última edição por e em), paginação | Checklist dentro de cada equipamento da visita | Igual ao Field, um cartão por equipamento atendido. **Frivo:** botão "Equipamentos da visita" no fim da lista |
| Direita: "Respostas (n)", Visibilidade, Arquivar, Salvar; cada pergunta num quadro numerado, opções com "(0 pts.)", fotos com legenda, "Inserir imagem" | O checklist abre em outra camada | Igual ao Field |

### Vínculos, Produtos, Serviços, Despesas, Movimentações, Orçamentos

| Field | Frivo hoje | Como fica |
|---|---|---|
| Vínculos: "Filtrar por: Todos os vínculos", "Adicionar vínculo", uma linha por vínculo com ícone, nome e endereço | Não há aba: contrato e obra na ficha | Igual ao Field, juntando as ligações que o Frivo já tem (contrato, PMOC, obra, OS de origem, pedido) |
| Produtos e Serviços, cada um numa aba; vazio: círculo com o número 0, "Nenhum serviço adicionado.", texto curto e "Adicionar serviço +" | "Produtos e serviços" juntos, com previsto × executado | Duas abas como no Field, com o mesmo vazio. Com itens, uma tabela e o botão no alto. **Frivo:** o adicional a decidir é uma linha em Serviços, com Cobrar e Não cobrar |
| Despesas, Movimentações e Orçamentos com o mesmo jeito (lista e botão; vazio igual) | Os componentes do Frivo de antes | Igual ao Field. **Frivo:** "Conferir materiais" no alto de Movimentações |

### Anexos

| Field | Frivo hoje | Como fica |
|---|---|---|
| "Lista de anexos (n/20)", busca, "Adicionar anexo"; faixa azul com o limite e os tamanhos; grade de 4 cartões com a foto, o título ("Sem título") e a data; a assinatura é um cartão | Relatórios, fotos por equipamento e documentos | Igual ao Field. O contador não trava (decisão do Edione) |

### Comentários e Histórico

| Field | Frivo hoje | Como fica |
|---|---|---|
| Comentários: botões "Comunicação interna" e "Comunicação externa"; a conversa; embaixo, "Digite aqui", "Comentar para: Colaboradores", "Adicionar anexo" (até 10, 2 MB) e Responder | As duas conversas do Frivo lado a lado | Igual ao Field. **Frivo:** "Entre as equipes" como um terceiro botão |
| Histórico: filtro "Ordem de serviço n"; por dia; cada linha com quem, a ação e a hora; nas alterações, "Antes" → "Depois"; nos envios, os destinatários | Lista com filtros | Igual ao Field |

### Compartilhar, Mais opções, Exportar em PDF e relatório

| Field | Frivo hoje | Como fica |
|---|---|---|
| Compartilhar: janela "Compartilhar OS" com E-mail, WhatsApp e "Link da OS" (Copiar); "Link de Assinatura" com E-mail, WhatsApp e Copiar | Aceite e Relatórios da OS | Igual ao Field. **Frivo:** "Colher a assinatura na hora" no fim |
| Mais opções: Imprimir, Exportar para o sistema financeiro, Arquivar atividades, Abrir relatório | Editar, Faturar, Medição, NFS-e, Ajustar status, Cancelar | Imprimir, Faturar (no lugar do "Exportar"), Arquivar atividades, Abrir relatório. **Frivo**, depois de uma linha: Gerar medição, Emitir NFS-e, Ajustar a situação à mão, Cancelar a OS |
| Relatório do cliente: empresa e CNPJ, "OS n" com o tipo, PT EN ES; Resumo; Dados do cliente e Localização lado a lado; Informações complementares; Descrição do serviço; "Informações de atendimento", Atividade 1 com a situação, observações, cinco quadros (Data, Início, Fim, Duração, colaborador), Descrição da conclusão; Formulários com "Ver mais"; linha de totais; Anexos com legenda; Assinatura; rodapé | Relatório por atividade | Igual ao Field |

## 2. Prints do rascunho

| | 1366 | 390 |
|---|---|---|
| Geral | ![](prints/rascunho-geral-1366.png) | <img width="240" src="prints/rascunho-geral-390.png"> |
| Editar atividade | ![](prints/rascunho-editar-atividade-1366.png) | <img width="240" src="prints/rascunho-editar-atividade-390.png"> |
| Formulários | ![](prints/rascunho-formularios-1366.png) | <img width="240" src="prints/rascunho-formularios-390.png"> |
| Vínculos | ![](prints/rascunho-vinculos-1366.png) | <img width="240" src="prints/rascunho-vinculos-390.png"> |
| Produtos (vazio) | ![](prints/rascunho-produtos-1366.png) | <img width="240" src="prints/rascunho-produtos-390.png"> |
| Serviços | ![](prints/rascunho-servicos-1366.png) | <img width="240" src="prints/rascunho-servicos-390.png"> |
| Despesas | ![](prints/rascunho-despesas-1366.png) | <img width="240" src="prints/rascunho-despesas-390.png"> |
| Movimentações | ![](prints/rascunho-movimentacoes-1366.png) | <img width="240" src="prints/rascunho-movimentacoes-390.png"> |
| Anexos | ![](prints/rascunho-anexos-1366.png) | <img width="240" src="prints/rascunho-anexos-390.png"> |
| Orçamentos | ![](prints/rascunho-orcamentos-1366.png) | <img width="240" src="prints/rascunho-orcamentos-390.png"> |
| Comentários | ![](prints/rascunho-comentarios-1366.png) | <img width="240" src="prints/rascunho-comentarios-390.png"> |
| Histórico | ![](prints/rascunho-historico-1366.png) | <img width="240" src="prints/rascunho-historico-390.png"> |
| Cobrança | ![](prints/rascunho-cobranca-1366.png) | <img width="240" src="prints/rascunho-cobranca-390.png"> |
| Compartilhar | ![](prints/rascunho-compartilhar-1366.png) | <img width="240" src="prints/rascunho-compartilhar-390.png"> |
| Mais opções | ![](prints/rascunho-mais-opcoes-1366.png) | <img width="240" src="prints/rascunho-mais-opcoes-390.png"> |
| Relatório do cliente | ![](prints/rascunho-relatorio-cliente-1366.png) | <img width="240" src="prints/rascunho-relatorio-cliente-390.png"> |

## 3. Partes da construção

Uma parte por PR, cada uma começando logo depois de abrir o PR da anterior (uma em cima da outra; publicar na
ordem). SQL só aditivo, no corpo do PR. Permissões e empresas como hoje. Nenhuma função some: o que sai de um lugar
vai para o lugar da tabela acima.

| # | Parte | Banco |
|---|---|---|
| 1 | Cabeçalho igual e Geral igual: faixa do Frivo, Resumo da OS (sem IA ainda), Dados do cliente, Dados da OS, Mais informações e Valores recolhidos; Atividades (n/20) com o filtro e os cartões do Field | Não |
| 2 | Editar atividade em página, com a Atribuição de equipe; Arquivar atividade (cartão e Mais opções) | `atividades_os.arquivada_em`, `arquivada_por_id` |
| 3 | Formulários e Anexos | `formulario_campos.pontos`, `os_formulario_estado` |
| 4 | Vínculos, Produtos, Serviços, Despesas, Movimentações, Orçamentos e Cobrança | `os_vinculos` |
| 5 | Comentários e Histórico | `os_comentario_anexos`, `os_historico.alteracoes` |
| 6 | Compartilhar, Mais opções, Exportar em PDF e o relatório do cliente | Não |
| 7 | Resumo da OS com IA, Marcadores, Classificação, Tipo de OS na OS, "Visualizado em" | colunas e tabelas da parte 8 da `proposta.md` |
