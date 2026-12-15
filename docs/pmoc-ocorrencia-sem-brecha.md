# PMOC — Ocorrência sem brecha (item 4 da sessão de 12/2026)

Dois buracos fechados entre a OS e o plano de manutenção.

## 1. A OS sem equipamento entra no plano do local

Antes, a ocorrência automática da OS (docs/pmoc-ocorrencias-automaticas.md) só nascia pelo equipamento: a OS corretiva
ou o chamado **sem equipamento** num local com plano vigente não chegava ao PMOC.

Agora (`lib/pmoc-ocorrencias-auto-server.ts`):

- `sincronizarOcorrenciasDaOs`: a OS sem equipamento (nem na OS, nem nas atividades) num local com plano **vigente**
  (publicado, ativo, cruzando o dia de abertura, do mesmo cliente: `planoVigenteDoLocal`) vira **uma** ocorrência do
  local (`equipamentoId` nulo, que a aba e o documento mostram como "Geral da unidade"), com a descrição, a gravidade
  (da prioridade) e a situação da OS — igual às do equipamento.
- A situação segue a OS (concluída: resolvida; cancelada: sai), sem duplicar, sem mexer na ocorrência que o escritório
  já viu (`vistaEm`).
- A OS que **ganha** um equipamento depois: a ocorrência do local sai (se o escritório ainda não mexeu nela; histórico
  "Ocorrência do local retirada (a OS ganhou equipamento)") e a do equipamento coberto entra.
- Sem plano vigente no local (sem plano, só rascunho, só vencido): nada. A ocorrência manual já ligada à mesma OS não
  é duplicada (a regra de sempre).
- "Trazer do período" (`candidatosDoPeriodo`): também traz as OS sem equipamento do local do plano dentro da janela,
  como "Geral da unidade" (chave `O:<os>:local`), uma vez só.

## 2. O equipamento fora do plano: o aviso na OS

Na tela da OS (coluna do atendimento), para quem vê PMOC e com o módulo ligado:

> **Este equipamento não está no plano de manutenção — incluir?**

- Aparece para cada equipamento da OS (da OS e das atividades) que é do cliente, está ativo, está num local com plano
  vigente e **não** está em plano vigente nenhum (`lib/pmoc-fora-do-plano-server.ts`). OS cancelada: não aparece.
- Cada linha tem o link para o plano vigente do local (aba Equipamentos) e o botão **Incluir no plano** (pede
  PMOC › Editar; quem só vê, vê o aviso e o link).
- Incluir usa a rota de sempre (`POST /api/pmocs/[id]/equipamentos`), agora com o `osId`: a **regra de um plano
  vigente por equipamento** continua valendo — o equipamento que já está em outro plano publicado que cruza a vigência
  é recusado (409, com o nome do outro plano, mostrado na própria linha). Incluído, o cronograma gera as OS como já
  gerava e a ocorrência desta OS entra no PMOC na hora; a linha some.

## Banco

Nada novo: sem SQL. Usa `PmocOcorrencia.equipamentoId` nulo (já existia: "Geral da unidade").

## Testes

- `tests/unit/pmoc-ocorrencia-sem-brecha-pg.test.ts` (PostgreSQL real, 11): a ocorrência do local, o documento, a
  situação, a OS que ganha equipamento, sem plano vigente, a manual não duplicada, o "Trazer do período", o aviso
  (outra empresa, inativo, cancelada), incluir pela OS, o 409 da regra B3 e o 403.
- `tests/unit/pmoc-fora-do-plano-ui.test.ts` (DOM, 4): o aviso, incluir, a recusa na linha, quem só vê e sem o módulo.
- Mutantes conferidos (tirar a ocorrência do local, tirar a OS do local do "Trazer do período", tirar o filtro de
  plano vigente do aviso): todos derrubados.

## Prints (docs/prints/pmoc-ocorrencia-sem-brecha)

- 01 — OS com equipamentos fora do plano (1366)
- 02 — incluir recusado: o equipamento já está em outro plano vigente (1366)
- 03 — a aba Ocorrências do plano com a ocorrência "Geral da unidade" vinda da OS (1366)
- 04 — a OS no celular (390): não quebra
