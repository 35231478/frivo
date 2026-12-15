# PMOC: RT e ART herdados do contrato

Item 2 da sessão Plano de manutenção (12/2026). O plano ligado a um contrato **já vem com o responsável técnico (RT) e a
ART do contrato**. Os dois continuam editáveis.

Sem mudança de estrutura nas telas do contrato, e sem SQL.

Prints com dados fictícios em `docs/prints/pmoc-rt-art-herdados/`, em 1366 px e 390 px.

## Onde vale

| Caminho | O que acontece |
|---|---|
| **"Novo plano de manutenção"** da aba Planos do contrato (`/pmoc/novo?…&contratoId=…`) | O plano novo abre com o RT e a ART do contrato, no lugar do RT principal da empresa. |
| **Trocar o contrato** no campo "Contrato do cliente" do plano (novo ou já salvo) | O RT e a ART do contrato escolhido entram nos campos. |
| **POST do plano** (`/api/pmocs`) com o contrato, sem RT ou sem ART no pedido | O plano nasce com os do contrato. O que o pedido traz manda. |
| **Rascunho criado do contrato** (item 1, `docs/pmoc-proposta-vira-plano.md`) | Já vinha com os dois. A regra é a mesma, com o mesmo arquivo. |

Depois de herdar, o campo do contrato mostra: **"O RT e a ART vieram do contrato CT-… Dá para trocar."** Quando só um
dos dois veio, a frase fala só dele.

## A regra

- **O RT do contrato** entra com o nome e o registro (CREA/CFT/CRT) do cadastro. Sem registro no cadastro, fica o que
  estava no campo.
- **A ART** é a do cadastro de ARTs que cobre o contrato. Só vale se for do mesmo cliente. Sem ela, entra o número
  antigo do contrato, que aparece como "digitado, sem cadastro".
- **O que o contrato não tem** não apaga o que a pessoa já preencheu.
- Voltar para "Sem contrato" não apaga o RT nem a ART.
- A resposta que chega depois de a pessoa trocar de novo o contrato é descartada: vale o último contrato escolhido.
- Publicar continua com as travas de sempre: RT, registro, ART e um equipamento.

## Rota

`GET /api/pmocs/rt-art-do-contrato?contratoId=…` devolve `{ clienteId, responsavelTecnicoId, rtNome, rtCrea, artId,
artNumero }`. É só leitura e vale para quem cria ou edita PMOC. O módulo PMOC cobre `/api/pmocs`.

- Contrato ausente ou de outra empresa: **404**.
- Quem só vê PMOC: **403**.

## Onde está no código

| Parte | Arquivo |
|---|---|
| Regra pura | `lib/pmoc-rt-art-do-contrato.ts` (`comRtEArtDoContrato`, `avisoDaHeranca`) |
| Servidor | `lib/pmoc-rt-art-do-contrato-server.ts` (`rtEArtDoContrato`), igual ao do item 1 |
| Rota | `app/api/pmocs/rt-art-do-contrato/route.ts` |
| POST do plano | `app/api/pmocs/route.ts` |
| Tela | `components/pmoc/pmoc-editor.tsx` (o campo "Contrato do cliente" e o campo ART) |

## Testes

**`pmoc-rt-art-contrato-ui`** (DOM real):
- a regra e o aviso;
- trocar o contrato traz os dois, e salvar leva os dois no PUT;
- o contrato sem RT nem ART não apaga nada;
- o atalho do contrato vem com o RT e a ART dele, por cima do RT principal, e o POST leva os dois;
- sem contrato, nada é pedido.

**`pmoc-rt-art-contrato-pg`** (PostgreSQL real):
- a rota com o RT e a ART do cadastro;
- a ART de outro cliente, que não vale;
- 404 e 403;
- o POST que herda, o que o pedido traz mandando, e o contrato de outro cliente recusado no campo.
