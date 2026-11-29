# Projetos / obras — O-1, PR B: as OS da obra

O PR A trouxe o cadastro da obra, as etapas, os documentos e a trilha (`docs/projetos-o1.md`). Este PR faz a obra virar
agenda:
- gera as OS a partir das etapas, com prévia;
- reagenda e cancela em lote o que não começou;
- liga e desliga OS avulsa;
- mostra a obra na OS (Central, lista, calendário e app do técnico);
- calcula o avanço pelas OS e pela quantidade executada;
- leva as próximas OS e as atrasadas ao Resumo;
- põe "Obras atrasadas" no Painel de Pendências.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-13_projetos_o1_os.sql`, por cima do SQL do PR A.
- **Uma tabela nova** (`projeto_os`). Nenhuma coluna em tabela existente, nem em `ordens_servico`.
- **Nenhum enum** e nenhum perfil alterado.
- **Conferido:** aplicado duas vezes, dá exatamente o schema do Prisma (`sql-projetos-o1-os`).

Prints com dados fictícios em `docs/prints/projetos-o1-os/`, a 390 px e a 1366 px.

## Banco

`projeto_os` liga a OS à obra e à etapa.

| Coluna | Para quê |
|---|---|
| `ordem_servico_id` (única) | Uma OS está em uma obra só. Apagar a OS deixa a linha (sem OS) e a geração não a recria. |
| `etapa_id` | A etapa da OS. Vazio = OS ligada à obra sem etapa. |
| `origem` | `GERADA` (pela etapa) ou `VINCULADA` (OS avulsa ligada à mão). |
| `chave` | O que a OS gerada cobre: `D:AAAA-MM-DD` (o dia), `S:AAAA-MM-DD` (a semana, pela segunda-feira) ou `U` (o período). A chave única (`etapa_id`, `chave`) faz a geração idempotente. |
| `data_prevista` | O dia que a geração marcou. Com ele o reagendamento sabe se alguém mudou a data à mão. |
| `quantidade_executada` | Quanto da quantidade prevista da etapa esta OS executou. |

## Gerar OS

Aba **Ordens de serviço** › **Gerar OS**.

- **Dias de trabalho** (decisão do dono): segunda a sexta sempre; sábado e domingo se marcam aqui. A última escolha fica
  lembrada na obra (`inclui_sabado`, `inclui_domingo`) como padrão da próxima vez. Não estão no cadastro da obra.
- **Por etapa:**
  - a frequência: uma OS por dia, por semana ou uma só para o período;
  - o tipo de OS;
  - quem executa (técnico ou equipe).
  - Os ajustes feitos aqui ficam na etapa, com trilha. A etapa sem período vem desmarcada.
- **Prévia** antes de gerar: quantas OS novas por etapa, de que dia a que dia, quantas já existem, e por que uma etapa
  não gera (sem período, sem tipo de OS, período já passado). Mudar qualquer coisa pede outra prévia.
- **A OS gerada é uma OS comum:**
  - número pelo contador e status Agendada;
  - uma atividade com o tipo de OS da etapa, no dia, ao meio-dia;
  - o prazo de execução: o dia (diária), o último dia de trabalho da semana (semanal) ou o fim da etapa (única);
  - descrição "Etapa — OBR-N Título";
  - o histórico "OS gerada pela obra".
  - Entra no calendário, na lista de OS e no app do técnico sem nada a mais.
- **Quem executa:** a mesma regra do PMOC e da OS aberta à mão (`composicaoParaGerar`, só lida).
  - Da equipe entram os membros ativos com competência no tipo de OS, e o líder responde.
  - Sem ninguém apto, a OS nasce sem técnico, com o motivo no histórico.
- **Nunca gera no passado.** Feriados não entram: o sistema não tem cadastro de feriados.
- **Idempotente:** gerar de novo só cria o que falta. Dois cliques juntos não duplicam, porque há uma trava por obra.
- **Limite:** 600 OS por vez. Uma obra de 120 dias com etapas diárias fica bem abaixo.

## Reagendar e cancelar em lote

Do jeito do PMOC, só com o que **ainda não começou**: OS aberta ou agendada, atividade agendada, nenhum equipamento
atendido, de hoje em diante.

- **Reagendar pelas etapas** deixa a agenda igual às etapas, depois de mudar datas, frequência ou dias de trabalho.
  - **Move** a OS gerada que mudou de dia, se ninguém mudou a data à mão.
  - **Cria** o que falta.
  - **Cancela** o que não cabe mais, com motivo.
  - A prévia mostra cada OS antes de confirmar.
  - A OS ligada à mão, a iniciada, a passada e a fechada nunca mudam.
- **Cancelar OS futuras:** da obra ou de uma etapa, com o impacto (número, dia, etapa) e o motivo.
  - O motivo vai para o histórico de cada OS e para a trilha da obra.
  - **Ao pausar ou cancelar a obra**, a tela oferece este cancelamento com o motivo sugerido, para quem pode cancelar OS.
  - A OS que está numa medição não é cancelada (a mesma trava de inativar a OS) e aparece em "Ficaram".
- **A chave é liberada** ao cancelar pela obra (reagendar ou em lote): gerar de novo pode recriar aquele dia. Cancelar a OS
  pela própria OS não libera: a geração não a recria, como no PMOC.

## Ligar e desligar OS avulsa

- **Mais › Ligar OS avulsa:** pelo número, com etapa opcional.
  - Só OS do mesmo cliente da obra.
  - Uma OS em uma obra só: a recusa diz em qual está.
  - O histórico da OS e a trilha da obra registram.
- **Desligar** vale só para a OS ligada à mão. A gerada pela etapa se cancela.

## A OS mostra a obra

- **Central da OS**, no cartão "Cliente e local":
  - a obra, com link para a aba de OS dela (para quem vê Projetos);
  - a etapa;
  - "Executado nesta OS" quando a etapa tem quantidade prevista.
- **Lista de OS:**
  - o selo `OBR-N` ao lado do número;
  - o filtro **Obra** em "Mais filtros", com as obras ativas (some com o módulo desligado);
  - o mesmo filtro vale na exportação (`whereOrdens`).
- **Calendário:**
  - o selo `OBR-N` no cartão;
  - a obra e a etapa no cartão do dia e no detalhe ao passar o mouse;
  - o filtro **Obra** em "Mais filtros", com as obras que têm OS no período.
- **App do técnico:**
  - o cartão do Meu dia mostra `OBR-N · Etapa`;
  - "Detalhes" da OS mostra Obra e Etapa.
  - A tela de execução não foi tocada: os Detalhes vêm de `lib/tecnico/topo-os`.

## Avanço físico

- **Quantidade executada:**
  - informada na linha da OS (aba da obra) ou na Central da OS;
  - pede Projetos › Editar **ou** OS › Editar, com o módulo ligado;
  - vai para o histórico da OS e para a trilha da obra.
- **A etapa:**
  - com quantidade prevista, conta a soma executada sobre a prevista ("12 de 50 aparelhos");
  - sem quantidade, contam as OS concluídas sobre as OS da etapa (a cancelada não conta);
  - o ajuste manual (PR A) continua valendo sobre tudo.
- **A obra:** a média ponderada pelo peso das etapas, como no PR A.
- **Excluir etapa** com OS não cancelada é recusado, dizendo quantas.

## Resumo e Pendências

- **Resumo da obra:**
  - **Próximas OS:** as 5 próximas, com link;
  - **OS atrasadas:** a quantidade e as 5 primeiras, pela regra única de atraso da OS (`whereOsAtrasada`).
- **Painel de Pendências:** a linha **Obras atrasadas** (Operação), fora do número do sino.
  - Conta a obra ativa aprovada, em execução ou pausada com o fim previsto antes de hoje. É a mesma regra do filtro "Só
    atrasadas" da lista.
  - Com uma obra, o toque abre a obra; com várias, a lista filtrada.
  - Aparece para quem vê Projetos, com o módulo ligado.

## Permissões

| Ação | Permissão |
|---|---|
| Ver as OS da obra | Projetos › Visualizar |
| Gerar OS | Projetos › Editar **e** OS › Criar |
| Reagendar | Projetos › Editar **e** OS › Editar. Cancelar no reagendamento pede também OS › Excluir; sem ela, a OS fica e o motivo volta. |
| Cancelar OS futuras | Projetos › Editar **e** OS › Excluir |
| Ligar e desligar OS | Projetos › Editar **e** OS › Editar |
| Quantidade executada | Projetos › Editar **ou** OS › Editar |

## Testes

- **`projetos-geracao`** (puro):
  - dias de trabalho;
  - diária, semanal e única;
  - nunca no passado e os problemas;
  - idempotência e chave liberada;
  - o que não começou;
  - reagendar: mover, criar, cancelar, a data mudada à mão;
  - os pedidos das telas.
- **`projetos-os-pg`** (PostgreSQL real, rotas reais):
  - prévia sem gravar;
  - a OS gerada (status, atividade ao meio-dia, equipe apta, prazo) e os dias lembrados;
  - não duplica, nem com dois cliques juntos;
  - reagendar com motivo e iniciada intocada;
  - cancelar em lote com permissão, e gerar de novo recria;
  - ligar e desligar;
  - quantidade e OS concluídas no avanço;
  - etapa com OS não sai;
  - a obra na Central, na lista (filtro), no app do técnico e nas Pendências.
- **`projetos-os-ui`** (DOM real):
  - a aba: lista, filtro, canceladas, vazio, permissões e quantidade;
  - Gerar OS: dias, prévia e corpo;
  - o Resumo;
  - pausar oferece cancelar as futuras;
  - a Central da OS.
- **`sql-projetos-o1-os`:** duas vezes por cima do PR A, igual ao Prisma, as chaves únicas, o SET NULL e o aditivo.
- **Testes antigos que mudaram de propósito:**
  - `calendario-filtros`: o filtro Obra;
  - `pendencias-regras`, `pendencias-pg` e `sino-lidos`: a linha Obras atrasadas, fora do número.

## Decisões de produto (para o dono confirmar)

1. **A OS gerada nasce com a origem "Aberta pelo escritório"** (`MANUAL`), e não "Recorrente" como a do PMOC. O selo da
   obra é o que a distingue na lista, no calendário e no app.
2. **Uma atividade por OS:** cada dia (ou semana) é uma OS, como pedido. O plano de visitas da OS (campanha) continua
   existindo para quem preferir uma OS só com várias visitas.
3. **A quantidade executada é informada pelo escritório**, na OS ou na obra. Informar no app do técnico, ao concluir,
   fica para a próxima fase: a tela de execução não foi tocada neste PR.
4. **A OS avulsa só pode ser ligada a uma obra do mesmo cliente.**
5. **Cancelar pela obra libera o dia** para gerar de novo, e cancelar pela OS não libera, como no PMOC.
