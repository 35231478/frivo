# D-18 e carga: Agenda, Linha do tempo e Mapa com 16 técnicos e 60 visitas (22/12)

Continuação de `docs/varredura/caca-fluxos-escritorio.md` (PR #1374). Base: banco local de QA (empresa "Polar"), build de
produção na porta 3400, 1440 e 390. Dois gestores: Marina (ADMIN) e um OPERADOR com Ordens de serviço › Editar.

## D-18: reativar o equipamento recoloca nas OS futuras do plano

Decisão do Edione (22/12): ao reativar, perguntar com a caixa já marcada "Recolocar nas OS futuras do plano", com a
quantidade; ao inativar, avisar de quantas OS futuras ele sai.

- **Inativar:** a pergunta já dizia "Sai de 9 OS futuras do PMOC 2026/2027 — Clínica Vitta ainda não iniciadas" e o
  aviso final repete a quantidade. Sem mudança.
- **Reativar:** quando o equipamento voltaria a alguma OS futura, abre "Reativar {equipamento}?" com "Recolocar nas OS
  futuras do plano (9)" marcado e a lista por plano. Sem OS futura, reativa direto, como antes.
- **Como recoloca:** o cronograma do plano, só para este equipamento (`soDoEquipamento` em `lib/pmoc-cronograma.ts`).
  Ele entra nas OS futuras abertas do mesmo item, competência e local; se a OS da competência foi cancelada por ficar
  sem equipamento, nasce uma OS nova só com ele. Nada mais do plano muda. O histórico do plano e o de cada OS registram.
  Só planos ativos do mesmo cliente do equipamento.
- **Rota:** `GET/POST /api/equipamentos/[id]/recolocar` (Equipamentos › Editar, a permissão do Reativar). O POST recusa
  equipamento inativo.
- **Conferido (fazer, desfazer, repetir, 1440 e 390):** 9 OS futuras e 12 execuções; inativar deixa 0 e 3; reativar com a
  caixa marcada volta para 9 e 12, com o aviso "Equipamento reativado. Voltou para 9 OS futuras do PMOC 2026/2027 —
  Clínica Vitta.". O ciclo rodou duas vezes seguidas.
- **Fora daqui:** a reativação em massa (ações em lote da lista) não pergunta. A regra fica em `lib/acoes-massa/regras.ts`,
  que os PRs #1346, #1318 e #1308 estão mexendo. Fica para depois deles.
- **Teste:** `tests/unit/d18-recolocar-equipamento.test.ts`.
- **Prints:** `d18-inativar-{1440,390}.png`, `d18-reativar-{1440,390}.png`, `d18-reativado-{1440,390}.png`.

## Carga: 29/12 com 16 técnicos e 60 visitas

Montado só na QA: 9 técnicos de carga e 58 OS (CG-001 a CG-058), 4 visitas por técnico entre 08:00 e 15:30. Removido no fim.

| Tela | Resultado |
|------|-----------|
| Agenda (mês) | 29/12 mostra 3 cartões e "+57 mais" (60). Abre em cerca de 0,4 s. |
| Linha do tempo | 16 linhas, "60 atividades em 29/12/2026"; a visita com dois técnicos aparece nas duas linhas (61 barras). Abre em cerca de 0,25 s. |
| Mapa | "Atividades do dia · 60"; os grupos somam 66 (60 visitas e 6 técnicos com posição); "Sem localização · 9" são os técnicos sem posição. |

Prints: `carga-{agenda,linha,mapa}-{1440,390}.png`.

## Achados

| Nº | Tela | Defeito | Situação |
|----|------|---------|----------|
| VO-44 | Linha do tempo | Arrastar com a tela velha punha o técnico novo junto com o que já estava lá e respondia "movida" | Corrigido |
| VO-45 | Linha do tempo | Dois gestores pondo visitas no mesmo horário do mesmo técnico ao mesmo tempo passavam os dois, sem aviso de conflito | Corrigido |

### VO-44: a Linha do tempo aceitava o arrastar de uma tela velha

- **Como reproduzir (master):** B abre a Linha do tempo de 29/12 ("Atualizar a cada minuto" vem desmarcado). A passa a
  CG-005 do Lucas para o Técnico Carga 07. B, sem atualizar, arrasta a barra da linha do Lucas para a do Técnico Carga 08
  e confirma. Resposta "OS CG-005 movida para 08:00."; a visita fica com Carga 07 **e** Carga 08. O mesmo com a visita
  que outra pessoa passou para outro dia: o arrastar a trazia de volta sem aviso.
- **Causa:** a rota troca o técnico da linha de origem; quando a origem não é mais da visita, `trocaDeTecnico` acrescenta
  o novo técnico.
- **Correção:** a rota confere se a visita ainda está no dia e com o técnico da linha de onde a barra saiu
  (`telaVelha` em `lib/linha-do-tempo/regras.ts`). Se mudou, responde 409 "Esta atividade foi alterada por outra pessoa.
  A Linha do tempo foi atualizada; arraste de novo." e a tela recarrega.
- **Prints:** `vo44-linha-tela-velha-{antes,depois}-1440.png`. Em 390 a Linha do tempo não oferece o arrastar.

### VO-45: conflito de horário com dois gestores ao mesmo tempo

- **Como reproduzir (master):** os dois gestores movem visitas diferentes para 19:00 do Técnico Carga 04 no mesmo
  instante. As duas respondem 200 e o técnico fica com duas visitas às 19:00, sem o aviso "Conflito de horário".
- **Causa:** a conferência do conflito lia as visitas antes de gravar, fora de transação.
- **Correção:** a conferência e a gravação ficam numa transação só, com a visita travada (`FOR UPDATE`) e o dia de cada
  executor travado (`pg_advisory_xact_lock`, em ordem). A segunda recebe o 409 com a lista e a tela pergunta "Mover mesmo
  assim". Com a visita travada, a rota confere de novo se ninguém mudou o técnico ou o dia no meio.
- **Conferido:** duas rodadas (1440 e 390): um 200 e um 409, uma visita no horário. A mesma visita movida pelos dois ao
  mesmo tempo: um 200 e um 409 "alterada por outra pessoa", e a visita fica só com o técnico de quem gravou.

### Observação

- Agenda (arrastar) e Linha do tempo no mesmo instante, na mesma visita: às vezes as duas respondem 200 e fica a da Agenda.
  O arrastar da Agenda não trava a visita. Essa rota muda no PR #1349 (VO-38 e VO-39); a mesma trava entra depois dele.

## Testes

`tests/unit/d18-recolocar-equipamento.test.ts`, `tests/unit/varredura-carga-dois-gestores.test.ts` e os testes da Linha do
tempo. Todos os prints em `docs/varredura/prints/cobertura-operacional/`, tirados só na base de QA.
