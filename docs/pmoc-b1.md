# PMOC B-1: o plano que roda sozinho

É a primeira parte do PR B, aprovado pelo Zé depois de `docs/pmoc-pronto-pra-janeiro.md`. Tira da gestora o trabalho de
atribuir, cancelar e conferir à mão.

- **B-2**, que vem depois: planejado × executado no documento e os números na lista e nas Pendências.
- **PR C**: portal, QR e laudo da qualidade do ar ficam com a outra nuvem. Nada disso foi tocado aqui.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-07_pmoc_b1_executor_contrato.sql`.
- **Colunas novas, todas opcionais:**
  - `pmocs`: `tecnico_padrao_id`, `equipe_padrao_id` e `contrato_id`;
  - `pmoc_cronogramas`: `tecnico_id` e `equipe_id`.
- **Chaves estrangeiras:** `ON DELETE SET NULL`.
- **Nenhuma linha muda,** nada é apagado, nenhum perfil nem configuração é alterado.
- **Conferido:** aplicado duas vezes sobre o schema do master, dá exatamente o schema do Prisma (`prisma migrate diff`: migração vazia).

Os prints, com dados fictícios, estão em `docs/prints/pmoc-b1/`, no celular (390 px) e no desktop (1366 px).

## B1. Quem executa as OS do cronograma

- **No plano:** "Quem executa as OS do cronograma", com um técnico **ou** uma equipe. É opcional: vazio, a OS nasce sem
  técnico, como antes.
- **No item do cronograma:** "Quem executa" troca o executor só daquele item. O padrão aparece pelo nome: "O do plano (Rita
  Campos)". A lista traz só os técnicos com competência no tipo de OS do item.
- **Na OS gerada:**
  - **técnico:** ele é o responsável;
  - **equipe:** entram os membros **ativos e com competência** no tipo de OS, e o **líder** responde quando é apto (senão,
    o primeiro pelo nome). É a mesma regra da OS aberta à mão.
- **OS futuras já geradas:** ao salvar o plano (ou o item), as OS futuras **sem ninguém** recebem o executor. Quem foi
  escolhido à mão na OS não muda. A OS iniciada, a passada e a fechada também não.
- **Quem deixou de ser apto depois de escolhido** (inativado ou sem a competência): a OS nasce sem técnico, e o histórico
  dela diz por quê ("Sem técnico: Rita não tem competência neste tipo de OS").
- **Ao escolher**, o erro cai no campo "Quem executa". Valem as mesmas travas da OS: técnico inativo, sem competência no
  tipo de OS de um item, equipe sem ninguém apto, técnico e equipe juntos.
- **Sino e Pendências:** a OS do PMOC sem técnico só conta **do mês corrente para trás** (a do mês e as atrasadas).
  - Publicar um plano de 12 meses não enche o sino com o ano inteiro.
  - A OS comum continua com a regra de sempre.
  - A regra é a mesma do filtro "Sem técnico" da lista de OS, que é o destino do sino, e os números batem.

## B2. Tirar da agenda o que não vai acontecer

- **Cancelamento em lote:** vale ao **voltar para rascunho**, **encurtar a vigência** ou **inativar o plano**.
  - **O impacto:** a tela lista as OS futuras que ainda não começaram (número, data, local e equipamentos).
  - **O motivo:** vem sugerido ("Plano X voltou para rascunho") e pode ser trocado.
  - **"Cancelar N OS":** cancela todas de uma vez. "Manter na agenda" fecha sem cancelar.
  - **Nunca entram:** a OS iniciada, a concluída, a com algum equipamento já atendido, a dividida em visitas e a que está numa
    medição (a mesma trava de inativar a OS à mão).
  - **Ao encurtar**, só as OS **depois** do novo último dia.
  - **A trilha:** o motivo vai para o histórico de cada OS ("AGENDADA → CANCELADA — Motivo: …") e o plano registra
    "N OS futura(s) cancelada(s)".
  - **Permissão:** é preciso "Ordens de serviço › Excluir", a mesma de cancelar uma OS. Sem ela, a tela mostra o impacto e
    não oferece cancelar.
- **Equipamento inativado ou levado para outro cliente:** sai **sozinho** das OS futuras não iniciadas de todos os planos.
  - A OS que fica sem equipamento é cancelada, se quem age pode cancelar OS. Senão fica, e o plano avisa.
  - **Antes de inativar**, a confirmação diz de quais OS ele vai sair.
  - **Depois**, o aviso de sucesso diz o que saiu, e o histórico do plano guarda.
  - Vale para a inativação individual, para a **em massa** e para a troca de unidade (só quando a unidade nova é de outro
    cliente).

## B3. Um equipamento, um plano vigente

- **Um equipamento só pode estar em um plano vigente:** publicado, ativo, com a vigência cruzando.
  - Publicar o segundo plano, ou incluir o equipamento num plano publicado, é recusado com o nome dos dois.
  - A **renovação** (vigência seguinte) e o plano **inativo** não contam.
- **Dois planos vigentes no mesmo local:** **permitido**, porque há cliente com um plano por sistema. Ao publicar, a tela
  avisa ("Já há o PMOC X vigente neste local… confira se cada um cobre um sistema") e o histórico registra.
- **Contrato do cliente:** opcional, um campo na Identificação.
  - A lista traz só os contratos do cliente (o encerrado aparece marcado).
  - A **ficha do contrato** mostra o plano ligado, com o link, para quem vê PMOC.
- **Incluir equipamento num plano publicado** já gera as OS dele (antes, só no próximo salvar ou no "Reagendar").

## Pequenas

- **Plano expirado:**
  - **Envia**, com **"Vigência encerrada em dd/mm/aaaa"** numa faixa vermelha no diálogo.
  - A **mensagem ao cliente** (WhatsApp e e-mail) e o **histórico** também dizem isso.
- **Abas "em breve"** (Planejamento, Recomendações, Anexos): **escondidas** até existirem.
- **Cabeçalho do plano:** **uma ação principal**, pelo momento do plano, e o resto no menu **"Mais"**. No celular, antes eram
  até 7 botões em 3 linhas.

  | Plano | Ação principal |
  |---|---|
  | Rascunho | Publicar |
  | Vigente | Enviar ao cliente (quem só visualiza: Ver documento) |
  | Expirado | Renovar |
  | Inativo | Reativar |

- **Rótulo:** **"Registro (CREA/CFT/CRT)"**, na tela, no que falta para publicar e no documento.

## Quem lê o quê

O editor busca, só para leitura:
- **Equipes:** o resumo (nome e membros, sem fotos), para quem cria ou edita PMOC. A lista completa continua com as
  permissões de sempre.
- **Contratos:** número, tipo e status, para quem cria ou edita PMOC.
- **Técnicos:** o PMOC já lia.

## Testes

- **`pmoc-b1.test.ts`:**
  - quem executa (o item, o plano, ninguém; um ou outro);
  - a equipe (aptos, líder);
  - as OS futuras não iniciadas (nunca a iniciada, concluída, feita, em visitas ou passada) e o corte ao encurtar;
  - o motivo;
  - "Vigência encerrada";
  - os esquemas (ausente mantém, vazio limpa, os dois juntos não);
  - o campo e a ficha do contrato.
- **`pmoc-b1-pg.test.ts`** (PostgreSQL real, rotas reais):
  - o técnico padrão e a equipe do item nas OS;
  - as futuras sem ninguém recebem, e a escolhida à mão e a iniciada não mudam;
  - quem perdeu a competência;
  - as recusas no campo;
  - o sino só com o mês;
  - o cancelamento em lote (permissão, motivo, trilha, encurtar);
  - o equipamento inativado e o que mudou de cliente;
  - um plano vigente por equipamento (com renovação e inativo);
  - dois planos no local;
  - o contrato;
  - o expirado;
  - as leituras.
- **`pmoc-b1-ui.test.ts`** (tela):
  - o cabeçalho em cada momento do plano, por permissão;
  - o campo "Quem executa" e o contrato (inclusive o erro no campo);
  - o impacto e o cancelamento em lote;
  - "Vigência encerrada";
  - o rótulo;
  - o aviso antes de inativar o equipamento.
- **`pmoc-cronograma-ui.test.ts`:** o "Quem executa" do item.
- **Testes antigos que mudaram de propósito:**
  - **cabeçalho:** "Mais" e ação principal;
  - **abas:** "em breve" escondidas;
  - **impacto:** o texto novo do inativar;
  - **rótulo:** "Registro (CREA/CFT/CRT)";
  - **planos que se cruzam:** os testes que publicavam vários planos cruzados com o mesmo equipamento agora usam
    equipamentos diferentes (regra B3);
  - **inclusão no plano publicado:** gera na hora;
  - **SQL das etapas anteriores:** o SQL do B-1 é aplicado por cima, na ordem de produção.
