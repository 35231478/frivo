# Anotações de 01/12 — calendário: a gaveta da OS/visita, o "sem horário" e as sugestões

Cinco anotações do dono sobre a gaveta que abre ao clicar no cartão do calendário (a mesma "Editar OS" da central),
num PR: o prazo que abre no mês da visita e sugere a data, a visita do PMOC que mostrava "12:00", o que é a "Data
prevista", a ordem dos campos e a hora no cartão.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-31_calendario_gaveta.sql`. Uma coluna nova, `atividades_os.sem_horario`
(booleana, padrão `false` — toda visita existente continua mostrando a hora gravada) e mais nada: nenhuma tabela, enum,
índice, `UPDATE` ou coluna apagada. Conferido em `sql-calendario-gaveta` (roda três vezes por cima de uma tabela com
linhas e é igual ao `prisma db push`).

📄 **SQL opcional de dado** (não faz parte do deploy): `docs/sql-opcional/atividades-pmoc-sem-horario.sql` marca como "sem
horário" as visitas ABERTAS que o cronograma do PMOC já gerou ao meio-dia. Começa por uma prévia só de leitura (a lista e a
contagem); idempotente. Quem decide rodar é o responsável (ver Decisões, 2).

---

## Levantamento (antes de mexer)

| O quê | Onde | O que o código fazia |
|---|---|---|
| A gaveta do cartão | `components/calendario/gaveta-os.tsx` → `components/os/central/editar-os.tsx` | A mesma gaveta da central. Com visita: "Agendamento desta visita" (dia + hora → `PATCH /api/ordens/[id]` com a atividade). Depois: Responsável, **Data prevista**, Prazo para finalizar, Prioridade, Descrição, Observações (→ `PUT`). |
| O calendário do prazo | `components/ui/input-data.tsx` | Texto com máscara + o `showPicker()` do `<input type=date>` nativo: não dá para escolher o mês em que abre nem marcar um dia. Nenhuma biblioteca de calendário instalada. |
| A hora da visita do PMOC | `lib/pmoc-cronograma-server.ts` (`dataAgendadaRecorrencia` → `instanteBR(…, 12, 0)` = 15:00 UTC) | A visita é gravada ao meio-dia de Brasília só para ter um instante; o cartão mostrava "12:00" como se fosse hora combinada. A obra (`lib/projetos/os-server.ts`, `meioDia`) faz o mesmo. Não havia como dizer "sem horário". |
| "Data prevista" | `ordens_servico.previsao_conclusao` | É o **dia da OS na agenda** (comentário do schema: "é agenda, NÃO é prazo"). Toda criação que cria atividade grava a previsão = o dia da atividade. É lida em muitos lugares: o atraso sem prazo próprio (`prazoEfetivo = prazoExecucao ?? previsaoConclusao`), o status automático (OS sem atividade com previsão = Agendada), o cartão da OS sem visita no período, listas, exportações, relatórios, portal, a faturar, separação, contratos, IA. |
| A previsão e as visitas | `PATCH /api/ordens/[id]`, `lib/os/visitas-server.ts` | O planejamento das visitas leva a previsão para a última visita. Mas o **arrastar** e a gaveta (PATCH com a atividade) mudavam só a visita: as duas datas se separavam e o atraso, o status e as listas liam uma previsão velha. |
| Tempo médio de execução | — | Não existia. Dados brutos: `atividades_os.data_agendada/iniciada_em/concluida_em`, `ordens_servico.data_inicio/data_conclusao`, `tipos_os.prazo_execucao_dias`. |
| Expediente e coordenadas | `lib/atendimento/prazo.ts` (`Jornada`, `JORNADA_PADRAO`), `jornadaDaEmpresa`; `lib/geo.ts` (`haversine`) | A jornada semanal da empresa já existe (Configurações › Horário comercial). Latitude/longitude na Unidade (o local da OS). Nenhum cálculo de deslocamento. |
| A hora no cartão | `components/calendario/calendario-grid.tsx` | `{card.hora ?? "--:--"}` no cartão e na lista do dia; o balão omitia. |

### "Data prevista": para que serve e por que saiu da gaveta

É a mesma coisa que o "Dia" da OS: o dia em que ela está na agenda. Com visita, ela é (deveria ser) o dia da última
visita; sem visita, é o único dia da OS. Na gaveta, ela era um **segundo campo de dia** ao lado do dia da visita — dois
jeitos de mudar o dia da mesma OS, e quem mudava um não mudava o outro. Por isso:

- **Saiu da gaveta** (no calendário e na central — é o mesmo componente): o campo de dia é um só, o **Dia** (com a Hora).
- **A coluna ficou** (aditivo) e continua sendo lida por tudo que lia. Os resumos e relatórios continuam mostrando "Data
  prevista".
- **Ela acompanha as visitas**: o reagendar da visita (arrastar ou gaveta) agora leva a previsão para a última visita não
  cancelada — a mesma regra do planejamento das visitas, numa função só (`lib/os/visitas › ultimaVisita`).

---

## O que mudou

### A gaveta (calendário e central), na ordem de quem agenda

1. **Cliente e local** — só leitura, o nome com link para o cliente, a unidade e a cidade.
2. **Equipamentos** — só leitura, em etiquetas com link (patrimônio · nome): os do lote da visita; sem visita, os das
   atividades da OS. (O `GET /api/ordens/[id]` passou a trazer o equipamento de cada atividade; a página da OS também.)
3. **Responsável** — o seletor de sempre. Embaixo, só leitura, quem executa a visita ("Na visita: Rui, Lia · Equipe
   Alfa"): técnico e equipe continuam se mudando no painel de Atividades (um jeito só).
4. **Dia** e 5. **Hora** — com visita, os da visita (o mesmo PATCH do arrastar). Sem visita, o **Dia agendado** e a **Hora
   agendada** da OS (a antiga "Data prevista"), pelo mesmo PATCH, sem a atividade; apagar o dia tira a OS da agenda (PUT
   `previsaoConclusao: null`, como o campo antigo fazia). A OS sem visita no cartão mas com visita agendada (fora do
   período) não muda o dia por aqui — ele segue a última visita —, nem a OS concluída/cancelada (o servidor já recusava).
6. **Prazo para finalizar** — o calendário abre no **mês do dia agendado**, com esse dia **marcado** ("dia da visita").
7. **Tipo de serviço** — só leitura (o da visita; sem visita, os das atividades).
8. **Observações**.

Depois, em **Mais detalhes**: Prioridade e Descrição (obrigatória) — nada se perdeu.

### A visita "sem horário"

- `atividades_os.sem_horario`: o cronograma do PMOC (criar e reagendar) e a obra (criar e reagendar) gravam a visita
  **ao meio-dia, como sempre** (`15:00Z`), e marcada sem horário. A visita nova do planejamento de visitas herda do modelo
  (modelo sem horário, ou sem data — as 8h eram só um instante — = sem horário).
- O cartão, a lista do dia, o balão e o app do técnico (`horaMarcada`) e o painel de Atividades da OS mostram **"sem horário"** — nunca "12:00", nem "--:--"
  (a OS só pelo dia também diz "sem horário"). Na ordem do dia, sem horário vai depois dos que têm hora.
- **Quem escolhe uma hora desliga**: o PATCH com `hora` (a gaveta) e o painel de Atividades quando a **hora** muda.
  O arrastar e mudar só o dia mantêm o meio-dia e continuam sem horário. Na gaveta, mudar só o dia de uma visita sem
  horário não exige hora.

### As sugestões (nunca gravadas sozinhas)

`GET /api/ordens/[id]/sugestao?atividadeId=&data=` (Ordens › Visualizar; a OS de outra empresa ou fora do "Ver só os
próprios" é 404) devolve as duas; a gaveta mostra um botão ao lado do campo. **Clicar só preenche**; quem grava é o Salvar.

- **Horário** ("Usar 08:30", ao lado da Hora, quando a visita está sem horário): o primeiro horário livre do técnico (e da
  composição da visita) **dentro do expediente da empresa** naquele dia da semana, de 15 em 15 min, onde a visita inteira
  cabe (a duração dela; sem duração, 60 min). As outras visitas do técnico ocupam do início até início + duração; a visita
  "sem horário" não ocupa nada. **Deslocamento**: com coordenadas nos dois locais, a distância em linha reta a 30 km/h,
  arredondada para cima de 15 em 15 min, da visita anterior até esta e desta até a seguinte; sem coordenada, zero. Hoje,
  nunca antes de agora. O motivo vai junto ("primeiro horário livre do técnico no expediente (08:00–18:00); +30 min de
  deslocamento desde a visita anterior"). Regra pura: `lib/calendario/sugestao-horario.ts`.
- **Prazo** ("Usar 19/11", ao lado do Prazo): a **média**, nas últimas 30 OS **concluídas** do mesmo tipo na empresa, dos
  dias corridos (de Brasília) entre o primeiro dia de visita (sem atividade com data, o início da OS) e a conclusão.
  **Mínimo de 3** OS; abaixo disso, o prazo padrão do tipo (Configurações › Tipos de OS); sem ele, nada. Prazo sugerido =
  o Dia + a média arredondada para cima (0 = o próprio dia); muda o Dia, a sugestão anda junto. Regra pura:
  `lib/os/sugestao-prazo.ts`; leitura do banco: `lib/calendario/sugestao-server.ts`.

### O calendário do campo de data

`InputData` ganhou `referencia` (o mês em que abre quando está vazio) e `destaque` (o dia marcado). Com qualquer um
deles, o botão abre o **calendário da casa**: um mês em grade, com tokens do design (sem cor crua), diálogo com nome, o
dia marcado com `aria-current` e "dia da visita" no rótulo, setas andam pelos dias (virando o mês), PageUp/PageDown trocam
o mês, Esc fecha **só o calendário** (a gaveta fica) e devolve o foco, clique fora fecha. **Sem essas props nada muda**:
todos os outros formulários continuam com o calendário do aparelho.

### A hora no cartão

O cartão mostra a hora um ponto maior (12 px, em negrito, na cor do status — a atrasada continua vermelha) e "sem
horário" em itálico quando não há hora. A lista do dia (celular) e o balão também.

---

## Decisões de produto

1. **"Data prevista" saiu da gaveta, a coluna ficou.** Era um segundo jeito de mudar o dia da OS (Levantamento). O dia é
   um só na gaveta; a previsão continua existindo e sendo lida por tudo, e agora acompanha as visitas.
2. **"Sem horário" é uma marca na visita, não uma hora diferente.** Os geradores continuam gravando o meio-dia (o resto do
   sistema — ordenação, app, relatórios, testes — já conta com um instante). As visitas do PMOC que já existem continuam
   "12:00" até alguém escolher a hora, ou até o SQL opcional: ele não tem como distinguir a visita que alguém marcou de
   propósito ao meio-dia, por isso fica com a prévia e a decisão do responsável.
3. **Nenhuma hora inventada.** A sugestão só vale quando a pessoa clica nela e salva. Mudar só o dia de uma visita sem
   horário não exige hora.
4. **A previsão acompanha a última visita, nos dois sentidos, no reagendar.** No planejamento das visitas continua "nunca
   encurta" (ele só mexe nas visitas pendentes); no reagendar de uma visita, a previsão vai para a última visita não
   cancelada, mesmo que seja antes. O prazo próprio (Prazo para finalizar) **não** anda junto no arrastar — quem decide é
   a pessoa (como já era).
5. **Deslocamento estimado em linha reta a 30 km/h**, sem serviço de rotas (sem chave, sem custo, sem rede). Conservador de
   propósito; sem coordenadas, não estima. A saída da base da empresa no começo do dia não entra (o técnico costuma sair
   direto para o primeiro cliente).
6. **A média do prazo pede 3 OS concluídas** do tipo; com menos, o padrão do tipo. Conta só a empresa da sessão.
7. **O calendário da casa só onde pedido** (o prazo da gaveta). O nativo continua em todo o resto — mudança pequena, sem
   biblioteca nova.
8. **OS concluída/cancelada não muda o dia pela gaveta** (o PATCH já recusava; antes o campo "Data prevista" ainda deixava
   pelo PUT). Os outros campos seguem editáveis como antes.

No painel de Atividades da OS, a lista mostra "sem horário". O campo de data e hora da edição ainda abre com o
meio-dia gravado (é um campo de instante); escolher outra hora ali desliga a marca.

---

## SQL

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-31_calendario_gaveta.sql
```

Depois de `2027-03-28_metros_de_linha.sql`. Antes do merge. O opcional (`docs/sql-opcional/atividades-pmoc-sem-horario.sql`)
só se o responsável quiser, depois do de produção, olhando a prévia. Aprovado pelo dono (03/12) **só para a empresa
`cmpod9ukd0000txjc8guqpuuf`**: todo comando tem o filtro `empresa_id` (na OS e na visita), e a **PRÉVIA 1** diz quantas
linhas o UPDATE atinge.

## Testes

- `calendario-e-sugestoes` (puro): o "sem horário" no calendário, no texto e no app do técnico; a sugestão de horário
  (dia livre, sem expediente, visitas ocupando, buraco que cabe ou não, deslocamento com e sem coordenadas, fim do
  expediente, hoje, sem técnico); a média do prazo (dias de Brasília, menos de 3, arredondamento, zero, padrão do tipo,
  nada); a data prevista pela última visita.
- `calendario-gaveta-e-ui` (happy-dom): a ordem da gaveta e os blocos só de leitura; "Usar 08:30" preenche e só o Salvar
  grava; mudar só o dia da visita sem horário vai sem hora; "Usar 19/11" e a sugestão que anda com o dia; o calendário do
  prazo no mês da visita com o dia marcado e o Esc que fecha só ele; o `InputData` da casa (mês da referência, navegação,
  setas, clique fora) e o nativo sem as props; a OS sem visita (PATCH sem atividade, apagar o dia, dia travado quando há
  visita); o cartão e a lista do dia com "sem horário", depois dos que têm hora; o painel de Atividades da OS com
  "sem horário" na data da visita.
- `calendario-e-pg` (PostgreSQL real): PATCH com e sem hora e o painel de Atividades no "sem horário"; a previsão que
  acompanha a última visita; o cronograma do PMOC gerando `15:00Z` + sem horário; a sugestão de horário (livre, com
  deslocamento, a outra sem horário, domingo), a de prazo (padrão com 2, média com 3, outra empresa fora) e o acesso
  (404 outra empresa, 403 sem permissão, 400 data inválida, atividade de outra OS).
- `sql-calendario-gaveta` (PostgreSQL real): o SQL de produção três vezes por cima de linhas, aditivo, igual ao Prisma; o
  opcional com a prévia antes, marcando só a visita aberta do PMOC ao meio-dia, idempotente.
- Suíte completa (Vitest, com Postgres): 886 arquivos e 11.560 testes. O único arquivo que falhou (`fuso-pg`) é o
  ajustado abaixo, e passa depois do ajuste.
- Atualizados de propósito:
  - `padronizacao-leva5-ui`: os dois testes da "Data prevista" agora conferem "Dia agendado" + "Hora agendada" e o
    Prazo, com o comentário do porquê.
  - `fuso-pg`: o teste arrastava as visitas de uma OS e, depois, a própria OS sem visita, esperando a previsão "só de
    dia". Com a previsão acompanhando as visitas, ele agora confere que ela foi para a última visita (22h de Brasília)
    e testa o "só de dia" numa OS sem visita, que é o caso em que a gaveta ainda move a previsão.

Prints: não foram gerados neste PR.
