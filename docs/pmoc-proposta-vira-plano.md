# PMOC — Proposta vira plano

Item 1 da sessão Plano de manutenção (12/2026). A proposta de contrato aprovada vira contrato (como sempre) e, logo em
seguida, oferece os **planos de manutenção em rascunho, já preenchidos**. A pessoa só abre, confere e publica.

Sem mudança de estrutura: o contrato **não** volta a gerar OS (decisão de 30/11). Quem gera é o plano, ao publicar.
Os menus Contratos e PMOC ficam como estão.

**Sem SQL:** nenhuma tabela ou coluna nova.

Prints com dados fictícios em `docs/prints/pmoc-proposta-vira-plano/` (1366 px e 390 px).

## Onde aparece

Na proposta de contrato convertida (`/orcamentos/<id>`), logo abaixo de "Convertida em contrato CT-…", a seção
**Planos de manutenção**:

- **Local sem plano:** "O local X ainda não tem plano" (ou "N locais ainda não têm plano") e o botão **"Criar o plano em
  rascunho"** / **"Criar N planos em rascunho"**.
- **Local com plano** ligado ao contrato: o nome do plano e o link **"Abrir o plano"** (**"Conferir e publicar"** logo
  depois de criar).
- Quem vê: **PMOC › Visualizar**, com o módulo PMOC ligado. O botão: **PMOC › Criar**. Sem plano e sem poder criar, a
  seção não aparece.

O botão "Converter em contrato" continua igual; depois de converter, a página recarrega e a seção aparece.

## O que o rascunho já traz

| Campo | De onde vem |
|---|---|
| Cliente e local | Um plano por **local do contrato** (os locais vêm dos equipamentos que a proposta escolheu). Proposta sem equipamento escolhido: o local da própria proposta. |
| Contrato | O contrato recém-criado (o vínculo já vem marcado; a OS do plano nasce com ele — decisão C.2). |
| Vigência | Começa no início do contrato (o da proposta) ou **hoje**, se ele já começou. Vale **um ano** (o PMOC é anual e segue pela renovação). Contrato que termina antes de um ano: o plano termina junto. |
| Cronograma | Um item **"todos os equipamentos"**, na **frequência** da proposta (mensal 1, bimestral 2, trimestral 3, semestral 6, anual 12 meses; semanal e quinzenal viram mensal), no **dia de execução** da proposta (até 28; sem ele, o dia do início) e com fim de semana "postergar" (o padrão dos itens novos). |
| Tipo de OS do item | O tipo ativo com "PMOC" no nome; senão, o com "preventiva". Nenhum: o rascunho nasce **sem cronograma** e o histórico diz por quê. |
| RT e ART | Os do contrato (que vieram da proposta): o responsável técnico com o nome e o registro, e a ART do cadastro do cliente. Sem ART do cadastro, o número antigo do contrato. Tudo editável. |
| Equipamentos | Os **ativos** do local. Se a proposta escolheu equipamentos naquele local, **só eles**. Nunca o que já está em **outro plano vigente** no período (regra B3); o histórico conta quantos ficaram de fora. |
| Texto técnico | O padrão da empresa (Configurações do PMOC), como no plano novo. |
| Histórico | "Plano criado em rascunho a partir do contrato CT-…", com a vigência, os equipamentos e o cronograma. |

**Rascunho não gera OS.** As OS saem ao publicar, como em todo plano (com as travas de sempre: RT, ART, um equipamento,
um plano vigente por equipamento).

## Sem duplicar

- O local que já tem um plano **ativo** ligado a este contrato não ganha outro (volta como "já tinha").
- Clicar de novo, ou dois cliques ao mesmo tempo, não cria dois: a criação é feita sob uma trava por contrato.
- O plano **inativado** não conta: o local volta a aparecer como sem plano.

## Contratos antigos

O mesmo caminho serve para o contrato antigo que tinha a **recorrência de OS por local** (anotações de 30/11): o
rascunho aproveita o **tipo de OS**, a **frequência**, o **dia da primeira OS** e o **fim de semana** que estavam lá.
A tela para isso, na aba "Planos de manutenção" do contrato, é o item 3 desta sessão.

## Rota

`POST /api/pmocs/do-contrato` com `{ contratoId }`: PMOC › Criar (o módulo PMOC cobre `/api/pmocs`). Responde
`{ criados, jaTinham }` (201 quando criou algum, 200 quando não havia o que criar). Contrato de outra empresa: 404.
Contrato sem local: 409 ("Inclua o local no contrato para criar o plano").

## Onde está no código

- Regras puras: `lib/pmoc-do-contrato.ts` (vigência, frequência, dia, tipo de OS, nome).
- Servidor: `lib/pmoc-do-contrato-server.ts` (`locaisDoContrato`, `criarRascunhosDoContrato`) e `lib/pmoc-rt-art-do-contrato-server.ts` (`rtEArtDoContrato`: o RT e a ART do contrato, que o item 2 também usa).
- Rota: `app/api/pmocs/do-contrato/route.ts`.
- Tela: `components/pmoc/planos-da-proposta.tsx`, na página do orçamento.

## Testes

- `pmoc-do-contrato.test.ts`: as regras puras e a seção da proposta (os estados e as permissões).
- `pmoc-do-contrato-pg.test.ts` (PostgreSQL real, rotas reais): a proposta convertida pela rota de sempre e os rascunhos
  (cada campo), sem OS; repetir e dois pedidos juntos sem duplicar; o plano inativado; os ativos do local sem o inativo e
  sem o que está em outro plano vigente; o rascunho que publica direto e gera a OS com o contrato; a recorrência antiga
  aproveitada; sem tipo de OS; 400/403/404/409 sem criar nada; o local da proposta.
- **Mutação à mão:** 6 mutantes (o filtro do outro plano vigente, a trava, os equipamentos da proposta, o "já tinha", a
  ART de outro cliente, que ganhou caso no teste) — todos mortos.
