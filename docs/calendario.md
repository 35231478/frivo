# Calendário (`/calendario`)

Como a tela está montada e de onde vêm as OS que aparecem nela.

## As OS dos contratos nascem sozinhas

O botão "Gerar OS recorrentes do mês" não existe mais. As OS de contrato recorrente são criadas em
dois momentos, sem ninguém clicar:

| Quando | O que gera | Onde |
|---|---|---|
| Ao salvar o contrato (criar ou editar) | as 12 próximas ocorrências, dentro da vigência | `POST/PUT /api/contratos` → `lib/recorrencia-server.ts` |
| Todo dia, na rotina da manhã | as ocorrências que entraram na janela das 12 à frente | `/api/cron/faturar-contratos` → `rolarHorizonteDeOsRecorrentes()` |

Regras da rotina diária (horizonte rolante):

- Vale para contrato **ATIVO** com recorrência — a do contrato **ou** a de algum local. (O botão antigo
  só cobria a recorrência do contrato; a por local parava na 12ª OS.)
- Não repete ocorrência. OS cancelada continua contando como gerada: a rotina não a recria.
- A conferência "já existe?" é feita dentro da transação do número da OS, sob a trava do contador da
  empresa: a rotina e alguém salvando o contrato no mesmo instante não criam a mesma OS duas vezes.
- A OS e o histórico exigem um usuário. A rotina assina com quem gerou a última OS recorrente do
  contrato; se o contrato ainda não tem nenhuma, com o administrador ativo mais antigo da empresa. Empresa
  sem administrador ativo não gera (a resposta do cron conta em `semAutor`).
- Roda **depois** do faturamento e isolada dele: uma falha aqui não atrasa nem derruba o faturamento.
- O histórico da OS diz de onde ela veio: "Gerada automaticamente pela rotina diária do contrato …".

A resposta do cron ganhou `osRecorrentes: { contratos, os, falhas, semAutor }`.

## A tela

Um cartão só, colado no topo, para a grade ficar com a altura da tela:

```
[📅 Calendário ⓘ]  [‹][›] Novembro 2026 [Hoje]                      [📆] [↻] [Dia | Semana | Mês]
[Cliente][Tipo de OS][Número da OS][Localização / unidade][Técnico][Equipe][Mais filtros ⌄]   18 ordens de serviço
┌ DOM ┬ SEG ┬ …
```

- **Filtros**: 8 (Cliente, Tipo de OS, Número da OS, Localização/unidade, Técnico, Equipe e, em
  "Mais filtros", Status e Prioridade). O campo vazio mostra o próprio nome (vazio = todos) e cada um
  tem `aria-label`. No celular a faixa começa recolhida atrás do botão "Filtros"; quem chega com
  filtro na URL já a vê aberta. Filtrando, o resumo ("10 de 18", "1 filtro ativo", "Limpar filtros")
  desce para uma linha própria.
- **Atualizar** (`components/calendario/atualizar-calendario.tsx`): busca de novo as OS do período
  (`router.refresh()`), mantendo mês, visão e filtros. Enquanto busca, o ícone gira, o botão fica
  ocupado (`aria-busy`) e não aceita outro clique. A mudança de outra pessoa entra sozinha (ver "Dois despachantes").
- **Cada visita tem o seu cartão.** A OS com duas visitas no dia (manhã e tarde, duas equipes) aparece duas vezes e conta
  uma vez no total. Antes só a primeira aparecia.
- **Feriado nacional** com o nome no dia (`nomeDoFeriado`, `lib/dias-uteis.ts`): no quadro, na lista e na visão Dia.
- **Ir para a data** (📆): vai direto a um dia, na visão aberta e com os filtros.
- A semana do fim que só tem dias do mês seguinte não ocupa uma linha.

## O status no cartão da OS

A cor é **acento, não fundo**. O cartão é neutro (cinza levíssimo sobre o branco do dia, um tom acima
no hover), sem contorno e sem sombra; só uma **barra fina (3 px) à esquerda** leva a cor do status.

### O que cada cor significa

Cinco cores, uma por grupo de status, todas dos tokens da identidade (`lib/ui/tokens.ts`). Nunca cor
por técnico nem por tipo de OS.

| Cor | Token | Significa | Status que entram |
|---|---|---|---|
| Petróleo | `acento` | **Aberta / agendada** — ainda vai acontecer | Aberta, Aguardando atendimento, Agendada |
| Índigo | `deslocamento` | **Em deslocamento** — o técnico tocou "A caminho" hoje e ainda não chegou (derivado dos avisos, `docs/atividade-em-deslocamento.md`); vence o status da OS, perde para a atrasada | qualquer OS com alguma atividade do dia em deslocamento |
| Âmbar | `atencao` | **Em andamento** — começou e não terminou | Em andamento, Pausada, Aguardando peça |
| Verde | `ok` | **Concluída** | Concluída |
| Vermelho | `atrasado` | **Atrasada** — prazo vencido e não finalizada; vence o status | qualquer um dos de cima, com o prazo vencido |

OS cancelada não aparece no calendário (se aparecesse, a barra seria cinza, `previsto`).

"Prazo vencido" é o **prazo de execução** da OS — o próprio ou, sem ele, o dia previsto —, pela regra
única de `lib/os/prazo-execucao.ts` (a mesma do Dashboard e do sino). A OS fica **posicionada** pela
data prevista (agenda) e **atrasa** pelo prazo: são coisas diferentes. Ver `docs/prazos-da-os.md`.

O atrasado precisa continuar óbvio: além da barra vermelha, a **hora** dele também fica vermelha. Nos
outros a hora é o texto normal.

Como era antes deste desenho: as mesmas 4 cores por status, mas pintando o cartão inteiro (fundo +
contorno), e a sigla do técnico num círculo com um de três tons escolhido pelo nome — era isso que dava
o efeito de mosaico.

### O que vai dentro do cartão

```
▍ 09:00  Hospital Santa Clara …        ⚠ ↻  AD
│ └hora  └cliente (o que sobra)        │ │  └ sigla do técnico: pequena, cinza
└ barra do status                      │ └ OS recorrente
                                       └ prioridade alta ou urgente
```

- **Hora** em destaque (semibold). **Cliente** no texto normal, com a largura que sobra.
- **Sigla do técnico** discreta: 9 px, cinza, sem círculo e sem cor. Atividade com equipe mostra `AD+2`;
  sem técnico, `—`. O nome completo está no `title` e no balão.
- **Ícones** só quando valem, sempre em tom neutro: alerta na prioridade alta/urgente, recorrência na OS
  recorrente. O cadeado da OS concluída saiu do cartão (a barra verde já diz; o aviso "não é possível
  reagendar" continua ao passar o mouse).
- O status vai também em texto para o leitor de tela (`sr-only`).

O cartão tem **corpo**: fundo um tom acima do branco do dia e um fio neutro em volta. Antes era um
fundo quase branco sem contorno (1,06:1 contra o dia) e, na grade cheia, cada OS se dissolvia — só a
barra fina aparecia. O fio e o fundo são neutros: nenhuma cor nova entrou, e a cor continua só na
barra, que passou de 3px para 4px (um passo de presença, não uma faixa colorida).

Contraste conferido em teste (`tests/unit/calendario-melhorias-ui.test.ts`): nome, hora e sigla sobre o
fundo do cartão ≥ 4.5:1 (WCAG AA); a barra sobre o cartão e sobre o branco do dia ≥ 3:1.

No celular cada dia mostra quantas OS tem (número em tom neutro) e um ponto por status presente.

A barra à esquerda é uma **exceção registrada** à regra "sem borda colorida à esquerda"
(`docs/design-system.md`): vale só para o evento do calendário.

O app interno tem só o tema claro hoje. As cores são classes dos tokens, sem hexadecimal solto: um
tema escuro, quando existir, troca os tokens e precisa repetir a conferência de contraste.

## Hoje

O círculo do dia atual pulsa de leve (`.anim-hoje-pulso`, um anel que se abre e some). Em
`prefers-reduced-motion: reduce` o pulso é desligado e o círculo continua.

## A visão Dia: uma coluna por equipe

`components/calendario/calendario-dia.tsx`, com as contas puras em `lib/calendario/dia.ts`.

- Toda equipe ativa tem coluna, com ou sem visita, e o cabeçalho diz a carga ("5 visitas · 6h" ou "Livre"). A visita sem
  equipe fica na coluna da equipe do responsável; sem nenhuma, em "Sem equipe".
- O cartão tem a altura da duração (60 min quando a visita não tem). A visita sem horário fica na faixa de cima.
- **Arrastar** muda a hora (de 15 em 15 min) e a equipe: saem os membros da equipe de origem, entram os aptos da nova, com o
  líder como responsável e o veículo dela. Quem foi acrescentado à mão continua. Equipe sem ninguém apto é recusada.
- **Puxar a borda de baixo** muda a duração.
- **Clicar num horário livre** ou no "+" da coluna abre a Nova OS com o dia, a hora e a equipe (o encaixe de emergência). A
  Nova OS avisa o choque de horário antes de salvar, sem impedir.
- No celular, a visão é a lista do dia por hora; tocar abre a OS, onde se muda o dia e a hora.

## Dois despachantes

- O arrastar manda o que o cartão mostrava (`naTela`). Se a visita já mudou, a resposta é 409 `MUDOU`: a tela avisa, busca
  de novo e nada se perde.
- Conferir o choque de horário e gravar acontecem na mesma transação, com a visita e o dia de cada executor travados
  (`travarVisitaNoDia`, `lib/despacho/mover-server.ts`). Vale para o Dia, a Semana, o Mês, a Linha do tempo e a lista.
- A cada 20 s, com a tela à vista, a Agenda pergunta a versão do período (`/api/calendario/versao`) e só busca as OS quando
  ela mudou. Com um cartão na mão ou uma pergunta aberta, espera.

## Navegação: as setas andam no período da visão

As setas `‹ ›` levam ao período **da visão que está na tela**, não sempre ao mês:

| Visão | O que as setas fazem | O que o cabeçalho escreve |
|---|---|---|
| Dia | dia a dia, virando mês e ano | `Segunda-feira, 28 de dezembro de 2026` |
| Mês | mês a mês, virando o ano | `Novembro 2026` |
| Semana | semana a semana (sete dias), virando mês e ano | `15 – 21 de novembro de 2026` |

Na Semana o nome do mês sozinho mentiria quando a semana atravessa o mês, então vai o intervalo:
`29 de novembro – 5 de dezembro de 2026`, e, virando o ano, os dois anos.

"Hoje" volta ao período atual nas duas visões (ele grava mês, ano e dia).

O cálculo é puro, em `passoDoPeriodo` e `rotuloDoPeriodo` (`lib/calendario/grid.ts`), com teste.
Antes desta leva as duas setas somavam um MÊS mesmo na visão Semana — não havia como ir para a
semana seguinte.

## Os filtros

A página carrega TODAS as OS do período e os filtros rodam no navegador **esmaecendo** o que não
corresponde, em vez de sumir com o cartão: quem filtra por um técnico continua vendo que o dia 12
está cheio de outra coisa. O predicado é puro e mora em `lib/calendario/filtros.ts`, com um teste
por filtro e um da combinação (`tests/unit/calendario-filtros.test.ts`).

| Filtro | Olha para | Observação |
|---|---|---|
| Cliente | o cliente da OS | |
| Tipo de OS | o tipo da **atividade** agendada | a OS em si não tem tipo: uma OS que está no calendário pela data prevista, sem atividade no período, não casa com tipo nenhum. É a regra, não um defeito |
| Número da OS | trecho do número | sem caixa, sem espaço sobrando |
| Localização / unidade | o **id** da unidade da OS | seletor do cadastro (`Unidade`), não texto digitado |
| Técnico | o responsável **ou** qualquer membro da equipe da atividade | |
| Equipe | as equipes da visita; sem equipe, a do responsável | na visão Dia, deixa só a coluna dela |
| Status, Prioridade | os da OS | vazio = todos |

Vários filtros juntos são **E**; vários valores do mesmo filtro são **OU**. A pílula "N filtros
ativos" conta um por filtro em uso, não um por valor marcado.

### Localização / unidade

O campo é um seletor das unidades cadastradas, não um campo de digitar (antes, quem não lembrasse a
grafia exata não achava nada, e não dava para saber o que existe):

- com um cliente escolhido, oferece as unidades **dele**;
- sem cliente, oferece todas com o nome do cliente ao lado (duas empresas têm uma "Matriz");
- cliente sem unidade cadastrada: o campo sai e fica a explicação no lugar;
- trocar de cliente limpa uma unidade que era de outro (senão o filtro ficaria com um par
  impossível e a grade inteira esmaeceria sem explicação).

Link antigo com `?unidade=Matriz` (o nome digitado, de antes desta leva) continua valendo: é
traduzido para o id do cadastro na leitura, e o parâmetro velho sai da URL.

## Clicar na OS abre a gaveta "Editar OS"

Clicar num cartão (ou numa linha da lista do dia, no celular) abre **a mesma gaveta "Editar OS" da
central da OS** (`components/os/central/editar-os.tsx`) por cima do calendário — não há gaveta nova.
Até esta leva o clique navegava para a página da OS; a página inteira continua a um clique, no
rodapé da gaveta ("Abrir a OS").

O que a gaveta edita: responsável, data prevista, prazo para finalizar, prioridade, descrição e
observações (o `PUT /api/ordens/[id]` de sempre) — e, **quando o cartão vem de uma atividade
agendada**, o "Agendamento desta visita": dia e hora daquela atividade, salvos pelo **mesmo
`PATCH /api/ordens/[id]` que o arrastar usa**, que ganhou um `hora` opcional ("HH:mm", relógio de
Brasília). Sem `hora` o PATCH continua como era (o arrastar não manda hora). Técnico e equipe não
entram: têm tela própria (aba Atividades da OS).

Ao salvar, o cartão se move na tela na hora (o mesmo passo otimista do arrastar) e a página é
recarregada por baixo, para o status e a cor acompanharem. Se o servidor recusar a visita, a gaveta
fica aberta com o motivo e o cartão não sai do lugar.

**Leitura, não porta fechada.** A gaveta abre travada (campos desabilitados, sem Salvar, o motivo
no alto) para:

- quem não tem "Ordens de serviço › editar";
- OS inativada (aponta o "Reabrir" da página da OS);
- registro fechado — assinado pelo cliente, faturado ou com nota. O motivo vem do servidor: o
  `GET /api/ordens/[id]` passou a devolver `trava` (a mesma regra da central, `lib/os/trava-edicao-server.ts`).

No celular a gaveta é tela cheia. `Esc` fecha. Testes: `tests/unit/calendario-gaveta-ui.test.ts`
(telas) e `tests/unit/calendario-gaveta-pg.test.ts` (o PATCH com hora e a trava, contra PostgreSQL).

## Solicitações abrindo sozinhas

Um chamado de cliente novo (portal ou QR Code) cai em "Solicitações" e quem está com o Calendário
aberto **e ocioso** vê o painel abrir sozinho — sem roubar o foco (`Esc` fecha como sempre). Nunca
interrompe quem está no meio de uma tarefa.

**Como fica sabendo.** `GET /api/solicitacoes/contador` devolve só `{ total, maisRecenteEm }` (um
count e um max; a lista inteira continua em `/api/solicitacoes`, que só roda quando a gaveta abre).
O Calendário consulta a cada **60s, só com a aba visível**; aba em segundo plano não consulta e, ao
voltar, confere na hora. Nenhuma outra tela paga por isso. A bolha da aba "Solicitações" acompanha o
total a cada conferência, abrindo ou não.

**"Novo" é comparação, não contagem.** O navegador guarda o `criadoEm` do chamado mais recente já
visto (`localStorage`, `frivo:solicitacoes:ultimo-visto`); o painel só abre quando chega um mais novo.
Um F5 não reabre o mesmo chamado. O que já estava pendente quando a pessoa abriu o calendário não é
"novo": a primeira conferência só estabelece a linha de base (caixa vazia: um marco zero, para o
primeiro chamado a cair ser novo). Abrir a gaveta (à mão ou sozinha) marca tudo como visto, e o
último visto nunca anda para trás.

**"Ocioso" é regra explícita** — todas valendo, ou não abre (e tenta no ciclo seguinte):

| Condição | Como é lida |
|---|---|
| aba visível | `document.visibilityState` |
| a gaveta já não está aberta | `[data-gaveta]` |
| nenhum diálogo aberto (uma OS na gaveta, um modal, a lista do dia) | `[role="dialog"]` |
| nenhum arrasto em curso | `[data-arrastando]` na grade |
| **nenhum filtro ativo** | `[data-filtros-ativos]` na faixa de filtros |
| sem toque no teclado ou no ponteiro há **20s** | `pointerdown`, `pointermove`, `keydown`, `wheel`, `touchstart` |

Abre para quem tem a permissão da gaveta (Ordens de serviço › editar **ou** excluir) — não existe
"responsável pelas solicitações". Os 60s/20s ficam para calibrar depois de usar (`lib/solicitacoes-vigia.ts`).

A regra é pura (`lib/solicitacoes-vigia.ts`, `tests/unit/solicitacoes-vigia.test.ts`); o que toca o
navegador mora em `components/calendario/vigia-solicitacoes.ts` (`tests/unit/solicitacoes-vigia-ui.test.ts`,
com o relógio parado); o contador tem teste contra PostgreSQL (`tests/unit/solicitacoes-contador-pg.test.ts`).

