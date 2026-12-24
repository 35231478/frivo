# Operações › Linha do tempo

Tela nova, no padrão da Linha do tempo do Field Control, no menu Operações entre a Agenda e o Mapa. A Agenda
(`/calendario`) não mudou.

## O que a tela mostra

- **Uma linha por técnico** de campo ativo, com a foto. Quem não tem atividade no dia também aparece. Quem tem
  atividade no dia e não é de campo (ou foi inativado depois) também entra, para nada sumir.
- **Linha "Sem técnico"** no topo, só quando há atividade do dia sem ninguém para executar.
- **As horas no eixo**: das 6h às 18h, crescendo para caber toda atividade e o horário atual. A linha vermelha é o
  agora (só no dia de hoje).
- **Cada atividade é uma barra** com o nome do cliente (o fantasia, quando há), na cor da situação. Não começou: do
  horário agendado até mais a duração (sem duração, 60 min). Começou: do início real até a conclusão, ou até agora se
  ainda corre.
- **Barra cinza do deslocamento**: do "A caminho" até o "Cheguei" (ou o início). Ainda a caminho: vai até agora.
- **Visita sem horário** (o meio-dia do cronograma do PMOC e da obra): fica como etiqueta embaixo do nome do técnico.
  Arrastada para a grade, ganha o horário.
- Barras que se cruzam na mesma linha descem para uma faixa a mais. Nenhuma fica escondida.

## As situações (as mesmas cores do Mapa)

`lib/operacao/situacao.ts`. Todas as cores vêm dos tokens (`lib/ui/tokens.ts`); nenhuma cor nova.

| Situação | Quando | Cor |
|---|---|---|
| Pendente | Sem responsável e sem equipe | Claro, contorno pontilhado na cor da marca |
| Agendada | Com quem execute, ainda não começou | Petróleo (`acento`) |
| Em deslocamento | "A caminho" hoje, sem "Cheguei" | Índigo (`deslocamento`) |
| Em andamento | Começou e não terminou | Âmbar (`atencao`) |
| Impedida | Em andamento com pausa de impedimento aberta (o intervalo de almoço não conta) | Rosa (`corDado.rosa`) |
| Concluída | | Verde (`ok`) |
| Cancelada | Atividade cancelada ou OS inativada | Cinza (`previsto`), texto riscado |

## Ferramentas

| Botão | O que faz |
|---|---|
| ‹ data › e Hoje | Troca o dia (fica no endereço: `?dia=AAAA-MM-DD`) |
| Zoom − 1 + | 1 = o dia cabe na tela; 2 a 4 alargam e a grade rola de lado. Lembrado neste navegador |
| Filtros | Técnico, Equipe (membro ou líder), Tipo de OS, Situação. Filtro na tela, sem buscar de novo |
| Atualizar | Busca o dia de novo |
| Nova OS | Abre a Nova OS com o dia (8h). O + na linha de um técnico também traz o técnico |
| Permitir arrastar atividades | Liga e desliga o arrastar. Só aparece para quem tem Ordens › Editar |
| Aplicar horário ao arrastar atividades sem hora marcada | Ligada (padrão): a atividade sem hora ganha a hora de onde é solta. Desligada: só troca de linha e segue sem hora. Fica no navegador |
| Pesquisar colaborador | Deixa só as linhas de quem tem o nome procurado, sem diferença de acento |
| Atualizar periodicamente | Vem ligada. A cada 20 s pergunta se o dia mudou e só então busca de novo, com a aba visível |
| Ausentes com visita no dia | Quem está de férias, afastado ou não trabalha no dia (cadastro do colaborador) e tem visita |
| Triângulo na barra | O deslocamento estimado (linha reta, a mesma conta da sugestão de horário) não cabe no intervalo desde a visita anterior |

Clicar numa barra abre a OS.

## Arrastar para reagendar

Arrastar a barra para outro horário (de 15 em 15 min) e/ou para a linha de outro técnico abre a confirmação:
de quem e que horas, para quem e que horas, e o conflito de horário, se houver. Só move depois de confirmar.

As travas e regras são as da Agenda, reaproveitadas (`POST /api/linha-do-tempo/mover`):

- **Permissão** Ordens › Editar (sem ela, 403 e a tela nem deixa arrastar). O painel do técnico não reagenda.
- **"Ver só os próprios"** e outra empresa: 404.
- **OS concluída ou cancelada** não move, com a mesma mensagem da Agenda. **Atividade já começada** também não.
- **Competência**: o técnico novo precisa ser ativo e ter competência no tipo de OS da atividade. É a mesma regra de
  quem edita a atividade (`lib/atividade-tecnicos.ts › resolverTecnicos`).
- **Conflito**: o horário novo cruza outra visita com hora marcada de quem vai executar (início até início mais a
  duração, sem duração 60 min; encostar não é conflito; a visita sem horário e a cancelada não contam). A consulta é
  a da sugestão de horário da gaveta da Agenda (`visitasDosTecnicosNoDia`, extraída de `lib/calendario/sugestao-server.ts`).
  O servidor responde 409 com a lista e só move com "Mover mesmo assim".
- **Troca de técnico**: só quem estava na linha de origem sai. Os demais da equipe ficam. Se ele era o responsável, o
  novo vira o responsável. Da linha "Sem técnico", o novo passa a ser o único.
- **Depois de mover**, o mesmo da Agenda (`lib/os/reagendar-server.ts`, que o PATCH da Agenda passou a usar): a data
  prevista da OS acompanha as visitas, os técnicos recebem o push "OS reagendada", o histórico diz para onde foi (e de
  quem para quem, e o conflito confirmado) e o status da OS é recalculado.

## Quem vê

- A mesma permissão e o mesmo módulo da Agenda (Agenda › Visualizar). Multiempresa e "Ver só os próprios" na consulta
  (`lib/operacao/atividades-do-dia-server.ts`), as mesmas regras da Agenda: a solicitação de cliente ainda pendente não
  entra.
- Gestão no computador (pensada para 1366). No celular a tela não quebra: a grade rola de lado.

## Banco

Nada novo. Sem SQL.

## Testes

- `linha-do-tempo-regras` (22): situação, barra, deslocamento, eixo, faixas, conflito, troca de técnico.
- `linha-do-tempo-pg` (13, PostgreSQL real): a consulta do dia, as linhas, e o mover com cada trava.
- `linha-do-tempo-ui` (8): a tela num DOM de verdade, o menu e a permissão.
