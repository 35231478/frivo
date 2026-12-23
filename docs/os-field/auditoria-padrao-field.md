# Auditoria de padrão Field Control no operacional

Pedido do Edione em 22/12/2026: achar o que já foi feito diferente do Field no operacional e corrigir. A referência são
os 20 prints do Field que ele mandou. Os prints do Field **não entram no repositório nem em PR** (dados reais e tela
de outra empresa). Aqui o Field é descrito com as nossas palavras, sem nomes, números, valores nem marca. Os prints do
Frivo são do banco de demonstração (Polar Climatização), em 1440 e 390, e ficam em `prints/auditoria/`.

Exceções do Edione: a Agenda fica como está. Contratos, estoque, compras e financeiro seguem o Conta Azul. O que só o
Frivo tem (climatização, PMOC, QR) continua, encaixado no desenho. Nada de cor, logo ou marca do Field.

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
