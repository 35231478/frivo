# Prazos da OS — dois conceitos que não se confundem

A OS tem **dois prazos diferentes**, com donos diferentes, e uma **data de agenda** que não é prazo.
Este documento é a referência: o que é cada um, onde mora no código e quem lê.

| | O que é | De quem é a promessa | Conta a partir de | Onde mora |
|---|---|---|---|---|
| **Data prevista** | Quando o serviço está **marcado** (agenda) | — (não é prazo) | — | `ordens_servico.previsao_conclusao` |
| **Prazo de execução** | Até que **dia** a OS precisa estar concluída. É o "Prazo para finalizar" da tela | Da empresa com o técnico (interno) | O dia do prazo, em Brasília | `ordens_servico.prazo_execucao` · `lib/os/prazo-execucao.ts` |
| **Prazo de atendimento** | O que o **contrato** promete ao cliente: "comparecer em 4 h", "resolver em 24 h" | Da empresa com o cliente | A **abertura do chamado** pelo cliente | `contrato_prazos_atendimento` + colunas `atendimento_*` da OS · `lib/atendimento/prazo.ts` |

As etapas com prazo (compra de peça, etc. — os antigos "Modelos de prazo") continuam existindo e são
outra coisa: prazos **internos de uma etapa**, não da OS inteira.

## 1. Prazo de execução

### A regra do prazo que vale

> **Prazo efetivo = o prazo próprio da OS; sem ele, o dia da data prevista.**

Quem marcou o serviço para o dia 20 e não disse outra coisa espera vê-lo pronto no dia 20. É o que o
sistema sempre fez — por isso **nenhuma OS antiga muda** de "no prazo" para "atrasada" (nem o
contrário) e **o SQL não preenche nada retroativamente**.

`prazoEfetivo(os)` é o único lugar que conhece essa regra.

### A regra de "atrasada" (uma só)

> **Atrasada = OS ainda aberta (nem concluída, nem cancelada) cujo dia do prazo efetivo já passou em
> Brasília.** No dia do prazo ela "vence hoje"; só no dia seguinte atrasa.

| Forma | Função | Quem usa |
|---|---|---|
| OS a OS | `osAtrasada(os, agora)` / `situacaoPrazoExecucao(os, agora)` | Calendário, central da OS (cabeçalho, Resumo, "O que falta") |
| Filtro do banco | `whereOsAtrasada(agora)` | Dashboard ("Atrasadas"), sino, assistente |
| Dia a dia | `diaCivilPassou(prazoEfetivo(os))` | Relatório de contratos |

Um teste (`tests/unit/prazos-motor.test.ts`) varre `app/`, `lib/` e `components/` e falha se algum
arquivo voltar a comparar a data prevista com hoje por conta própria. A única exceção é o Portal do
cliente, que diz "a visita era dia X — a reagendar": isso é agenda, não prazo.

> Antes, o Dashboard comparava a data prevista **por instante** (uma OS marcada para hoje às 8h já
> contava como atrasada às 9h) e o Calendário, por dia. Agora os três números batem.

### O campo que tinha cinco papéis

`previsao_conclusao` fazia cinco coisas. Ficou com uma (a agenda); o prazo ganhou coluna própria.

| Uso antigo de `previsao_conclusao` | Agora |
|---|---|
| "Prazo para finalizar" digitado na Nova OS e na gaveta "Editar OS" | Grava `prazo_execucao`. A Nova OS **não escreve mais** a data prevista; a gaveta tem os dois campos, separados |
| Data agendada da OS recorrente (contrato, por local, "gerar OS") e do PMOC | Continua em `previsao_conclusao`. O prazo só existe se o **tipo de OS** tem prazo padrão |
| Data/hora marcada ao aceitar uma solicitação | Continua em `previsao_conclusao` (a atividade nasce sem tipo → sem padrão) |
| Posição da OS no Calendário (e o que o arrasto muda) | Data prevista; sem ela, o dia do prazo. **O arrasto move a agenda, não o prazo** |
| Mês em "a faturar" | Data prevista; sem ela, o mês do prazo |

O status automático **"Agendada"** continua dependendo só da data prevista (um prazo não agenda nada).

### O prazo padrão do tipo de OS

`tipos_os.prazo_execucao_dias` (opcional): dias contados **do dia agendado, em Brasília**; `0` = o
próprio dia. Preenche o prazo sozinho quando a OS nasce (`prazoAoCriar`):

1. o que a pessoa digitou **vence**;
2. sem nada digitado, o padrão do tipo (se houver dia agendado de onde contar);
3. senão, vazio — e vale a regra do dia previsto.

Quando o **cronograma do PMOC** reagenda uma OS, o prazo próprio anda junto, os mesmos dias
(`deslocarPrazo`). No arrasto do Calendário, não: ali quem decide é a pessoa.

O padrão se configura em **Configurações › Tipos de OS**, no campo "Prazo padrão (dias)" (PR 2).

Na **Nova OS** o prazo aparece **sugerido no próprio campo** assim que há tipo e agendamento, com o
aviso "Sugerido pelo tipo de OS: N dias após o agendamento", e acompanha os dois enquanto a pessoa não
mexe. Depois que ela digita, vale o que ela pôs (há um atalho para voltar ao sugerido). Se ela
**apaga** a sugestão, a OS nasce sem prazo próprio: a tela manda `usarPrazoPadrao: false` e o servidor
não reaplica o padrão. Quem cria a OS sem passar pela tela (recorrência, PMOC, integrações) continua
recebendo o padrão direto do servidor.

### Atraso justificado

Colunas `atraso_justificado_*` na OS (motivo de lista + observação + quem + quando) e as regras
(`MOTIVOS_ATRASO`, `atrasoJustificadoSchema`): cliente ausente, peça faltando, acesso negado, clima,
outro. Em "Outro" a explicação é obrigatória e precisa dizer alguma coisa — "razão é razão": pelo
menos 5 caracteres, sem contar espaços nas pontas. A OS justificada ganha o selo "Atraso
justificado" no cabeçalho e "Justificado" na lista.

- **Onde:** no cartão "Prazos" do Resumo da OS — "Justificar atraso", e depois "Alterar" / "Desfazer".
  Rota: `POST` e `DELETE /api/ordens/[id]/atraso-justificado`. Tudo fica no histórico da OS.
- **Quem:** quem tem **Desempenho › Revisar** (`podeJustificarAtraso`) — a mesma pessoa que decide o
  que conta e o que não conta no desempenho. Quem só opera as OS e o técnico não justificam: no app,
  o técnico deixa a observação na execução, e quem justifica é o gestor. Todo mundo que vê a OS lê a
  justificativa.
- **Quando:** sempre que há **descumprimento a explicar** (`haDescumprimentoParaJustificar`, em
  `lib/prazos/cumprimento.ts`): algum dos três prazos do relatório descumprido — **comparecer**,
  **resolver** ou **execução** — ou alguma atividade atrasada. É a mesma régua do relatório do
  cliente: justificar serve para explicar o que ele chamaria de descumprido. (Até a pausa de SLA,
  só o prazo de execução e as atividades contavam: o chamado que estourou o "comparecer" porque o
  cliente não deu acesso não tinha como ser justificado.) O dia de referência da atividade é o MESMO
  do desempenho (`diaDeReferencia`: o prazo próprio ou, sem ele, o dia agendado).
- **O que muda:** a OS **continua atrasada** (no Calendário, na lista, no Dashboard). O atraso só
  deixa de pesar no desempenho de quem executou — ver abaixo.

#### De quem foi a causa (pausa de SLA)

Ao justificar, o gestor também marca **de quem foi a causa** — coluna `atraso_responsavel`:

| Valor | Rótulo | No relatório do cliente |
|---|---|---|
| `CLIENTE` | Causa do cliente | **pausa o SLA**: vira o 4º estado e sai do percentual (PR B) |
| `INTERNA` | Causa interna | continua descumprido |
| `TERCEIROS` | Força maior ou terceiros | continua descumprido |

- É marcação **explícita**: o motivo *sugere* (cliente ausente e acesso negado → cliente; clima →
  terceiros; peça faltando e "outro" não sugerem nada, porque são ambíguos), mas quem decide é o
  gestor, e o que vale é o valor **gravado** — nunca o motivo, nunca o texto livre.
- **Uma causa por OS.** Se o atraso tem mais de um dono, marca-se a mais honesta.
- **Sem retroativo:** justificativa de antes da coluna fica sem causa e **continua contando**.
- Quem marca é quem já justificava: **Desempenho › Revisar**. Desfazer a justificativa limpa a causa
  junto. Tudo vai para o histórico da OS, e a causa aparece no selo da OS e na exportação da lista.
- **O desempenho do colaborador continua cego a ela**: lá o atraso justificado já sai da métrica,
  seja qual for a causa.

### O atraso justificado no desempenho (PR 3)

- A atividade **concluída com atraso** de uma OS justificada **sai da métrica "no prazo"**: nem acerto
  nem erro, como o que não dá para medir (`lib/desempenho/regras.ts` › `medirAtividades`). O escore
  sobe porque o atraso deixou de contar — nunca porque virou acerto ("1 de 2", não "2 de 3").
- **Só o atraso sai.** A atividade no prazo da mesma OS continua contando a favor; o relatório e a
  avaliação são medidos igual. Quem só tem atraso justificado fica **sem medição** no prazo (não é
  zero nem 100): o peso vai para as outras métricas.
- A justificativa é **da OS**: vale para todas as atividades atrasadas dela, para cada executor (uma
  vez cada) e para o encarregado da equipe.
- **Na ficha**, a composição diz quantos ficaram fora — "1 de 2 atividades · 1 atraso justificado
  fora da conta" — e a seção **Atrasos justificados** mostra cada um: a OS, "Prazo dd/mm/aaaa ·
  concluída em dd/mm/aaaa (N dias depois)", o motivo, a explicação e quem justificou e quando. O
  atraso não some: fica visível e rotulado. Os atrasos que **contam** ficam numa segunda seção
  ("Atrasos que contam", só quando há algum) — é por ela que a gestão chega à OS para justificar.
  No painel, o número abre a OS; no app do técnico não há link, e o colaborador vê só o **motivo**
  da lista — a explicação escrita e quem justificou não saem do servidor para o app
  (`fichaParaOColaborador`).
- **Uma regra só, um caminho só.** O que conta como atraso da atividade está escrito num lugar
  (`concluidaNoPrazo`, em `lib/desempenho/regras.ts`): a medição do desempenho e o botão "Justificar
  atraso" da OS (`atividadeAtrasou`) chamam a mesma função. Ficha, ranking, app do técnico, modo TV
  e fechamento leem o mesmo painel (`medirMes` → `montarPainel`); nenhuma tela refaz a conta. Um
  teste de fonte trava as duas coisas. A regra `osAtrasada` é a da OS **aberta** (calendário, lista,
  sino); o desempenho sempre mediu a atividade **concluída** contra o dia de referência dela.
- **Mês fechado não muda.** O painel do mês fechado é o que foi gravado no fechamento (inclusive a
  lista de atrasos): justificar ou desfazer depois não mexe em escore, faixa, bônus nem na lista.
  Quem justifica é avisado na OS — "O desempenho de 10/2026 já está fechado…" — e, para valer,
  reabre o mês em Desempenho › Fechamento (`competenciasDosAtrasos`, `avisoMesFechado`). Mês fechado
  antes de a lista existir simplesmente não mostra as seções.
- A TV e a folha de bônus não recebem nada disso; o desempate da premiação conta os **acertos** (o
  atraso justificado não é acerto).

### O prazo nas telas (PR 2)

| Tela | O que mostra |
|---|---|
| **Lista de OS** | Coluna "Prazo" (a data; selo só quando vence hoje ou atrasou; "justificado" ao lado). Filtro "Prazo": Atrasadas, Vencem hoje, Com atraso justificado (`?prazo=`). A exportação segue o mesmo filtro e traz as colunas do prazo |
| **Sino e Dashboard** | "OS atrasadas" e "Atrasadas" abrem a lista já filtrada (`/ordens?prazo=atrasadas`) |
| **App do técnico** | Selo no cartão e na tela da OS, só quando o escritório DEFINIU um prazo (da atividade ou da OS, o mais próximo): "Prazo 25/11", "Vence hoje", "Atrasada 2 dias". Calculado na hora de mostrar (o cartão fica guardado no aparelho) |
| **Tipos de OS** | Campo e coluna "Prazo padrão" |

### "Prazos e SLA" saiu do menu

Aquela tela não era nenhum dos dois prazos: era o acompanhamento das **etapas com prazo** (fluxos de
etapas, como compra de peça, adicionados à OS). Nada foi apagado:

- o cadastro dos modelos continua em **Configurações › Etapas com prazo** (eram "Modelos de prazo");
- dentro da OS, a seção chama-se "Etapas com prazo" (era "Prazos / SLA");
- o acompanhamento mora em `/ordens/etapas`, sem item de menu: chega-se pelo sino e pelo Dashboard;
- `/prazos` redireciona: com o filtro da tela antiga (`status`, `templateId`) vai para as etapas; sem
  filtro, vai para a lista de OS filtrada nas atrasadas (`lib/os/rota-prazos.ts`).

A palavra "SLA" saiu da interface (um teste varre o código) — inclusive da proposta de contrato, que
desde o PR 4 fala em "Prazo de atendimento".

## 2. Prazo de atendimento (do contrato)

- É **do contrato**, uma linha por **prioridade** do chamado (as cinco que a OS já tem). O contrato
  configura só as que quiser prometer; cada linha pode ter só "comparecer", só "resolver" ou os dois.
  Prioridade sem linha **não tem prazo** (não se herda de outra).
- Conta da **abertura do chamado** (`chamado_aberto_em`), não da criação da OS.
- **Horas corridas** ou, com "só em horário comercial", só as horas de expediente **da empresa**.
  Ex. na jornada padrão: chamado de sexta às 17h com 4 h vence segunda às 11h; na empresa que abre
  sábado de manhã, vence sábado às 11h.
- Os dois limites são calculados **uma vez** e ficam gravados na OS (`atendimento_comparecer_ate`,
  `atendimento_resolver_ate`): mudar o contrato depois não reescreve o que já foi prometido.
- **Comparecer** se cumpre com o "Cheguei" do app (`atendimento_comparecido_em`; reserva: o início da
  primeira atividade). **Resolver**, com a OS concluída — reabrir a OS reabre o prazo.
- Só o **chamado de cliente em contrato** tem prazo de atendimento. A preventiva recorrente não: é a
  empresa que agenda, não há chamado para contar.
- Avisa antes de estourar: nos últimos 20% do prazo, e nunca com menos de 1 hora de antecedência.

O banco e o motor vieram no PR 1. O PR 4 ligou tudo:

### O horário comercial é de cada empresa (PR 4)

Até o PR 4 o expediente estava escrito no código (segunda a sexta, 8h–18h, igual para todos). Agora
é a **jornada semanal da empresa**: em cada dia da semana, se há expediente e de que hora a que hora.

- **Onde configura:** Configurações › Operacionais › **Horário comercial** (ver: Configurações ›
  visualizar; mudar: Configurações › gerenciar).
- **Onde fica:** `configuracoes.horario_comercial` (JSON, opcional) —
  `{ "dias": [ { "dia": 1, "inicio": "08:00", "fim": "18:00" }, … ] }`, `dia` de 0 (domingo) a 6
  (sábado), só os dias com expediente. **Vazio = segunda a sexta, 8h–18h** (o que valia antes), por
  isso o SQL não preenche nada (`prisma/sql/2027-01-10_horario_comercial_empresa.sql`).
- **Quem lê:** só `jornadaDaEmpresa` (`lib/atendimento/prazo-server.ts`), na hora de fixar os limites
  de um chamado cuja promessa conta "só em horário comercial". Mudar a jornada vale **dali em
  diante**: os limites já gravados nas OS não mudam.
- **Feriados** não contam: Configurações › Feriados (docs/feriados.md).

### No contrato

Aba **Escopo e locais** › seção **Prazo de atendimento**. Começa simples — "Comparecer em ___ horas"
e "Resolver em ___ horas" para todo chamado — e "Definir por prioridade do chamado" abre as cinco
prioridades (já com o prazo que estava). O marcador "Contar só em horário comercial" vale para o
contrato inteiro e mostra, por extenso, o horário da empresa. Campo em branco = o contrato não
promete aquilo. Salvar o contrato **nunca mexe em OS**.

A **proposta de contrato** aprovada vira contrato já com o que prometeu: o "atendimento emergencial
em X horas" vira o comparecimento das prioridades Alta, Urgente e Crítico; o "atendimento normal em
Y horas", o de Baixa e Normal — em horas corridas (o "horário de atendimento" da proposta é texto
livre e não é copiado). No contrato dá para ajustar.

### Na OS

| Momento | O que acontece |
|---|---|
| Cliente abre o chamado (Portal ou QR Code) | Grava `chamado_aberto_em`. Ainda não há contrato nem limite. Pedido de orçamento pelo QR não é chamado de atendimento |
| A equipe **aceita** o chamado (define contrato e prioridade) | `fixarLimitesDaOs` grava "comparecer até" e "resolver até", contados **da abertura** — não do aceite |
| OS lançada pela equipe com contrato | Marcar "Chamado do cliente": "Chamado aberto em" aparece preenchido e **travado**; o servidor grava a hora ao salvar e a OS nasce com os limites |
| Mudou a prioridade ou o contrato **na OS** | Os limites são refeitos. Editar qualquer outro campo não refaz |
| Hora de abertura do chamado | **Ninguém digita nem edita**: é sempre a do servidor no momento em que o chamado nasce (Portal, QR ou Nova OS). Uma data mandada por fora é ignorada |
| Mudou o contrato ou o horário comercial | Nada muda nas OS que já têm limites |
| Técnico toca **"Cheguei"** no app (o mesmo botão de sempre) | Grava `atendimento_comparecido_em` com a hora do toque, uma vez só. "A caminho" não grava. Reserva: o início da atividade |
| OS concluída | Resolver cumprido (no prazo ou com atraso) |

A central da OS mostra o cartão **Prazo de atendimento** ("Comparecer até …", "Resolver até …", cada
um com o estado em palavra e cor) separado do cartão **Prazo de execução**, e um selo no cabeçalho
só quando o prazo está vencendo ou estourado. A cor diz o estado: neutro com folga, âmbar perto do
limite, vermelho estourado, verde cumprido no prazo.

**OS encerrada não tem relógio correndo.** Concluída sem chegada registrada: se terminou até o limite
de comparecer, o técnico chegou antes dele (cumprido); se terminou depois, não há como saber quando
chegou — aparece "sem registro", sem afirmar atraso que ninguém mediu. Cancelada: o que estava em
aberto fica "sem registro".

### Alertas

Pelo **sino** que já existia: "Prazo de atendimento estourado" e "Prazo de atendimento vencendo" (só
aparecem quando há algum), cada um abrindo a lista de OS já filtrada (`/ordens?atendimento=…`). A
lista ganhou o filtro **Prazo de atendimento**; o que já existia passou a se chamar **Prazo de
execução**. Quem recebe: quem vê as OS (Ordens de serviço › visualizar), só da própria empresa.

### A regra mora num lugar só

| O quê | Onde | Ninguém mais |
|---|---|---|
| Somar horas (corridas ou de expediente) e calcular os limites | `somarHoras`, `limitesDoAtendimento` em `lib/atendimento/prazo.ts` | chama fora de `lib/atendimento` |
| Gravar os limites e o comparecimento na OS | `fixarLimitesDaOs`, `marcarComparecimento` em `lib/atendimento/prazo-server.ts` | lê nem escreve esses campos |
| Situação e alerta de uma OS | `atendimentoDaOs`, `alertaDoAtendimento` | compara limite com a hora de agora |
| Sino e filtro da lista | `contarAtendimento`, `idsPorAtendimento` | conta por conta própria |

`tests/unit/prazos-pr4.test.ts` varre o código e falha se alguém fizer a conta por fora.

## 3. Relatório de cumprimento de prazos (PR 5)

**Operações › Cumprimento de prazos** (`/ordens/cumprimento`). O gestor escolhe o período e,
opcionalmente, o cliente e o contrato, e vê como andou o que foi prometido — os dois prazos de
atendimento do contrato (**Comparecer** e **Resolver**) e o **Prazo de execução** da OS. O botão
**PDF do cliente** gera o documento que a empresa manda ao cliente.

Permissão: **Relatórios › Visualizar** abre a tela (sem ela, quem digitar o endereço volta para a
lista de OS, e o item não aparece no menu); **Relatórios › Exportar** libera o PDF (sem ela o botão
não existe, e a rota responde 403).

### O período olha a ABERTURA

A hora em que o cliente abriu o chamado e, sem chamado, a criação da OS. É assim que o cliente conta
o mês dele ("em novembro abri 12 chamados") — e é o que o papel afirma. Padrão: o mês corrente.

### Os quatro estados (as regras inegociáveis)

| Estado | Quando | No percentual |
|---|---|---|
| **Cumprido** | o prazo foi medido e atendido | numerador e denominador |
| **Descumprido** | o prazo foi medido e não foi atendido (inclui o cumprido fora do prazo) | só denominador |
| **Causa do cliente** | o prazo foi descumprido **e** a gestão marcou na OS que a causa foi do cliente | **fora**, contado à parte, com o motivo à vista |
| **Sem registro** | a OS encerrou sem o registro que mede o prazo (ninguém tocou em "Cheguei"), ou foi cancelada com o prazo em aberto | **fora**, contado à parte |

O "sem registro" nunca é somado como descumprido: é injusto afirmar um atraso que ninguém mediu. Ele
aparece em coluna e estado próprios, com o número dito em voz alta na tela e no PDF, justamente para
o gestor cobrar o uso do "Cheguei". Prazo que ainda está correndo, ou que o contrato não promete, não
tem estado — não entra no relatório porque não há o que relatar.

O prazo de execução não tem "sem registro": a conclusão da OS é o registro.

**Atraso justificado** (PR 2/PR 3) continua **descumprido** no relatório do cliente — a justificativa
explica, não apaga. A linha carrega um selo "Justificado" para a gestão; a conta do período é a mesma
com e sem justificativa. (No desempenho do colaborador o atraso justificado sai da métrica — ali se
mede a pessoa, aqui se mede a promessa ao cliente.)

**A exceção é a causa do cliente** (Evolução B): quando o gestor marca `atraso_responsavel = CLIENTE`
ao justificar, os prazos **descumpridos** daquela OS viram **Causa do cliente** e saem do percentual,
como prevê o contrato. Três coisas que a conversão nunca faz, e que os testes travam:

1. **só alcança o que já era descumprido** — cumprido não muda, e "sem registro" nunca vira pausa
   (ninguém mediu aquele prazo, não há o que tirar da conta);
2. **só encolhe o denominador** — nada entra em descumprido por causa dela;
3. **só sai de marcação explícita** — nunca do motivo sozinho, nunca do texto livre. Justificativa
   sem causa marcada, ou com causa interna/terceiros, continua descumprida.

A conversão acontece num lugar só: `comPausa`, dentro de `linhaDoCumprimento`. Nada desaparece do
relatório: a linha continua listada, com a pílula própria (tom neutro, nunca a cor de atraso), o
motivo ao lado, a contagem à parte no quadro do período e a explicação em linguagem de cliente
(`NOTA_CAUSA_CLIENTE`) na tela e no papel.

### Percentual = cumpridos ÷ medidos

`medidos = cumpridos + descumpridos`. Nem o "sem registro" nem a "causa do cliente" entram no
denominador. Nada medido → **"—"**, nunca 0% (0% afirmaria descumprimento). **Um percentual só**: a
tela e o PDF mostram o mesmo número, já com as pausas fora. Não existe "número interno" diferente —
o que a gestão vê a mais são as linhas, os motivos e a contagem das pausas, não outra conta.

### A regra mora num lugar só

| O quê | Onde | Ninguém mais |
|---|---|---|
| "Cumpriu o prazo de execução?" | `execucaoNoPrazo` em `lib/os/prazo-execucao.ts` — o outro lado exato de `atrasosDaOs` | decide cumprido/descumprido da execução |
| Da situação do atendimento para o estado | `estadoDoAtendimento` em `lib/prazos/cumprimento.ts` | traduz por conta própria |
| A contagem e o percentual | `contar`, `medidos`, `percentualCumprimento` | divide nem soma por fora |
| Descumprido → causa do cliente | `comPausa`, dentro de `linhaDoCumprimento` | decide a pausa por fora |
| A leitura do banco | `relatorioCumprimento` em `lib/prazos/cumprimento-server.ts` | lê as colunas de prazo para relatar |
| O papel | `gerarCumprimentoPdf` em `lib/prazos/cumprimento-pdf.ts`, sobre `lib/pdf/desenho` (pdf-lib) | desenha PDF à mão |

`tests/unit/prazos-pr5.test.ts` varre o código: falha se alguém recalcular o cumprimento fora dessas
libs, se o "sem registro" entrar no denominador, ou se a tela/o papel compararem datas por conta
própria.

## 4. O corte em PRs

| PR | Conteúdo | Banco |
|---|---|---|
| **1** (este) | Banco e motor dos dois prazos; prazo de execução separado da data prevista em todos os usos; regra única de "atrasada" | 🔵 `prisma/sql/2027-01-09_prazos_execucao_atendimento.sql` |
| **2** (feito) | Prazo de execução nas telas: lista de OS, atraso justificado, app do técnico, prazo padrão no tipo de OS, saída do menu "Prazos e SLA" | 🟢 |
| **3** (feito) | Desempenho: atraso justificado fora da métrica "no prazo", "Atrasos justificados" na ficha, mês fechado intocado | 🟢 |
| **4** (feito) | Contrato e OS: configurar o prazo de atendimento, gravar os limites, "Cheguei", alertas; horário comercial por empresa | 🔵 `prisma/sql/2027-01-10_horario_comercial_empresa.sql` |
| **5** (feito) | Relatório de cumprimento de prazos: tela em Operações, três estados com o "sem registro" fora do percentual, PDF do cliente no motor da casa | 🟢 |
| Evolução A | Pausa de SLA: de quem foi a causa do atraso (coluna, vocabulário, gatilho ampliado, gaveta, selo e CSV) — o relatório ainda não muda | 🔵 `prisma/sql/2027-01-11_atraso_responsavel.sql` |
| **Evolução B** (este) | O relatório lê a causa: quarto estado "Causa do cliente", fora do percentual, na tela e no PDF | 🟢 |

## 5. Testes

| Arquivo | O que prova |
|---|---|
| `tests/unit/prazos-motor.test.ts` | As regras puras dos dois prazos e a guarda "a regra de atrasada mora num lugar só" |
| `tests/unit/prazos-pr1-pg.test.ts` | Rotas reais em PostgreSQL real: Nova OS, Editar OS, recorrência, e dashboard = sino = OS a OS |
| `tests/unit/sql-prazos-execucao-atendimento.test.ts` | O SQL de produção: aditivo, idempotente e idêntico ao que o Prisma espera |
| `tests/unit/pmoc-cronograma-pg.test.ts` | PMOC: a OS nasce com o padrão do tipo e o reagendamento leva o prazo |
| `tests/unit/os-central-ui.test.ts`, `padronizacao-leva5-ui.test.ts`, `nova-os-ajustes.test.ts` | As telas: prazo × data prevista nos dois sentidos, os dois campos da gaveta, o campo da Nova OS |
| `tests/unit/prazos-pr2.test.ts` | PR 2, regras puras: filtro de prazo, o que conta como atraso, quem justifica, o prazo do técnico, o prazo padrão do tipo, o menu e a palavra "SLA" |
| `tests/unit/prazos-pr2-pg.test.ts` | PR 2 em PostgreSQL real: lista e exportação filtradas, a rota do atraso justificado (quem, quando, histórico, multiempresa), tipo de OS, cartão do técnico |
| `tests/unit/prazos-pr2-ui.test.ts`, `ordens-lista-barra-ui.test.ts` | PR 2, telas: a gaveta do atraso justificado, o selo do app do técnico, a coluna e o filtro da lista |
| `tests/unit/prazos-pr3.test.ts` | PR 3, regras puras: o atraso da atividade, o que sai da conta, o texto da composição, a linha do painel, a TV sem atrasos, os meses em que a justificativa pesa e o aviso de mês fechado |
| `tests/unit/prazos-pr3-pg.test.ts` | PR 3 em PostgreSQL real: justificar tira da conta e desfazer devolve; só o atraso sai; equipe e encarregado; mês fechado não muda e reabrir faz valer; o que o colaborador vê no app; multiempresa |
| `tests/unit/prazos-pr3-ui.test.ts` | PR 3, telas: "Atrasos do mês" na ficha e no app, e o aviso de mês fechado na OS |
| `tests/unit/prazos-pr4.test.ts` | PR 4, regras puras: a jornada por empresa, a abertura digitada, o alerta, a OS encerrada, proposta → contrato, o formulário — e a trava "ninguém calcula nem grava por fora" |
| `tests/unit/prazos-pr4-pg.test.ts` | PR 4 em PostgreSQL real: contrato (gravar, trocar, não apagar, RBAC), chamado → aceite → limites desde a abertura, OS manual e edição, horário comercial por empresa, "Cheguei" (uma vez, hora do toque), sino, lista e exportação |
| `tests/unit/prazos-pr4-ui.test.ts`, `contrato-form-ui.test.ts`, `ordens-lista-barra-ui.test.ts` | PR 4, telas: a seção do contrato, o cartão e o selo da OS, Configurações › Horário comercial, o sino e o filtro da lista |
| `tests/unit/sql-horario-comercial.test.ts` | O SQL do horário comercial: uma coluna opcional, nada preenchido, idempotente e idêntico ao que o Prisma espera |
| `tests/unit/prazos-pr5.test.ts` | PR 5 + Evolução B, regras puras: os quatro estados, o percentual que exclui o "sem registro" e a pausa, a conversão que só alcança o descumprido e só sai de marcação explícita, `execucaoNoPrazo` igual a `atrasosDaOs` caso a caso — e as travas "ninguém refaz a conta por fora" e "o desempenho continua cego à causa" |
| `tests/unit/prazos-pr5-pg.test.ts` | PR 5 + Evolução B em PostgreSQL real: o período pela abertura, os recortes por cliente/contrato, os números de uma base de verdade, multiempresa, a pausa gravada na OS chegando ao papel (percentual, motivo à vista, sem jargão) e o PDF (permissão, texto, nome do arquivo) |
| `tests/unit/prazos-pr5-ui.test.ts` | PR 5 + Evolução B, tela: os quatro estados na tabela e nos cartões do celular (a pausa em tom neutro, com o motivo ao lado), a legenda, os quadros do período, a nota da pausa, os filtros na URL e o botão do PDF só com permissão |
| `tests/unit/sla-responsabilidade.test.ts` | Evolução A, regras puras: o vocabulário da causa, a sugestão por motivo, o gatilho ampliado — e a trava "ninguém deduz a causa, o desempenho continua cego e o relatório ainda não pausa" |
| `tests/unit/sla-responsabilidade-pg.test.ts` | Evolução A em PostgreSQL real: a rota grava motivo + causa + rastro, o chamado que estourou só o comparecer já aceita justificativa, validação, desfazer limpa tudo, RBAC e multiempresa |
| `tests/unit/sla-responsabilidade-ui.test.ts` | Evolução A, gaveta da OS: o campo obrigatório, a sugestão que fica à vista e pode ser trocada, o que vai ao servidor e o que a OS justificada mostra |
| `tests/unit/sql-atraso-responsavel.test.ts` | O SQL da causa: uma coluna opcional, nada preenchido, idempotente e idêntico ao que o Prisma espera |
