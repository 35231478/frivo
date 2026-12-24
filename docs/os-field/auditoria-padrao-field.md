# Auditoria de padrão Field Control no operacional

<!-- placar -->
## Placar (24/12/2026: 153 linhas conferidas no master em 23/12 e 143 novas)

- **296 linhas** na lista de diferenças do Field.
- **194 corrigidas, já no master**, e mais 40 em PR: já aprovadas as de #1977 a #1984; #2107 a #2113 e #2178 a #2186 são as mais novas.
- **Nenhuma por corrigir.** Os filtros por equipamento e tipo no relatório de Orçamentos (296) pedem coluna nova.
- 2 esperam um print do Field.
- As outras 60 ficam como estão: 59 por decisão, por regra já adotada ou porque já eram iguais (93 e 115 ficam para depois da virada), e a 196, Recorrências, que espera o Edione.

| Situação | Linhas |
|---|---:|
| Corrigidas, já no master | 194 |
| Corrigidas, em PR | 40 |
| Falta corrigir | 0 |
| Falta print do Field | 2 |
| Ficam como estão, por decisão, regra já adotada ou por já serem iguais | 59 |
| Espera decisão do Edione (196) | 1 |
| **Total** | **296** |

Por peso, corrigidas: muda o trabalho, 51 de 54; incomoda, 126 de 132; detalhe, 57 de 110. A situação de cada linha está em `diferencas-field.csv`.

Conferência: cada correção foi procurada no código do master e aberta na tela, em 1440 e 390, com o banco de demonstração.
As 17 que entraram com o #2069 foram conferidas pelo código que está no master, sem abrir a tela de novo.
Cinco só puderam ser vistas no código: 9 (o Frivo IA pede chave), 40 (pede movimentação pendente), 104 (só em plano com limite),
119 (só vale para empresa nova) e 147 (pede alguém com o app aberto).
<!-- /placar -->

Pedido do Edione em 22/12/2026: achar o que já foi feito diferente do Field no operacional e corrigir. A referência são
os 20 prints do Field que ele mandou. Os prints do Field **não entram no repositório nem em PR** (dados reais e tela
de outra empresa). Aqui o Field é descrito com as nossas palavras, sem nomes, números, valores nem marca. Os prints do
Frivo são do banco de demonstração (Polar Climatização), em 1440 e 390, e ficam em `prints/auditoria/`.

Exceções do Edione: a Agenda fica como está. Contratos, estoque, compras e financeiro seguem o Conta Azul. O que só o
Frivo tem (climatização, PMOC, QR) continua, encaixado no desenho. Nada de cor, logo ou marca do Field.

**Lista viva das diferenças:** `docs/os-field/diferencas-field.csv`, uma linha numerada por diferença, com o peso (muda o
trabalho, incomoda ou detalhe) e a situação (corrigir, em PR, ou fica por decisão do Edione). As tabelas deste documento
são o histórico dos lotes já feitos. Primeira volta em 23/12, sobre a master com o Pacote I e o 35231478/frivo#1450.

Gravidade: **alta** quando muda o que o usuário consegue fazer ou onde acha as coisas; **média** quando a tela fica
visivelmente diferente; **baixa** quando é detalhe.

## O padrão do Field (resumo dos prints)

1. Topo numa linha: o título e, à direita, os botões de contorno (Colunas, Filtrar, Atualizar, Exportar), com o
   primário "+ Novo X" por último.
2. Filtros numa gaveta à direita: "Pesquisar filtros…", grupos que abrem e fecham, estrela para fixar.
3. Colunas num menu: pesquisa, "Todas as colunas", arrastar para ordenar, marcar e desmarcar, "Restaurar padrão".
4. Tabela com caixa de seleção, cabeçalhos que ordenam e, na ponta direita, **só** a coluna Editar (o lápis).
5. Rodapé: "Itens por página 25" e "1 - 25 de N", com primeira, anterior, próxima e última. Sem números de página.
6. O item abre num painel por cima da lista, com abas; o X volta à lista como estava.
7. Vazio: um círculo com o 0 e uma frase curta.

## O que já estava igual (conferido em 22/12, master `3362b93`)

| Tela | O que confere |
|---|---|
| Lista de OS | Topo numa linha, busca, Filtros na gaveta, Colunas, Editar na ponta, OS por cima da lista com X |
| OS aberta | Abas na ordem do Field (Geral, Formulários, Vínculos, Produtos, Serviços, Despesas, Movimentações, Anexos, Orçamentos, Comentários, Histórico), com a Cobrança do Frivo no fim; Resumo da OS; Compartilhar, Exportar em PDF, Mais opções e X |
| OS › Movimentações | Depósito/Inventário, busca e vazio com o 0: feito por outra sessão (`916e453d8`) |
| OS › Orçamentos | "Orçamentos (n)", Adicionar orçamento e vazio com o 0: feito por outra sessão (`28b6a2ac0`) |
| OS › Despesas | "Adicionar despesa" pelo escritório, como no modal do Field: feito por outra sessão (`582305df8`) |
| Atividades | Ver hoje, Colunas, Editar na ponta; clicar na linha só marca, o Editar abre a OS por cima |
| Equipamentos | Abre por cima da lista (X, Esc, link direto e QR); abas Geral, Anexos, Atendimento, Histórico |
| Colaboradores | Ficha por cima da lista; topo com Inativar, Demitir e X |
| Orçamentos | Orçamento por cima da lista (Geral, Itens, Anexos, Histórico) |
| Obras | Topo numa linha, vazio com Nova obra (o Field não tem obras: segue o padrão das listas) |

## Diferenças

| # | Tela | Diferença (Field × Frivo) | Gravidade | Proposital? | Situação |
|---|---|---|---|---|---|
| A1 | Todas as listas do operacional | Rodapé: no Field, "Itens por página 25", "1 - 25 de N" e primeira/anterior/próxima/última. No Frivo, "Mostrando 1–47 de 47 ordens de serviço", "50 por página" e números de página | Média | Não | **Corrigido** (PR da auditoria, módulo 1): OS, Atividades, Equipamentos, Veículos, Colaboradores, Orçamentos e Obras. O financeiro, contratos e estoque continuam com o rodapé de sempre (Conta Azul) |
| A2 | Lista de OS | Na linha, o Field só tem o lápis Editar. O Frivo tinha também o Cancelar (na tabela e no cartão do celular) | Média | Era ("só no Frivo") | **Corrigido**: a linha só tem o Editar. O Cancelar continua no Mais opções da OS aberta, como no Field |
| A3 | Todas as listas | Tamanho de página: o Field abre com 25, o Frivo com 50 (25 e 100 na escolha) | Baixa | Não | Pendente: o padrão é comum com o financeiro; mudar só no operacional pede um padrão por lista no servidor |
| A4 | Todas as listas | Topo: o Field mostra Colunas, Filtrar, Atualizar e Exportar soltos. O Frivo tem Filtros, Mais ações (Exportar, Importar, QR) e o Colunas na barra da tabela; sem Atualizar, porque a lista se relê sozinha | Média | **Sim**: decisão do Edione de 12/12 (`passagem-listas.md`) | Mantido |
| A5 | Orçamentos | O Field mostra a faixa "Filtrar por:" com os chips à vista. No Frivo os mesmos filtros estão na gaveta Filtros | Média | **Sim**: mesma decisão de 12/12 (filtros escondidos) | Mantido |
| A6 | Equipamentos | Na linha, o Field só tem o Editar. O Frivo tem Ver, QR, Editar e Inativar | Média | Em parte: o QR é do Frivo | **Corrigido** no 35231478/frivo#1262: a linha tem o Editar e o QR; Ver ficha é o nome, Inativar e Reativar no topo do painel (`auditoria/equipamentos.md`) |
| A7 | Veículos | Na linha: Checklist, Editar e Inativar. E o Editar abre a página inteira (`/veiculos/<id>/editar`), não um painel por cima da lista | Média | Não | **Corrigido** no 35231478/frivo#1267: o veículo abre por cima da lista; a linha tem o Checklist (do Frivo) e o Editar (`auditoria/veiculos-colaboradores.md`) |
| A8 | Colaboradores | Na linha: Editar e Inativar (o Inativar e o Demitir já estão no topo da ficha) | Baixa | Não | **Corrigido** no 35231478/frivo#1267: a linha só tem o Editar |
| A9 | Equipamentos aberto | O Field abre a gaveta "Editar equipamento" já com o formulário e a aba Campos personalizados. O Frivo abre a leitura (com Editar), com números do equipamento e as abas Visão geral e Formulários a mais | Média | Em parte: a leitura e as abas a mais são do Frivo (decisão do #778) | Campos personalizados: pendente, depende de tabela nova (avisar o Edione antes) |
| A10 | Orçamentos | Abaixo da lista, o Frivo tem o painel "Totais do período" e o cartão "Vistorias e orçamentos". O Field não tem | Baixa | Frivo a mais | A conferir com o Edione |
| A11 | Ocorrências (Pendências técnicas) | Duas fileiras de abas (Pendências/Pendências técnicas acima do título e os tipos abaixo). No Field, o topo é uma linha só | Baixa | **Sim**: decisão de 16/12 (Pendências e Pendências técnicas na mesma tela, em abas; o mesmo desenho de outras 7 telas) | Mantido |
| A12 | Clientes | Rodapé (A1) e, na linha, Ficha, Editar e Arquivar além do lápis | Média | Não | Da sessão Portal: diferença enviada, sem edição aqui |

## Para outras sessões

- **Portal (clientes):** A1 e A12. O rodapé novo é só passar `estilo="field"` no `<Paginacao>` da lista de clientes
  (`app/(dashboard)/clientes`). Na linha, deixar só o Editar; Ficha e Arquivar já estão no painel do cliente.
- **PMOC:** nada desta auditoria cai em formulários ou no PMOC até aqui.

## O que cada clique faz (o que mudou)

| Clique | Field | Frivo | Ligado |
|---|---|---|---|
| Itens por página | Troca o tamanho da página | Troca (25, 50 ou 100) e lembra a escolha neste navegador | Sim |
| Primeira página | Vai à página 1 | Vai à página 1; desligado na 1 | Sim |
| Página anterior | Volta uma página | Volta uma; desligado na 1 | Sim |
| Próxima página | Avança uma página | Avança uma; desligado na última | Sim |
| Última página | Vai à última | Vai à última; desligado na última | Sim |
| Lápis na linha da OS | Abre a OS por cima da lista | Igual | Sim |
| Cancelar a OS | No Mais opções da OS aberta | No Mais opções da OS aberta (saiu da linha) | Sim |

## Ordem dos próximos módulos

1. OS e lista de OS: 35231478/frivo#1261 (este documento e o rodapé de todas as listas).
2. Equipamentos (A6): 35231478/frivo#1262. Veículos e Colaboradores (A7, A8): 35231478/frivo#1267.
3. Atividades, Equipes, Ocorrências e Obras: conferidos, sem diferença de padrão além do rodapé (A1) e do A11, que é proposital.
4. Esperam o Edione: A3 (abrir com 25 por página), A9 (Campos personalizados no equipamento, pede tabela nova) e A10
   (painéis abaixo da lista de orçamentos).

## Lote 2 (22/12, à tarde)

Decisão do Edione: as listas do operacional abrem com **25 por página**, como no Field; o financeiro segue com 50
(Conta Azul). Feito neste lote (A3).

Aviso de método: depois de uma pausa da sessão, os prints do Field deixaram de estar visíveis para quem fez este lote;
a comparação foi feita pela descrição deles anotada no início ("O padrão do Field", acima). Telas sem print do Field
(Produtos e serviços, Tipos, relatórios) foram comparadas só com esse padrão geral.

| # | Tela | Diferença (Field × Frivo) | Gravidade | Proposital? | Situação |
|---|---|---|---|---|---|
| A3 | Todas as listas do operacional | O Field abre com 25 por página; o Frivo abria com 50 | Baixa | Não | **Corrigido** neste lote: OS, Atividades, Equipamentos, Veículos, Colaboradores, Orçamentos e Obras abrem com 25 (25, 50 e 100 na escolha) |
| B1 | OS aberta, abas | Ordem e nomes das abas, Resumo da OS, Dados da OS e "Editar atividade" no lugar das abas | - | - | Conferido: igual (partes 1 a 8 e as sessões de Movimentações, Orçamentos e Despesas) |
| B2 | OS › Despesas, "Adicionar despesa" | Field: Atividade, Tipo, Colaborador, Valor, Observação. Frivo: os mesmos, mais Dia, Quem pagou e Comprovante | - | Frivo a mais (liga ao financeiro) | Conferido: igual no essencial |
| B3 | Gaveta Filtros | "Pesquisar filtros…", grupos que recolhem, estrela de favorito, Limpar filtros | - | - | Conferido: igual |
| B4 | Menu Colunas | Pesquisar coluna, "Todas as colunas", arrastar para ordenar, Restaurar padrão | - | - | Conferido: igual |
| B5 | Cliente aberto | O Field tem a aba Atendimento; no Frivo ela virou parte do Histórico | Média | **Sim**: decisão do Edione de 17/12 (IN-20) | Mantido |
| B6 | Cliente aberto | O Field tem as abas Modelos e Campos customizados; o Frivo não tem | Média | Não | Da sessão Portal; Campos customizados pede tabela nova (mesma pergunta do A9) |
| B7 | Produtos, Serviços, Tipos de OS, Tipos de equipamento (Configurações › Operação) | O topo tem duas linhas: abas Ativos/Inativos/Todos, a busca, os filtros Categoria e "Disponível para" à vista, e Baixar e Importar planilha soltos. O rodapé ainda é o antigo. No padrão, é uma linha só (título, busca, Filtros, Mais ações, Novo), com os filtros na gaveta e as planilhas no Mais ações | Média | Não | **A fazer**: o desenho vem do `CadastroPadrao`, comum a 20 cadastros, inclusive os do financeiro (fornecedores, centros de custo). Fazer como opção do componente, ligada só nos do operacional |
| B8 | Tipos de despesa | Não há tela própria: o tipo da despesa é uma lista fixa | Baixa | A conferir | Perguntar ao Edione se quer o cadastro, como no Field |
| B9 | Relatório Cumprimento de prazos | Topo numa linha, com Filtros, Mais ações e Colunas | - | - | Conferido: no padrão |

### Ainda não conferido (próxima sessão)

- Atividades em detalhe: colunas e filtros contra o print do Field.
- Orçamento aberto, aba por aba (Geral, Itens, Anexos, Histórico).
- Desempenho e Frivo IA (relatórios do operacional).
- Filtros e colunas de cada lista, um por um, contra o print da lista de OS.

## Prints de 23/12, descritos com as nossas palavras

Os 18 prints que o Edione mandou em 23/12. Eles não entram no repositório; esta descrição é o que fica. Nomes, números
de OS, documentos e contatos foram deixados de fora. "Cortado" quer dizer que o print não mostra o resto.

### F0. Menu lateral
- No alto: foto, nome e e-mail de quem entrou, um foguete (novidades, com ponto) e três pontos. Abaixo, "Pesquisar..." com Ctrl + K.
- Itens: Início, Relatórios, Operações, Clientes, Estoques, Ativos, Cadastros, Loja, Treinamentos, Equipes, Configurações e mais um cortado.
- Operações abre em: Atividades, Atividades do dia, Calendário, Contratos, Linha do tempo, Mapa, Orçamentos, Ordens de serviço e mais um cortado.
- Clientes abre em: Clientes e Localizações. Ativos abre em: Equipamentos, Histórico de viagens e Veículos. Equipes abre em: Colaboradores e o resto cortado.
- No rodapé: conversa com a IA (Ctrl + O), ajuda, sino com contagem (9+) e recolher o menu.

### F1. Início (alto da página)
- Título "Início" e, à direita, o botão "Personalizar". Uma faixa pede avaliação da página nova.
- Saudação com o nome, a data por extenso e "N atividades para hoje".
- Campo grande "Pergunte alguma coisa sobre seu dia..." com clipe de anexo e, embaixo, o aviso de que a IA pode errar.
- "Precisa da sua atenção", com dois cartões que abrem ao clicar: "N atividades atrasadas" (com "Maior atraso registrado é de N dias") e "N solicitações aguardando triagem" (com quantas vieram da área do cliente).

### F2. Início (Operação do dia)
- Título "Operação do dia" e, à direita, "Ver no calendário".
- Lado esquerdo: o dia em número grande, o mês, "Hoje, dia da semana", setas de dia anterior e seguinte, "N de N atividades concluídas", uma barra dividida pelas cores das situações e a lista com a contagem de cada uma: Agendada, Em deslocamento, Em andamento, Pausada, Impedida, Concluída e Cancelada.
- Lado direito, com rolagem própria: as atividades separadas pela hora ("8 h", "10 h"). Quando várias começam juntas, uma faixa "N atividades em paralelo" com as fotos dos técnicos e "+2".
- Cada atividade: hora de início e, abaixo, a hora prevista do fim; um traço na cor da situação; o tipo de serviço; o cliente; a situação numa etiqueta à direita.
- Abaixo, "Acessados recentemente" com "Ver todas": cartões com o ícone do tipo de registro e "Há N dias". O campo da IA acompanha a rolagem, preso embaixo.

### F3. Calendário de atividades
- Só para registro: a Agenda fica como está por decisão do Edione.
- Topo com Atualizar, Filtrar e Nova OS. Mês pequeno à esquerda e, abaixo, "Atividades pendentes (n)". Escolha de Dia, Semana, Mês e "Mostrar fins de semana". Legenda das situações no rodapé.

### F4. Sino de notificações
- Abre um painel ao lado do menu, por cima da tela: título "Notificações" e as abas "Todas (n)" e "Favoritas (n)".
- Os avisos vêm agrupados por dia ("Ontem", depois a data). Cada um tem ícone, ponto verde de não lido, título numa linha, hora, estrela de favorito e envelope de marcar como lido.
- No rodapé do painel: "Ir para a central de notificações".

### F5. Atividades (lista)
- Topo: título, "O que mudou?", Ver hoje, Exportar, Otimizador, Colunas, Filtrar, Atualizar e "+ Nova OS".
- Colunas: caixa de seleção (com setinha de opções no cabeçalho), Identificador, Data do agendamento, Cliente, Localização e, presa à direita, Editar. Há rolagem para mais colunas, cortadas no print. As três primeiras ordenam. As bordas do cabeçalho mudam a largura.
- A data do agendamento aparece sem a hora.
- Rodapé: "Itens por página 25" e "1 - 25 de N", com primeira, anterior, próxima e última.

### F6. Ordens de serviço (lista)
- Topo: título, Colunas, Filtrar, Atualizar, um botão só com o ícone de planilha e "+ Nova OS".
- Colunas: caixa de seleção (com setinha), Identificador, Tipo, Cliente, Localização e, presa à direita, Editar; mais colunas na rolagem.
- Rodapé igual ao das outras listas, com o texto "Exibindo 1-25 de N".

### F7. Ordens de serviço, gaveta Filtros
- Gaveta à direita com o título "Filtros", X e a aba "Todos".
- Aviso azul: por padrão, as atividades pendentes aparecem com qualquer data; para esconder, usar o filtro de situação.
- "Buscar filtros..." e, abaixo, um cartão por filtro, todos já abertos, com estrela e seta de recolher. Visíveis: "Por identificador", "Por descrição" e "Por tipo de OS", cada um com o próprio "Buscar...". O resto está cortado.

### F8. Ordens de serviço, menu Colunas
- "Buscar...", "Todas as colunas" e a lista com alça de arrastar e caixa: Identificador (sempre ligada, não desmarca), Tipo, Cliente, Localização, Endereço, Territórios, Subterritórios, Descrição e outras cortadas. Embaixo, "Restaurar padrão".

### F9. OS aberta: topo e abas
- Painel por cima da lista. Lápis, "OS" e o número, "Atualizado em data às hora" (ou "Atualizado hoje às hora"). À direita: Compartilhar, Exportar em PDF, Mais opções e X.
- Mais opções: Imprimir, Exportar para o Conta Azul, Arquivar atividades e Abrir relatório.
- Abas: Geral, Formulários (n), Vínculos (n), Produtos, Serviços, Despesas (n), Movimentações, Anexos (n), Orçamentos (n), Comentários e Histórico. Só estas cinco têm contagem, e ela aparece também com 0.

### F10. OS aberta: Geral
- "Resumo da OS" em faixa azul, com refazer, editar e "Mostrar mais". Só aparece quando existe resumo.
- "Dados do cliente": Cliente (obrigatório), que se troca ali mesmo, com nome e endereço na mesma linha e dois botões ao lado, copiar e editar. Abaixo, um cartão com logo, nome, CPF/CNPJ e "Ver mais detalhes".
- "Localização do cliente" (obrigatória), também trocável, com copiar e editar. Abaixo, "Endereço da ordem de serviço" com botão de mapa.
- "Dados da OS": Etiquetas ("+ Adicionar etiqueta"), Identificador (travado), Prazo (data), Tipo de OS com a duração ao lado, Descrição com contador de 10000 e "Acordo de atendimento" (escolha).
- À direita, com rolagem própria: "Atividades (1/20)", "+ Nova atividade", "Filtrar por: Todas as situações" e um cartão por atividade. O cartão tem a situação, os botões compartilhar, editar e arquivar, a foto e o nome do técnico (estrela no responsável), Duração estimada, Duração real, Data/hora do agendamento e Observação ("Não atribuído" quando vazia).

### F11. OS aberta: Serviços vazia
- Círculo com ícone e 0, "Nenhum serviço adicionado.", uma frase e o botão "Adicionar serviço +" no meio da tela.

### F12. OS aberta: Comentários
- Dois botões no alto: "Comunicação interna" e "Comunicação externa". Vazio com ícone e 0, "Nenhum comentário." e uma frase.
- Embaixo, o campo "Digite aqui", "Comentar para: Colaboradores" (escolha), "Adicionar anexo" (até 10 por resposta, 2 MB cada) e "Responder".

### F13. Orçamento aberto
- Painel por cima da lista. Lápis, o nome do orçamento como título e "Atualizado em". À direita: Reabrir (o orçamento está expirado), Mais ações, Compartilhar e X.
- Abas: Geral, Itens (n), Anexos (n) e Histórico.
- "Dados do orçamento": Identificador (obrigatório, contador de 50), Nome (obrigatório, contador de 150), Situação (com ⓘ), Data de expiração (obrigatória), Modelo, Descrição (contador de 5000) e Etiquetas; o resto está cortado.
- À direita, "Dados do cliente": Cliente (obrigatório), Localização com o endereço num cartão, Moeda e Ordem de serviço (cortado).
- Expirado: os campos ficam travados e o rodapé diz que o orçamento expirou e não pode mais ser editado.

### F14. Equipamento aberto
- Gaveta "Editar equipamento" com X, mais estreita que a da OS. Abas: Geral, Campos personalizados, Anexos, Atendimento e Histórico.
- Já abre no formulário: imagem principal (selecionar, remover, até 2 MB), Cliente e Localização (obrigatórios, com X para limpar), Setor e Ambiente; o resto está cortado.
- Rodapé preso: Salvar (apagado enquanto nada muda) e, à direita, um ícone de arquivar.
- Atrás, a lista: Número de série (com ponto verde de ativo), Nome do modelo, Tipo e outras cortadas. Esta lista ainda é do desenho antigo do Field ("200 resultados por página").

### F15. Veículos (lista)
- Topo: título, "O que mudou?", Filtrar, Atualizar, Gerar QR Code e "+ Novo veículo". Sem caixa de seleção e sem Colunas.
- Colunas: Nome, Status (etiqueta "Disponível"), Placa, Tipo, Modelo, Marca, Ano, Registro, Origem, Criado em (ordena) e Editar.

### F16. Colaboradores (lista)
- Topo: título, "N de N colaboradores habilitados", "O que mudou?", Exportar Excel, Colunas, Atualizar, Filtrar e "+ Novo colaborador" (apagado quando as licenças acabam).
- Faixa vermelha acima da tabela quando 100% das licenças estão em uso.
- Colunas: Situação, Nome (com foto ou iniciais, ordena), CPF/CNPJ, E-mail (com sinal de confirmado), Geolocalização (Ativa), Admissão, Demissão, mais uma cortada e Ações (só o lápis).

### F17. Cliente aberto
- Painel por cima da lista. Lápis, nome e "Atualizado". À direita: Exportar, Arquivar e X.
- Abas: Geral, Atendimento, Modelos, Anexos (n), Campos customizados e Histórico.
- "Dados do cliente": imagem (trocar, remover, até 2 MB), Etiquetas, Nome (obrigatório, contador de 150), CPF/CNPJ e Observações; o resto está cortado.
- À direita, "Contatos (n)" com "Adicionar contato" (menu) e vazio com título e frase.

## Prints anteriores (de 03/12 a 22/12), descritos com as nossas palavras

Telas que apareciam só nos prints antigos. Mesma regra: nada de nome, número, documento ou contato.

### F18. OS aberta: Editar atividade
- Toma o lugar das abas, com a seta de voltar e o caminho "Geral › Editar atividade". O topo da OS continua.
- "Informações gerais": Situação (escolha, com a cor), Classificação, Duração estimada (em minutos), Data do agendamento (obrigatória) e Hora do agendamento, Observação da atividade (contador de 5000).
- Concluída mostra também: Data e Hora de início, Data e Hora de conclusão (obrigatórias) e Descrição da conclusão (contador de 6000). A hora que difere do esperado fica com a borda laranja e "Ajuste se necessário". Embaixo: "Visualizado em data hora".
- À direita, "Atribuição de equipe": "Responsável", com uma frase, e o cartão da pessoa (foto, nome, e-mail e botão de trocar). Depois, "Outros colaboradores (0/10)" com "Adicionar colaboradores".
- No rodapé, à direita, só "Salvar e continuar".

### F19. OS aberta: Formulários
- Esquerda: "Tipo de formulário: Todos" e "Responder"; "Buscar por nome" e Atualizar; um cartão por resposta com a situação, os pontos, o nome, Público, "Respondido por", "Respondido em", "Última edição por" e "Última edição em"; paginação embaixo ("1 - 1 de 1 itens").
- Direita: "Respostas (n)", "Visibilidade: Público" (escolha), Arquivar e Salvar (apagado enquanto nada muda). Um cartão por pergunta, numerado, com os pontos de cada opção. Tudo se edita ali mesmo.
- Pergunta de foto: miniatura com X, Legenda, "Inserir imagem" e quantas ainda cabem, com o tamanho máximo.

### F20. OS aberta: Vínculos
- "Filtrar por: Todos os vínculos" e "Adicionar vínculo". Cada vínculo é uma linha com ícone, nome e endereço.

### F21. OS aberta: Anexos
- "Lista de anexos (n/20)", lupa e "Adicionar anexo". Aviso azul com o limite: 20 anexos, documentos até 10 MB, imagens e vídeos até 50 MB.
- Quatro cartões por linha: miniatura grande, título ("Sem título" quando vazio), data e hora. A assinatura do cliente entra como um cartão. No limite, o botão fica apagado.

### F22. OS aberta: Despesas e "Adicionar despesa"
- Título "Despesas", "+ Adicionar despesa" e paginação no rodapé.
- Janela no meio da tela: Atividade, Tipo, Colaborador e Valor (obrigatórios), Observação (contador de 5000) e mais um campo cortado. Botões Cancelar e Adicionar (apagado até preencher).

### F23. OS aberta: Movimentações
- "Depósito/Inventário" (escolha) e lupa. Vazia: círculo com o 0, título e uma frase. Paginação no rodapé.

### F24. OS aberta: Histórico
- No alto, a escolha do registro ("Ordem de serviço N", com X para limpar).
- Por dia, do mais novo ao mais antigo. Cada linha: foto de quem fez, ícone da ação, frase ("Fulano alterou a ordem de serviço"), data e hora, e o botão "<>" com os dados técnicos.
- Mudança: dois quadros, Antes e Depois, com seta no meio e só os campos que mudaram. E-mail enviado mostra os destinatários.

### F25. OS aberta: Compartilhar
- Janela com dois blocos: a OS (E-mail, WhatsApp e "Link da OS" com Copiar) e o "Link de Assinatura" (E-mail, WhatsApp e Copiar).

### F26. Relatório da OS para o cliente (página pública)
- Alto: logo, nome e documento da empresa; número e tipo da OS; idiomas PT, EN e ES.
- Resumo da OS em azul; "Dados do cliente" e Localização lado a lado; Informações complementares com "Ver mais"; Descrição do serviço.
- "Informações de atendimento", por atividade: situação, observações, cartões Data, Início, Fim, Duração e colaborador com foto, e a Descrição da conclusão.
- Formulários (com "Ver mais"), soma dos serviços e produtos, Anexos com legenda e Assinatura com a data.

### F27. Orçamentos (lista)
- Topo: título, "O que mudou?", Exportar Excel, Colunas, Atualizar e "+ Novo orçamento".
- Faixa "Filtrar por:", sempre à vista e com rolagem para o lado: Situações, Moeda, Cliente, Etiquetas do cliente, Contratante, Criado por, Etiquetas do orçamento e outros cortados. Lupa na ponta direita.
- Colunas: caixa (com setinha), Identificador, Cliente (com logo; ordena), Contratante, Nome, Etiquetas, Ordem de serviço (link), outras na rolagem e Ações.
- Rodapé "Por página 25" e "1 - 17 de 17".

### F28. Clientes (lista)
- Topo: título, "O que mudou?", Importar Conta Azul, Exportar Excel, Customizados, Mapa, Colunas, Filtrar, Atualizar e "+ Novo cliente".
- Colunas: caixa, Nome (com logo ou ícone), CPF/CNPJ, Primeira visita, Última visita, Total de visitas, Média (cortada) e Ações (só o lápis). Todas ordenam.
- Rodapé "Por página 25" e "Exibindo 1-25 de N".

### F29. Equipamentos (lista)
- Desenho antigo do Field: botões só com ícone (novo, QR, exportar, filtrar e atualizar) e "Instruções".
- Colunas: Número de série (com ponto de situação), Nome do modelo, Tipo de equipamento, Cliente, Início da garantia, Fim da garantia, Status, Criado em e Ações (só o lápis). Todas ordenam.

## Lista de diferenças: decisões de 23/12 e quem corrige

A lista completa está em `docs/os-field/diferencas-field.csv` (226 linhas). Regra do Edione: operacional como o Field,
financeiro e vendas como o Conta Azul; o que o Frivo tem a mais e é útil continua.

- **20**: a lista de OS abre com as criadas nos últimos 3 meses, sem as canceladas, da mais nova para a mais antiga (decisão corrigida em 23/12). **76**: Orçamentos e vendas abre no mês atual.
- **14, 31, 61, 63, 72 e 85** ficam. **26**: territórios não entram. **92** fica (decidido no #778).
- **49**: no escritório o comprovante é opcional, e a despesa sem ele ganha a etiqueta "Sem comprovante"; no app não muda.
- **54**: uma lista só de anexos, com filtro e agrupamento por equipamento, sem a mesma foto em dois lugares.
- **90**: Número de série, Modelo e Situação entram no menu Colunas; a coluna junta continua sendo o padrão.
- **99**: QR Code no veículo, que leva ao checklist dele. **119**: ligado por padrão só para empresa nova.
- **93 e 115** (campos personalizados): ficam para depois da virada (decisão do Edione de 23/12).

Quem corrige: linhas 20 a 75 e 117 em diante, esta sessão (a 4, a sessão OS screen Field parity); 1 a 19 e 90 a 116, a sessão Fluxos; 76 a 89, a sessão Orçamentos.

### Lote F1 (linhas 20 a 24, 27, 28, 32 a 35, 53, 64 a 69, 71 e 73 a 75)

- **Lista de OS**: abre com as criadas nos últimos 3 meses, sem as canceladas, da mais nova para a mais antiga (correção do
  Edione em 23/12, pelo print dos filtros), com "Todo o período" a um clique. A busca e as filas olham todas. Número, Tipo de OS, Cliente, Localização e Status primeiro. Cada
  coluna tem a sua largura (Número 90, Tipo 190, Cliente 260, Localização 200, Status 150, Equipe 170): nenhuma encolhe nem
  some, e a tabela rola para o lado com o Número e o Editar presos nas pontas. Vale também em Atividades; Tipo e Localização ordenam; só o Número fica travado; setinha ao lado da caixa do cabeçalho.
- **Filtros**: Tipo de OS com busca e várias escolhas; sem marcador cadastrado, o filtro não aparece; com um período
  escolhido, o aviso de que as pendentes de outra data não aparecem.
- **Atividades**: busca geral (cliente, técnico, título, número); Situação e Colaborador à vista, também no celular.
- **Editar atividade**: cartão do responsável com Trocar, outros colaboradores em lista, competência só quando trava o
  salvar, cor por situação, "Ajuste se necessário" só no horário que foge do previsto e Salvar fixo no rodapé.
- **Anexos da OS**: vídeo e imagem até 50 MB, documento até 10 MB, em partes, com barra de progresso e "Tentar de novo".
  Sem o armazenamento de arquivos ligado, só até 4 MB, com aviso.

### Lote F2 (linhas 37, 40 a 45, 47 a 50, 52, 54, 55, 57, 59, 60, 118, 119 e 121)

- **Topo da OS**: Imprimir no Mais opções; o ponto ao lado da aba diz o que está pendente; no celular, o selo de garantia fica
  numa linha dele. Garantia numa linha só (as outras abrem num clique) e resumo curto: o cliente aparece logo.
- **Geral**: o aviso de chegada e o "fora do plano" ficam depois das atividades; "Em andamento" em todo lugar; no cartão da
  atividade, a foto e a estrela do responsável e os outros técnicos.
- **Vínculos**: vazio com frase e botão no meio; Adicionar vínculo escolhe Ordem de serviço ou Orçamento. Contrato e obra
  continuam sem ligação por ali: ligar muda a cobrança da OS.
- **Despesas**: no escritório o comprovante é opcional, com a etiqueta "Sem comprovante"; observação até 5.000 letras, com
  contador. No app do técnico nada muda.
- **Anexos**: uma lista só, com Todos, Fotos, Documentos e Relatórios, e "Agrupar por equipamento".
- **Comentários**: o campo largo do Field, com "Comentar para", Adicionar anexo e Responder. As mensagens continuam em balões.
- **Histórico**: foto de quem fez, ícone da ação e o registro técnico num clique, para copiar.
- **Sistema**: o tempo em andamento conta em dias depois de 24 h; empresa nova já nasce com os quadros do relatório ligados;
  o caminho no alto não mostra mais código de endereço. O esqueleto nas listas (120) ficou para a volta seguinte: no teste,
  com ele, parte dos cliques para ordenar se perdia.

### Lote F3 (linhas 122 a 150)

Comparação com os prints que chegaram em 23/12: Nova OS, filtros e colunas da OS, Linha do tempo, Mapa e Atividades do dia.

- **Nova OS**: dados da OS à esquerda e atividades à direita (no celular, uma embaixo da outra). A primeira já vem para hoje,
  na hora padrão da empresa ou na próxima meia hora, e "Deixar sem data" tira. Até 20 atividades, cada uma com quem executa,
  data, classificação, duração e observação; tudo é gravado junto com a OS. Marcadores e anexos já na abertura: os anexos sobem
  depois de a OS ser criada, com andamento e "Tentar de novo".
- **Filtros da OS**: colaborador da atividade, bairro, cidade, data do prazo, criador e abertura da solicitação; situação do
  prazo com várias escolhas; a ordem é a do Field, e os que só o Frivo tem ficam no fim.
- **Colunas da OS** (escondidas por padrão): situação da última atividade, tempo de atividade, tempo pausado e os três totais.
  Os totais só aparecem para quem vê valores.
- **Filtros salvos**: a gaveta de filtros ganha a aba Salvos, em todas as listas que usam a gaveta.
- **Atividades de um dia**: o dia à vista, com o anterior e o próximo; da primeira visita para a última; a hora com o fim, pela
  duração; coluna Descrição; filtros Identificador, Descrição e Tipo de OS.
- **Linha do tempo e Mapa**: o Otimizador de rotas no alto, já no dia da tela; no Mapa, o pino da empresa, com a legenda.
- **Ficam como estão**: toda visita com hora marcada (decisão de 17/12) e Exportar Excel em Mais ações (12/12).
- **Decididos em 23/12**: Tipo de OS obrigatório na Nova OS e etiqueta no cliente. Entraram no lote F4.

### Lote F4 (segunda volta)

- **Tipo de OS obrigatório na Nova OS** (129), com a sugestão pelo histórico do cliente. A OS que nasce sozinha (contrato, PMOC,
  chamado do portal, vistoria e obra) leva o tipo da origem. Na Frivo IA, com mais de um tipo possível, a pessoa escolhe. A OS
  antiga sem tipo abre e salva como antes. No app do colaborador, o tipo continua opcional.
- **Marcadores no cliente** (80 e 137): os mesmos da OS e do orçamento. Campo no cadastro, coluna no menu Colunas e filtro em
  Clientes, OS e Orçamentos. Substituem as etiquetas em texto livre do cadastro, que um segundo SQL leva para os marcadores. O tipo
  Cliente ou Fornecedor não muda.
- **Histórico da OS** (153): os dados técnicos do registro aparecem só para o Administrador.
- **Telas carregando** (120): uma linha fina no menu mostra que a tela pedida está abrindo, em todos os módulos.
- **Linha do tempo**: ponto verde de quem está com o app aberto (147) e o nome em até duas linhas (152).
- **Atividades de um dia**: o endereço embaixo do local (151).
- **Nova OS**: a hora inválida de uma atividade a mais aparece embaixo da data, e não embaixo da equipe.
- **Imagem de satélite no Mapa** (150): fica fora. As fontes detalhadas pedem licença paga para uso comercial, e as abertas têm
  detalhe de 10 metros, que não mostra um prédio.

### Uma OS do começo ao fim (24/12, linhas 154 a 168)

Uma OS de demonstração foi criada, agendada, atendida pelo app, conferida, faturada e aberta no relatório do cliente. Cada passo
foi comparado com os prints do Field.

| Passo | Resultado |
|---|---|
| Criar | Igual no essencial. Fechar a OS criada caía num formulário em branco (154); Nova atividade embaixo (155); falta o Acordo de atendimento (158) |
| Agendar e despachar | Data, equipe e veículo na própria Nova OS; a visita chega ao app do colaborador. Textos demais na escolha da equipe (159) |
| Acompanhar | O cartão da atividade muda sozinho para Em andamento e mostra a duração. Blocos do Frivo empurram as atividades na OS grande (161) |
| Conferir | O texto do técnico não aparecia em Editar atividade (162), e a etiqueta de formulário aparecia sem formulário (163) |
| Relatório | Completo e com o texto do técnico. No celular, os botões ocupam três linhas (167) |
| Faturar | Um clique aprova e fatura. A fatura aparecia duas vezes (166), e a faixa de garantia continuava depois (165) |

Decisão de negócio anotada: no Field, a atividade pode nascer sem responsável; no Frivo, a equipe ou o colaborador é obrigatório (157).

### Depois do Pacote W (24/12, linhas 169 a 177)

O que o Pacote W trouxe foi comparado com o Field em OS, equipamentos, colaboradores, veículos e contratos. As nove diferenças
estão corrigidas no #1772.

### As telas que faltavam (24/12, linhas 178 a 208)

Comparadas com sete prints do Field, só no computador. Os prints não entram no repositório.

| Tela | Linhas | Resultado |
|---|---|---|
| Atividades do dia | 178 a 185 | Era só o resumo do dia. Virou a lista do Field, com filtros, seleção e a OS por cima da lista |
| Solicitações | 186 a 195 | Não existia no menu. Virou tela própria, com aceitar, recusar e o motivo da recusa |
| Recorrências | 196 | Não existe no Frivo. Decisão de negócio; a recomendação é fazer depois da virada |
| Mapa | 197 a 200 | Já seguia o Field; o zoom foi para baixo, à direita |
| Reembolsos | 201 a 203 | É Despesas de campo, no financeiro. Ganhou o filtro A pagar e Pago |
| Clientes | 204 a 208 | A lista segue o Conta Azul por decisão de 23/12. O X do cliente aberto no celular já está certo pelo Pacote X |

### Relatórios operacionais (24/12, linhas 209 a 226)

A página já existia, com as onze abas do Field na mesma ordem e a de Climatização. O acesso por perfil já estava certo:
quem não vê valor não vê Despesas nem Orçamentos. A comparação usou quatro prints, só no computador.

| Aba | O que já tinha | O que faltava |
|---|---|---|
| Todas | Período, Exportar PDF e Excel, quadros que abrem a lista | Filtros à vista e várias escolhas (209 e 210) |
| Atividades e Ordens de serviço | Os quadros, os gráficos e as listas | Cor e período em cada número (212 e 213) |
| Colaboradores | Horas, atividades e avaliação de cada um | OS atendidas (214) |
| Prazos | Os três prazos, os motivos e o PDF do cliente | Localização, gráfico da situação e vazio em uma linha (211 e 215 a 217) |
| Veículos e viagens | Uso, tempo, quilometragem e a lista das viagens | Lista do km, Exportar à vista e filtros (218 a 220) |
| Despesas e Formulários | Totais, tipos, perguntas e respostas | Dois números sem lista (222 e 223) |
| Avaliações, Orçamentos, Pontuação e Mapa de calor | Todo número com a lista | Nada até chegar o print (224) |

Na conferência apareceu uma falha antiga nos filtros de várias escolhas das listas, como a de OS: marcar duas opções seguidas
guarda só a segunda (226). A peça é comum a todas as listas e está com outra sessão.

### Quem acompanha a operação o dia todo (24/12, linhas 262 a 284)

Dia de demonstração com 14 técnicos e 50 atividades. Em quanto tempo cada tela mostra o que mudou no celular:

| Tela | Antes | Agora |
|---|---|---|
| Início e Operação do dia | só ao recarregar | 30 segundos (#2107) |
| Linha do tempo e Agenda | 20 segundos | 20 segundos |
| Mapa, Atividades do dia, Atividades e Ordens de serviço | 60 segundos | 60 segundos |
| Sino | 2 minutos | 60 segundos (#2109) |
| OS aberta | só ao recarregar | 20 segundos (#2179); ao gravar, confere o que outra pessoa mudou |

O tempo começa quando o celular envia: sem internet, o registro espera a conexão voltar.

### O dia que deu errado (24/12, linhas 285 a 296)

Oito casos no dia de demonstração, com 14 técnicos e 50 atividades. Os toques partem da lista, da OS ou do veículo já aberto;
onde não havia caminho pronto, contam pelo mais curto. O tempo é estimativa: 3 segundos por toque e 2 por tela que abre.

| Caso | Como era | O que faltava | Agora |
|---|---|---|---|
| Técnico faltou, 5 visitas | 30 toques, 1min40, sem saber quem estava livre | Quem está livre e perto, visita por visita | 4 toques, 15 s (#2180) |
| Veículo quebrou, 4 visitas | 24 toques, 1min20 | A lista das visitas do veículo e a troca de uma vez | 2 toques, 8 s (#2181) |
| Cliente cancelou em cima da hora | 9 toques, 35 s, sem sugestão | Quem cabe no horário e perto | 2 toques, 8 s (#2183) |
| Emergência que fura a fila | 8 toques, 28 s, com a sugestão de quem atendeu por último | Quem está livre agora | 7 toques, 25 s, com a pessoa certa (#2178) |
| Chuva, 3 externas | 8 toques, 28 s, procurando o dia útil | O próximo dia útil e o motivo no aviso | 7 toques, 23 s (#2180) |
| Visita que estourou, 2 seguintes | 4 toques, 16 s, com a conta de cabeça | O atraso em cadeia | 2 toques, 8 s (#2182) |
| Técnico assume a visita do colega | 2 toques no escritório; no app, não existe | Assumir pelo app | Enviado à sessão do app |
| Cliente diz que ninguém foi | 5 toques em 4 telas, 25 s, mais a resposta escrita à mão | Hora, lugar e fotos juntos | 2 toques, 8 s (#2185) |

Em todos, o aviso ao cliente é uma escolha à vista. Vem desmarcado quando só muda a pessoa e marcado quando muda a hora;
no encaixe vem desmarcado, porque a visita se confirma antes por telefone.


## Falta print

O que ainda não apareceu em nenhum print do Field. A comparação dessas telas usa só o padrão geral e fica para a volta
seguinte.

1. **Nova OS**: o formulário chegou; falta o que aparece depois de salvar, ao trocar o cliente no meio e em um tipo de OS com formulário obrigatório. No celular, falta também o Mapa e o relatório do cliente (164 e 167).
2. **Nova atividade** dentro da OS, e Editar atividade ainda Agendada (só há o da Concluída). Chegou em 23/12. Falta o que acontece ao sair com alterações e ao apagar a data.
3. **OS, gaveta Filtros**: rolar até o fim (só aparecem os três primeiros). Chegou em 23/12.
4. **Menu Colunas** até o fim: o da OS chegou em 23/12; faltam Atividades, Orçamentos e Clientes.
5. **Atividades, gaveta Filtros**: inteira.
6. **OS, seleção em lote**: marcar duas linhas e abrir a setinha ao lado da caixa do cabeçalho (em OS, Atividades e Orçamentos).
7. **OS, botão com ícone de planilha** da lista: o que abre. Chegou em 23/12.
8. **OS, abas Produtos e Serviços com itens**, e a janela de adicionar. Orçamentos da OS com um orçamento.
9. **OS, abrir um anexo e "Adicionar anexo"**; "Adicionar vínculo"; "Responder" formulário.
10. **Orçamento aberto**: abas Itens, Anexos e Histórico; o de situação Pendente (editável); Mais ações aberto; Novo orçamento.
11. **Equipamento**: a lista e o equipamento aberto chegaram em 24/12. Faltam as abas Campos personalizados, Atendimento e Histórico, e Novo equipamento.
12. **Veículo e Colaborador abertos** e os dois formulários de cadastro. Filtros das duas listas.
13. **Equipes**: a lista e a equipe aberta.
14. **Localizações** (menu Clientes): a lista e um local aberto chegaram em 24/12; falta a gaveta Filtros. O Histórico de viagens chegou em 24/12, sem viagens na lista.
15. **Cliente**: o resto da aba Geral, abas Atendimento, Modelos, Anexos, Campos customizados e Histórico.
16. **Mapa**, **Linha do tempo** e **Atividades do dia**. Chegou em 23/12.
17. **Central de notificações** e uma notificação aberta.
18. **Relatórios**: as onze abas chegaram em 24/12. Falta o que abre ao clicar em um número, em qualquer uma delas.
19. **OS, quando dá errado**: concluir com formulário obrigatório sem resposta, trocar o tipo com formulário respondido, excluir uma atividade com fotos, reabrir, cancelar com material reservado e duas pessoas editando a mesma OS.
20. **Telas com erro e carregando**: qualquer uma (sem internet, por exemplo).
21. **Nome da coluna** de situação na lista de OS (Status ou Situação) e os avisos que aparecem depois de salvar.
22. **No celular (390)**: a lista de OS, a OS aberta e as Atividades abertas no navegador do telefone.
23. **Mapa**: o que abre em Opções, na barra do dia.
24. **Solicitações**: a solicitação aberta, a visão Quadro, Gerenciar, Insights e as ações ao marcar várias.
25. **Recorrências**: o formulário de Nova recorrência e os filtros.
26. **Atividades do dia**: a gaveta de filtros até o fim, e o alto da lista sem a gaveta por cima.
27. **Reembolsos**: um reembolso a pagar aberto e a aba Histórico de pagamentos com itens.
28. **Histórico de viagens**: a gaveta de filtros e a lista com viagens.
29. **Início**: o que muda com a tela aberta, um técnico sem sinal e a pesquisa por telefone, endereço e série.
30. **O dia que deu errado**: trocar o técnico de várias atividades, remarcar várias, trocar o veículo, abrir uma OS de emergência e a atividade que passou do horário na Linha do tempo.
