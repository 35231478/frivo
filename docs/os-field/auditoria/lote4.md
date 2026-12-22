# Auditoria de padrão Field, lote 4

Telas: nova OS, nova atividade, detalhe da atividade, ficha do equipamento, colaborador, filtros salvos e Mais filtros,
e o relatório da OS visto pelo cliente. Clientes, Fornecedores e Agenda ficaram fora.

A comparação foi feita contra os prints do Field enviados pelo Edione nesta sessão. Esses prints não entram no
repositório nem em PR. Os prints do Field não mostram o formulário da Nova OS aberto em branco. Por isso a contagem
do Field segue os campos obrigatórios que aparecem nos prints: a OS aberta (Cliente, Localização, Identificador e Tipo
de OS) e o Editar atividade (Data do agendamento e Responsável).

Regra deste lote: **o Frivo não pode precisar de mais cliques que o Field.** Digitar não conta como clique; clicar no
campo para digitar conta.

## Contagem de cliques

| Tarefa | Field | Frivo | Resultado |
|---|---|---|---|
| Abrir uma OS simples, já com quem executa (da lista de OS) | 12: Nova OS; Cliente (2); Tipo de OS (2); Salvar; Nova atividade; Data; Hora; Responsável (2); Salvar e continuar | 7: Nova OS; Cliente (2); Equipe ou colaboradores (2); Descrição; Abrir ordem de serviço | **Melhor**: a primeira atividade nasce junto com a OS. Medido no navegador em 1440 e em 390 |
| Nova atividade numa OS aberta | 6: Nova atividade; Data; Hora; Responsável (2); Salvar e continuar | Antes, 5: Nova atividade; Título; Quem executa (2); Adicionar. Agora, 4 | **Corrigido**: o Título deixou de ser obrigatório (o Field não pede). Em branco, vale o nome do tipo ou "Atendimento", a mesma regra da abertura da OS |
| Abrir o detalhe de uma atividade | 1: o lápis do cartão abre "Geral › Editar atividade" | 1: o mesmo lápis, a mesma página | Igual |
| Editar um equipamento (da lista) | 1: o ícone da linha abre a gaveta | 1: o Editar da linha | Igual |
| Editar um colaborador (da lista) | 1: o lápis da linha | 1: o Editar da linha | Igual |
| Filtrar a lista de OS por tipo | 3: Filtrar; o campo do tipo; a opção | 3: Filtros; o campo do tipo; a opção (vale na hora) | Igual |
| Guardar um filtro como favorito | 1: a estrela do cartão | 1: a mesma estrela; aparece a aba Favoritos | Igual |
| Abrir o relatório da OS pelo link | 0: o link abre direto | 0: o link abre direto | Igual |

## Resultado por tela

| Tela | Igual | Diferente | Melhor que o Field | Situação |
|---|---|---|---|---|
| Nova OS | Cliente obrigatório; Tipo de OS; prazo; descrição | O Frivo abre numa página própria, e o Field abre o painel da OS (decisão anterior, em cliques.md) | A primeira atividade, a equipe e o veículo no mesmo formulário; o local vem sozinho quando o cliente tem um só; sugestão do tipo mais usado | Mantido e anotado |
| Nova atividade | Data e hora do agendamento, duração, observação, quem executa | O Frivo pedia um Título obrigatório | Equipe inteira de uma vez, veículo puxado da equipe, prazo da atividade | **Corrigido** (Título opcional) |
| Detalhe da atividade (Editar atividade) | Caminho "Geral › Editar atividade", Situação, Classificação, duração, data e hora, observação, "Visualizado em", Atribuição de equipe à direita, Salvar e continuar | O Field mostra início, conclusão e descrição da conclusão soltos; o Frivo guarda em "Mais campos" | Equipe e veículo | Igual no essencial |
| Ficha do equipamento | Abas Geral, Anexos, Atendimento e Histórico; imagem, cliente, local, setor, ambiente | O Field edita numa gaveta estreita; o Frivo abre a ficha com o resumo | Próxima manutenção, garantia, atendimentos, QR | Mantido (visto no lote 3) |
| Colaborador | Lista com situação, nome, contato e Editar na ponta | O Field tem a conta de licenças no topo | Equipe e atividades na lista | Mantido |
| Filtros | A gaveta à direita, aba Todos, "Pesquisar filtros…", um cartão por filtro com estrela e seta, na mesma ordem (número, descrição, tipo de OS) | O Field tem um aviso fixo no alto | Limpar filtros e Ver a lista no rodapé | Igual |
| Filtros salvos | A estrela guarda o filtro e abre a aba Favoritos | - | Guardado no servidor, vale em outro aparelho | Igual |
| Mais filtros | - | Nas listas do operacional não há "Mais filtros": tudo fica na gaveta, como no Field. O "Mais filtros" existe só no financeiro, que segue o Conta Azul | - | Proposital |
| Relatório do cliente | Resumo, Dados do cliente, Localização, Descrição do serviço, "Atividade N" com a situação, quadros de data, início, fim e duração, colaborador, descrição da conclusão, formulários, fotos, assinatura, PT EN ES | O Frivo não mostrava o telefone e o e-mail do cliente | Equipamentos atendidos com o checklist, veículo, confirmação de recebimento | **Corrigido**: telefone e e-mail em Dados do cliente (nas três línguas) |

## Prints (Frivo, antes e depois)

Ficam em `docs/os-field/prints/auditoria/`. Os prints do Field nunca entram aqui.

| Print | O que mostra |
|---|---|
| `d1-nova-os-1440-preenchida.png` e `d1-nova-os-390.png` | Nova OS preenchida com sete cliques (1440) e a Nova OS no celular (390) |
| `d2-nova-atividade-1440-antes-depois.png` e `d2-nova-atividade-390-depois.png` | Título obrigatório antes; opcional, com "Atendimento" no campo, depois |
| `d3-relatorio-cliente-1440-antes-depois.png` e `d3-relatorio-cliente-390-depois.png` | Dados do cliente sem e com telefone e e-mail |

## Testes

- `tests/unit/auditoria-field-lote4.test.ts`: o título padrão da atividade e o contato do cliente no relatório.
- A contagem de cliques foi medida no navegador em 1440 e em 390: sete cliques na Nova OS e quatro na Nova atividade.
