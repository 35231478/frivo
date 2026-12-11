# Operacional: o que cada clique faz (Atividades, Calendário, Orçamentos)

A continuação de `cliques.md` (a OS aberta) para as outras telas do operacional, na ordem do pedido do Edione:
Atividades (op01, op02), Calendário (op03) e Orçamentos (op04 a op06). A regra é a mesma: copiar o desenho não basta,
cada botão funciona de verdade e nenhum fica sem ação. O Field vem descrito com palavras nossas; os prints dele não
entram no repositório.

"Ligado" quer dizer conferido de ponta a ponta no navegador (o roteiro dos prints) e nos testes citados.

## Atividades (parte 17)

O Field tem uma lista de atividades separada da lista de OS: uma linha por atividade, com Identificador, Data do
agendamento, Cliente, Localização e Editar. O Frivo não tinha essa tela (o endereço dava "Página não encontrada").
Agora tem: **Operações › Atividades**, logo abaixo de Ordens de serviço, em `/atividades`.

Testes: `tests/unit/atividades-lista-field.test.ts`.

### Entrar, sair e voltar

| Ação | O que acontece | Situação |
|---|---|---|
| Menu Operações › Atividades | Abre a lista. Aparece para quem tem OS › Visualizar. Quem não tem e digita o endereço vai para "Sem permissão". | Ligado |
| Editar (o lápis da linha) | Abre a OS por cima da lista, no mesmo painel da lista de OS. A lista fica montada por baixo, com filtros, página, rolagem e a linha marcada. | Ligado |
| X do painel, ou Esc | Volta para a lista exatamente como estava (os filtros e o "Ver hoje" continuam). | Ligado |
| Voltar do navegador com a OS aberta | Fecha o painel e mostra a lista. | Ligado |
| Link direto de uma OS (WhatsApp, e-mail) | Abre a OS no painel de sempre, com a lista de OS por baixo (o X leva à lista de OS). | Como antes |
| Recarregar a lista | Abre com os mesmos filtros (estão no endereço). | Ligado |

### O alto da lista

| Botão | O que faz | Situação |
|---|---|---|
| Ver hoje | Mostra só as atividades agendadas para hoje (o dia de Brasília). Ligado, fica destacado; outro clique volta a mostrar todas. Tira o período escolhido no filtro, para não somar dois recortes. | Ligado |
| Exportar | Baixa a planilha (CSV, abre no Excel) com as linhas da tela: os mesmos filtros e a mesma ordem, até 5000 linhas. Colunas: Identificador, Data do agendamento, Cliente, Localização, Endereço, Atividade, Tipo de OS, Situação, Colaborador, Arquivada. | Ligado |
| Otimizador | Abre a gaveta "Otimizador de rotas" (abaixo). | Ligado |
| Colunas | Liga e desliga colunas, muda a ordem e a largura. Fica guardado por pessoa. | Ligado |
| Filtrar | Abre a gaveta de filtros: Identificador, Cliente, Colaborador, Situação, Data do agendamento (de/até) e Arquivadas. Cada filtro vale na hora; tem estrela de favorito e "Limpar filtros". | Ligado |
| Atualizar | Carrega de novo a lista (o que a equipe mudou agora), sem perder filtros nem página. | Ligado |
| Nova OS | Abre a Nova OS. Aparece para quem tem OS › Criar. | Ligado |

### A tabela

| Ação | O que faz | Situação |
|---|---|---|
| Clicar na linha | Só marca a linha (fica destacada). Outro clique desmarca. Não abre a OS: igual ao Field. | Ligado |
| Editar | Abre a OS por cima da lista (ver acima). Ctrl/⌘ + clique abre em outra aba. | Ligado |
| Cabeçalho Identificador, Data do agendamento ou Cliente | Ordena; outro clique inverte. Sem escolha, o agendamento mais novo fica em cima, e as sem agendamento vão para o fim. | Ligado |
| Paginação e itens por página | Como nas outras listas. | Ligado |
| Celular | A tabela vira cartões: o toque marca, o lápis abre a OS. | Ligado |

A "Data do agendamento" vem no relógio de Brasília (dd/mm/aaaa hh:mm). A visita gravada sem horário (o cronograma do
PMOC, as visitas da obra) mostra só o dia, com "(sem horário)": o meio-dia guardado não é hora de verdade.

**Só o Frivo:** as colunas Atividade, Tipo de OS, Situação, Colaborador e Endereço existem, mas começam escondidas
(o Field mostra só as quatro dele). Ligam em Colunas. O "Ver só os próprios" de OS vale na lista, na planilha e no
Otimizador.

### Otimizador de rotas

| Ação | O que faz | Situação |
|---|---|---|
| Dia | O dia da rota (começa em hoje). | Ligado |
| Colaborador | Mostra só a rota de uma pessoa (Todos, sem escolha). | Ligado |
| A rota de cada colaborador | As visitas do dia ainda por fazer (agendadas ou em andamento, não arquivadas). A primeira do dia fica onde está, porque é onde o colaborador começa. As outras vão na ordem que anda menos, em linha reta (vizinho mais próximo e depois 2-opt). Mostra os km de hoje, os km da sugerida e a economia. As paradas que mudaram de lugar levam a marca "mudou". | Ligado |
| Identificador da parada | Abre a OS (fecha a gaveta). | Ligado |
| Abrir a rota sugerida no Google Maps | Abre a rota com as ruas de verdade, na ordem sugerida, em outra aba. | Ligado |
| Visita sem posição | O local de atendimento sem latitude e longitude fica fora da conta. Aparece à parte, para o escritório completar o cadastro. | Ligado |

O Otimizador só sugere: os horários das visitas não mudam por ele. Reagendar continua sendo pelo Calendário ou pela
OS, que avisam o técnico e gravam o histórico.

## Calendário (op03)

Fora da paridade por decisão do dono do produto (11/12): ele prefere o Calendário do Frivo ao do Field. O desenho e o
comportamento ficam como estão. Só se corrige botão sem ação ou bug, sem redesenhar.

## Orçamentos (op04 a op06)

A fazer (depois do Calendário).
