# Caça de defeitos: telas de operação do escritório (a partir de 22/12)

Continuação de `docs/varredura/caca-operacao.md` (VO-01 a VO-37). O app do técnico sem sinal fica com a sessão Partes F9.
Base de teste: banco local de QA (empresa "Polar"), build de produção na porta 3400, 1440 e 390.

## Achados

| Nº | Tela | Defeito | Situação |
|----|------|---------|----------|
| VO-38 | Agenda (arrastar) e gaveta "Editar a OS" | Visita já iniciada ou concluída de OS aberta podia ser reagendada | Corrigido |
| VO-39 | Agenda (arrastar) e gaveta "Editar a OS" | Reagendar para cima de outra visita do mesmo técnico passava sem aviso | Corrigido |

### VO-38: a Agenda reagendava visita que já começou

- **Como reproduzir (master):** a OS-1270 tem a visita de 09/12 concluída e a OS ainda aberta. Na Agenda, o cartão
  dessa visita fica arrastável (cursor de mão); ao soltar em outro dia, `PATCH /api/ordens/{id}` responde 200, a data da
  visita concluída muda e o técnico recebe "OS reagendada". O mesmo vale para a visita em andamento (OS-1231, 10/12) e
  para a gaveta "Editar a OS", que usa a mesma rota.
- **Regra que já existia:** a Linha do tempo recusa mover a mesma visita ("Esta atividade já começou: não dá para mover.
  Abra a OS para ajustar."), em `app/api/linha-do-tempo/mover`.
- **Correção:** a rota do arrastar recusa a visita que não está agendada, com a mesma mensagem; o cartão fica travado
  (`lib/calendario/travas.ts`), com a mensagem no título; a gaveta trava o dia e a hora da visita iniciada.
- **Teste:** `tests/unit/varredura-agenda-visita-iniciada.test.ts`.
- **Prints:** `docs/varredura/prints/cobertura-operacional/vo38-agenda-visita-iniciada-{antes,depois}-{1440,390}.png`.

### VO-39: a Agenda não avisava conflito de horário

- **Como reproduzir (master):** a visita da OS-1232 (técnico Lucas, 14:30) arrastada para 22/12, onde o mesmo técnico tem
  a OS-1245 às 14:30. A rota responde 200 e os dois atendimentos ficam no mesmo horário, sem aviso.
- **Regra que já existia:** a Linha do tempo confere o horário de quem executa (responsável e equipe) e responde 409
  com a lista; a tela pergunta "Mover mesmo assim".
- **Correção:** a rota do arrastar faz a mesma conta (`conflitosNoHorario`) e responde 409 com a lista. O arrastar volta o
  cartão e abre a pergunta "Conflito de horário" ("Não mover" / "Mover mesmo assim"). Na gaveta, o aviso aparece no
  campo e o segundo "Salvar" com o mesmo dia e hora confirma. A visita sem horário não conflita. O histórico da OS
  registra "com conflito de horário confirmado".
- **Teste:** `tests/unit/varredura-agenda-conflito.test.ts`.
- **Prints:** `docs/varredura/prints/cobertura-operacional/vo39-agenda-conflito-{antes,depois}-1440.png` e `vo39-gaveta-conflito-depois-390.png`.
  Em 390 a Agenda abre em lista, sem arrastar.

## Decisões para o Edione

- **D-17 (número provisório): feriados.** O sistema não tem cadastro de feriados (`lib/projetos/geracao.ts` já registra
  isso). A Agenda não marca o dia, o arrastar e a gaveta aceitam feriado sem aviso, e a geração das OS da obra e dos
  contratos pode cair em feriado. Recomendação: cadastro de feriados da empresa (nacionais pré-carregados, municipais
  por cidade), o dia marcado na Agenda e na Linha do tempo, e um aviso que deixa confirmar, como o de conflito. Não
  muda nada até a resposta.

## Áreas varridas sem defeito novo (22/12)

- **Equipamentos:** as seis abas abrem em 1440 e 390, sem rolagem lateral nem erro no console; "Atendimento 12" bate
  com o banco (12 OS pelas visitas). A troca de local confere empresa e cliente no servidor.
- **Ações em lote:** "Selecionar todos desta página" marca a página inteira (Clientes 8 de 8, Equipamentos 46,
  QR Codes 46, OS 47 no mês). A lista de OS conta só o mês corrente por padrão, como o filtro de período mostra.
- **Obras:** as abas Etapas, Medições, Planilha de custo, OS e Histórico abrem em 1440 e 390, sem rolagem lateral e sem
  erro. Em 390, "Importar planilha", "Novo capítulo" e "Salvar planilha" saem da barra de propósito (`hidden md:flex`):
  a planilha é editada no computador.
- **Frota:** lista, checklist (preencher e preenchidos) sem erro e sem rolagem lateral em 1440 e 390. O envio do checklist
  trava o botão enquanto salva. Os atalhos "Seguro" e "Revisão" do painel de vencimentos apontavam para `/veiculos/{id}`,
  que não existe (404): já corrigido pelas sessões de documentos (#1325) e números (#1348), sem mexer aqui.
- **Pendências técnicas, Pendências de hoje, Prazos, Retornos, Desempenho, Colaboradores e Linha do tempo:** abrem sem
  erro em 1440 e 390; "1 atividade em 22/12" na Linha do tempo bate com o banco (OS-1245, 14:30).

## Observações (sem mudança)

- **OS com duas visitas no mesmo dia:** a Agenda mostra um cartão por OS e por dia, pela primeira visita (regra escrita em
  `calendario/page.tsx`). Com o VO-38, se a primeira já começou, o cartão trava e manda abrir a OS; antes, o arrastar
  movia a visita concluída e deixava a outra no lugar.
