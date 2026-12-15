# PMOC — Vários locais (item 3 da sessão de 12/2026)

Na aba **Planos de manutenção** do contrato, quando um ou mais locais cobertos pelo contrato ainda não têm plano ligado
a ele, aparece:

> 2 locais ainda não têm plano: Anexo Norte e Galpão Sul. — **Criar planos para os locais sem plano**

- Um clique cria **um plano em rascunho por local sem plano**, de uma vez, pela mesma rota do item 1
  (`POST /api/pmocs/do-contrato`, docs/pmoc-proposta-vira-plano.md). Cada rascunho já vem com o cliente, o local, o
  contrato, a vigência, a frequência e o dia, o RT e a ART do contrato, o texto padrão e os equipamentos ativos do
  local (fora os que já estão em outro plano vigente: regra de um plano vigente por equipamento).
- **Não duplica**: o local que já tem plano (ativo) ligado a este contrato fica como está; repetir ou clicar duas vezes
  não cria outro (trava por contrato no banco). O plano de **outro** contrato no mesmo local não conta.
- Rascunho não gera OS: a pessoa confere e publica cada um.
- Só para quem tem **PMOC › Criar** (e o módulo PMOC); quem não cria vê a aba como antes.
- O aviso some quando todos os locais têm plano. O atalho "Novo plano de manutenção" continua.

## Onde

- `lib/contratos/ficha-server.ts` (`planosDoContrato`): passa a devolver `locaisSemPlano` (os nomes); as páginas do
  contrato já espalham esse retorno na aba (`{...planos}`), então **nenhuma tela do contrato fora da aba foi tocada**.
- `components/pmoc/pmoc-do-contrato.tsx` (a aba) e `components/pmoc/criar-planos-dos-locais.tsx` (o botão).
- As regras e a rota vêm do item 1 (PR "proposta vira plano"): `lib/pmoc-do-contrato.ts`,
  `lib/pmoc-do-contrato-server.ts`, `lib/pmoc-rt-art-do-contrato-server.ts`, `app/api/pmocs/do-contrato/route.ts` —
  cópias idênticas, byte a byte, para este PR não depender daquele (o git junta os dois sem conflito, em qualquer
  ordem). Se o PR do item 1 mudar esses arquivos na revisão, este precisa da mesma mudança.

## Banco

Nada novo: sem SQL.

## Testes

- `tests/unit/pmoc-varios-locais-pg.test.ts` (PostgreSQL real, 3): os locais sem plano que a aba recebe (o de outro
  contrato não conta; sem PMOC › Criar, nada), um rascunho por local sem OS, a Sede não repete, repetir e dois cliques
  juntos não duplicam, a ação some depois.
- `tests/unit/pmoc-varios-locais-ui.test.ts` (DOM, 4): o texto, o POST e o aviso, o erro, sem a ação.

## Prints (docs/prints/pmoc-varios-locais)

- 01 — a aba com dois locais sem plano (1366)
- 02 — depois de criar: os rascunhos na lista, sem o aviso (1366)
- 03 — no celular (390): não quebra
