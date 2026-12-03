# Anotações de 02/12 — QR CODES: inativar com motivo e cancelar etiqueta, em massa

Pedido: "QR CODES (/qrcodes): seleção em massa com duas ações, Inativar (reversível) e Cancelar (etiqueta
perdida/danificada, irreversível, libera o equipamento para nova etiqueta), com confirmação, motivo e contagem do que
será afetado; RBAC."

A lista de QR Codes passou a usar a **seleção e a barra das ações em massa** (o mesmo framework de equipamentos, OS,
clientes…). Na barra: **Imprimir**, **Exportar**, **Inativar**, **Reativar** e **Cancelar etiqueta**. Antes de confirmar,
o modal mostra **quantas etiquetas mudam e o que acontece com os equipamentos**, e pede o **motivo** (obrigatório).
Cancelar é **definitivo**: a etiqueta não abre mais nada, não é lida pelo app, não é vinculada nem reativada, e o
equipamento dela fica livre para uma etiqueta nova.

🔵 **SQL aditivo e idempotente, para rodar ANTES do merge:** `prisma/sql/2027-04-01_qrcodes_cancelar.sql` (dez colunas
novas em `qrcodes`, todas anuláveis; nenhum UPDATE).

---

## Levantamento (antes de mexer)

| O quê | Onde estava |
|---|---|
| Tela | `app/(dashboard)/qrcodes/page.tsx` + `qrcodes-client.tsx`: a lista toda carregada no cliente, filtros de vínculo e status na URL, uma **seleção própria** que só servia para imprimir, ações por linha (imprimir, vincular/desvincular, inativar/reativar com `PATCH { ativo }`). |
| Rotas | `GET/POST /api/qrcodes` (listar, gerar lote), `GET/PATCH/DELETE /api/qrcodes/[id]`. O **DELETE apagava a etiqueta de verdade** (nenhuma tela o chamava). |
| Modelo `Qrcode` | `id, empresaId, codigo, equipamentoId (único), tokenPublico, ativo, criadoEm, atualizadoEm`. Sem motivo, sem quem/quando, sem cancelamento. |
| Permissões | Módulo `qrcodes`: só `visualizar` e `gerenciar`. |
| Ações em massa | `lib/acoes-massa` (definição, regras, executores, "todos do filtro", exportar), `/api/acoes-massa` (permissão por item, resultado item a item), `components/acoes-massa` (barra, confirmação, motivo opcional, progresso). Comentário: "só ações reversíveis". QR Codes não estava. |
| Onde o QR é lido/vinculado fora da tela | Página pública `/qr/[token]` e chamado `/api/qr/[token]/chamado` (recusavam a inativa), leitor do app `/api/tecnico/equipamentos/qr` (filtrava `ativo`), leitura na OS `lib/execucao/acoes.ts › vincularPorQr`, foto do chat `lib/execucao/comentarios.ts › qrDaFoto`, **cadastro em campo `lib/execucao/cadastro-campo.ts` (liga a etiqueta avulsa lida)**, impressão `/qrcodes/imprimir`, ficha do equipamento (`components/forms/equipamento-qr-section.tsx` + `POST /api/equipamentos/[id]/qrcode`, área da leva de equipamentos). |
| Painel | `lib/dashboard/dados.ts` conta "equipamento sem QR" pela relação: o cancelamento solta o equipamento, então ele volta a contar como "sem QR" sem mudar nada lá. |

## O que mudou

### A tela `/qrcodes`
- **Uma seleção só**: a das ações em massa (`SelecaoMassaProvider`, `CheckboxLinha`, `CheckboxPagina`). A seleção
  própria e o botão "Imprimir (n)" do cabeçalho saíram. **Imprimir** virou o `extra` da barra e vale para quem só
  visualiza.
- **Barra**: Exportar (ver a lista + Relatórios › Exportar), Inativar, Reativar e **Cancelar etiqueta** (as três com
  QR Codes › gerenciar). Quem só visualiza vê só Imprimir.
- **Contagem antes de confirmar** (prop nova e genérica `previa` da barra), por ação. Exemplos:
  - Cancelar: "12 etiquetas selecionadas · 11 serão canceladas para sempre · 8 vinculadas: os equipamentos ficam sem
    etiqueta (pode receber uma nova) · 3 livres (sem equipamento) · 3 delas já estavam inativas · 1 já cancelada (nada
    muda)".
  - Inativar: "… · 5 serão inativadas — 4 vinculadas: a leitura deixa de abrir o equipamento (o vínculo fica) · 2 já
    inativas (nada muda)".
  - Reativar: "… · 2 voltam a valer · 1 cancelada não volta (cancelamento é definitivo)".
- **Motivo obrigatório** para Inativar e Cancelar: o botão de confirmar só liga com motivo preenchido (espaços não
  contam). O servidor também recusa (400) sem motivo.
- **Cancelar = confirmação reforçada sempre**: "Não dá para desfazer." e digitar a quantidade, mesmo para uma etiqueta.
- **Resultado item a item** (o de sempre da barra): feitas, "já estavam assim" e o motivo de cada uma que não pôde.
- **Filtro de status**: "ativos e inativos" (padrão), Ativos, Inativos e **Canceladas**. Canceladas só aparecem no filtro
  próprio, com "Era de <equipamento>" e a coluna **Motivo** ("Arrancada na reforma · Ana em 30/11/2026"). A linha
  cancelada não tem ação nenhuma. A coluna Motivo também mostra o motivo da inativa. O contador do topo conta só as
  etiquetas em uso.
- **Linha**: o botão Inativar/Reativar abre **o mesmo modal da barra** só com aquela etiqueta (prop nova `pedido` da
  barra). Com isso, a linha também pede motivo, mostra a prévia e usa o mesmo endpoint. Vincular e desvincular
  continuam pelo `PATCH`.

### As regras (`lib/qrcodes/regras.ts`), as mesmas no lote e na linha
- `inativarQrcode`: exige motivo e grava `inativadoEm/PorId/PorNome` e `inativacaoMotivo`. O vínculo fica. A inativa
  devolve "Já estava inativa". A cancelada devolve "Já estava cancelada (nada muda)".
- `reativarQrcode`: volta a valer e limpa a inativação. A cancelada é **recusada** ("foi cancelada… Cancelamento não se
  desfaz.").
- `cancelarQrcode`: exige motivo. Inativa, **solta o equipamento** (`equipamentoId = null`) e grava
  `canceladoEm/PorId/PorNome`, `cancelamentoMotivo`, `canceladoEquipamentoId` e `canceladoEquipamentoNome` (sem FK:
  é histórico). Cancelar de novo devolve "Já estava cancelada". O resultado diz "<equipamento> ficou sem etiqueta".
- `vincularQrcode`: as regras de antes (equipamento da empresa, sem outra etiqueta) e mais uma: a cancelada recusa.
- Todas presas ao `empresaId`: de outra empresa = "não encontrado". As gravações usam `updateMany` com o estado lido
  (`canceladoEm: null`), para dois pedidos ao mesmo tempo não desfazerem um cancelamento.

### O framework de ações em massa
- `lib/acoes-massa/acoes.ts`: entidade `qrcodes` (singular "etiqueta") e ação nova `cancelar`. `DefAcao` ganhou
  `motivoObrigatorio` e `irreversivel`. O comentário do topo explica a única exceção irreversível.
- `lib/acoes-massa/server.ts`: executores, rótulo (o código da etiqueta), **"selecionar todos do filtro"** com o MESMO
  filtro da tela (`lib/qrcodes/lista.ts › filtrarQrcodes`, puro) e exportação CSV (código, equipamento, local, situação,
  motivo, quem, quando, criada em).
- `/api/acoes-massa`: com `motivoObrigatorio`, a requisição sem motivo é recusada (400) antes de tocar em qualquer
  registro, depois da conferência de permissão (403 vem primeiro).
- `components/acoes-massa/barra.tsx`: props opcionais `previa`, `pedido` e `onPedidoFechado`. O motivo fica obrigatório
  quando a ação pede, e a confirmação reforçada é sempre exigida na irreversível. As outras listas não passam nada disso
  e continuam iguais (há teste).

### Cancelada nunca mais vale (o que eu controlo)
- `lib/qrcode-server.ts` exporta `WHERE_QR_VALIDO` (ativa e não cancelada), `WHERE_QR_NAO_CANCELADO`, `qrUtilizavel()` e
  `MSG_QR_CANCELADO()`.
- Página pública `/qr/[token]`: `qrUtilizavel` → 404, como a inativa. Também não mostra o atalho da equipe.
- Chamado `/api/qr/[token]/chamado`: 404, nenhuma OS criada.
- Leitor do app `/api/tecnico/equipamentos/qr`: `WHERE_QR_VALIDO` → "QR Code não reconhecido".
- Leitura na OS (`vincularPorQr`) e foto do chat (`qrDaFoto`): `WHERE_QR_NAO_CANCELADO`.
- **Cadastro em campo**: a etiqueta cancelada lida **não é religada**. O equipamento ganha um número novo, e o técnico
  e o histórico da OS recebem "a etiqueta QR-X foi cancelada e não vale mais".
- `PATCH /api/qrcodes/[id]`: reativar, vincular ou desvincular cancelada = 409 com a mensagem.
- `GET /api/qrcodes` (inclusive `?vinculado=false`, a lista de "livres" da ficha do equipamento) **nunca traz
  cancelada**.
- Impressão `/qrcodes/imprimir`: cancelada não se imprime (fica de fora mesmo com o id na URL).
- **O `DELETE /api/qrcodes/[id]` saiu**: apagar foi substituído por cancelar, que guarda o histórico.

### ⚠️ Risco restante — para a leva de EQUIPAMENTOS aplicar
`POST /api/equipamentos/[id]/qrcode` com `{ qrcodeId }` (vincular uma etiqueta existente pela ficha do equipamento) **não
confere cancelamento**. A tela não oferece etiqueta cancelada, porque a lista vem de `GET /api/qrcodes?vinculado=false`,
que já as exclui. Mas uma requisição montada à mão com o id de uma cancelada conseguiria ligá-la a um equipamento. Mesmo
assim, ela continuaria sem abrir a página pública, o chamado e o leitor do app, porque está inativa e cancelada. Correção
de uma linha, a fazer na leva de equipamentos (eu não mexi, regra 8):

```ts
// app/api/equipamentos/[id]/qrcode/route.ts — no "Vincular um QR existente"
import { MSG_QR_CANCELADO, WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
const qr = await prisma.qrcode.findFirst({ where: { id: parsed.data.qrcodeId, empresaId } });
if (!qr) return NextResponse.json({ erro: "QR Code inválido" }, { status: 400 });
if (qr.canceladoEm) return NextResponse.json({ erro: MSG_QR_CANCELADO(qr.codigo) }, { status: 409 });
// (ou: chamar lib/qrcodes/regras › vincularQrcode(qr.id, id, ctx), a regra única)
```

O `DELETE` dessa rota (desvincular) não precisa de nada: a cancelada já não tem equipamento.

## Decisões de produto

1. **Um jeito só**: QR Codes entrou no framework de ações em massa, sem barra nem rota próprias. As ações da linha
   (Inativar/Reativar) abrem o mesmo modal só com aquela etiqueta. Assim a linha também pede motivo e mostra a prévia.
2. **RBAC**: Inativar, Reativar e Cancelar exigem **QR Codes › gerenciar**, a mesma permissão de gerar, vincular e
   inativar de antes. Não criei uma permissão "cancelar", porque nenhum perfil existente a teria (os perfis estão no
   banco, e mudar exigiria SQL de dado). Exportar segue a regra do framework: ver a lista + Relatórios › Exportar.
3. **Motivo obrigatório** em Inativar e Cancelar (na tela, no lote e no `PATCH` da linha). Reativar não pede motivo.
4. **Reativar limpa** os campos da inativação: eles descrevem a inativação atual. O rastro de quem fez fica no log do
   servidor das ações em massa, como nas outras listas.
5. **Cancelar uma inativa** é permitido e conta na prévia ("delas já estavam inativas"). **Inativar uma cancelada** e
   **cancelar de novo** contam como "já estava" (nada muda). **Reativar cancelada** aparece como "não pôde", com o
   motivo.
6. **Cancelada some da lista padrão**: só aparece no filtro "Canceladas", com motivo, quem, quando e o equipamento que
   tinha. O contador do topo conta só as etiquetas em uso. Selecionada, a cancelada não entra na impressão.
7. **Sem botão "Cancelar" na linha**: é ação rara e irreversível. Para cancelar uma etiqueta só, marque a caixa dela e
   use a barra. A linha ficou com as ações de antes.
8. **"Selecionar todos do filtro" implementado** no servidor com o mesmo filtro puro da tela, inclusive a pesquisa pelo
   nome do equipamento e pelo equipamento que a cancelada tinha. Os dois nunca divergem.
9. **Cancelar é a única ação irreversível do framework**: sempre pede digitar a quantidade, mesmo para uma etiqueta.
   Nada é apagado: a etiqueta fica no banco, cancelada.
10. **O DELETE de `/api/qrcodes/[id]` saiu**: nenhuma tela o usava, e cancelar o substitui guardando o histórico.
11. **Quem/equipamento sem FK** (`*_por_id`, `*_por_nome`, `cancelado_equipamento_id/nome`): é histórico. O nome fica
    como estava no dia, mesmo que o usuário ou o equipamento mudem ou sumam. O SQL também fica mais simples, sem FK nem
    índice.
12. **Leitura na OS e foto do chat**: passaram a ignorar só a **cancelada**. A inativa continua como era nesses dois
    caminhos, para não mudar o comportamento de hoje fora do pedido. A ficha pelo QR do app já ignorava a inativa.
13. **Página pública da cancelada**: 404, igual à inativa (pedido: "como já se faz para inativa").

## SQL

🔵 **Aditivo, ANTES do merge — `prisma/sql/2027-04-01_qrcodes_cancelar.sql`**
- `qrcodes`: `inativado_em`, `inativado_por_id`, `inativado_por_nome`, `inativacao_motivo`, `cancelado_em`,
  `cancelado_por_id`, `cancelado_por_nome`, `cancelamento_motivo`, `cancelado_equipamento_id`,
  `cancelado_equipamento_nome`.
- Só `ADD COLUMN IF NOT EXISTS`, todas anuláveis e sem padrão, numa transação. Sem FK, índice, UPDATE ou enum. As
  linhas existentes ficam com NULL: não canceladas, e as inativas de antes sem motivo registrado.
- Rodar: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-01_qrcodes_cancelar.sql` (depois de
  `2027-03-31_calendario_gaveta.sql`).

Sem SQL opcional: nenhum dado existente precisa mudar.

## Testes

- `qrcodes-cancelar-pg` (PostgreSQL real, rotas de verdade), 14 testes:
  - inativar: 400 sem motivo, sem tocar no banco; grava quem, quando e por quê; o vínculo fica; idempotente.
  - reativar: limpa a inativação.
  - cancelar: 400 sem motivo; solta o equipamento e guarda de qual era; o equipamento ganha etiqueta nova.
  - idempotência e irreversível: "já estava cancelada"; reativar cancelada é recusado.
  - RBAC: só visualizar = 403 em inativar, reativar e cancelar (lote e `PATCH`), mas exporta.
  - multiempresa: id de outra empresa = "não encontrado" e intacto; `PATCH` dá 404; a empresa vizinha não acha.
  - `PATCH`: inativar exige motivo; cancelada recusa reativar, vincular e desvincular (409); o `DELETE` não existe mais.
  - `GET ?vinculado=false` e a lista geral sem a cancelada.
  - página pública (404) e chamado (404, nenhuma OS).
  - leitor do app (por link e por código) e leitura na OS: não reconhecem a cancelada.
  - cadastro em campo: não religa a cancelada; gera número novo e avisa.
  - "todos do filtro" com o filtro da tela (padrão, Canceladas, vínculo, pesquisa) e preso à empresa.
  - CSV com motivo, quem e quando; o administrador faz tudo.
- `qrcodes-cancelar-ui` (happy-dom e puro), 8 testes:
  - o filtro puro e a prévia por ação.
  - a barra mostra só o que o perfil pode (visualizar, + exportar, gerenciar).
  - a contagem aparece antes de confirmar.
  - motivo obrigatório (espaços não contam) e a quantidade digitada no Cancelar.
  - o corpo enviado e o resultado item a item.
  - Canceladas: só no filtro, com motivo, quem e quando, "Era de…", sem ações, fora da impressão.
  - a linha abre o mesmo modal.
  - a barra sem prévia (clientes) continua igual.
- `sql-qrcodes-cancelar` (PostgreSQL real), 3 testes: o SQL roda 3× por cima de linhas, é aditivo (só `ADD COLUMN IF
  NOT EXISTS`, nada de UPDATE, FK ou índice) e fica igual ao `prisma db push`.
- Atualizados de propósito:
  - `padronizacao-leva4a-pg`: inativar pelo `PATCH` agora pede motivo; saiu o caso do `DELETE`.
  - `padronizacao-leva4a-ui`: a linha abre o modal da barra (motivo); "Imprimir" está na barra; a seleção é a das
    ações em massa; a recusa 403 é testada no desvincular.
  - `leva-i2d-ui`: a linha da lista no formato novo.
  - `rotas-cadastros`: saiu o `DELETE qrcode`.
- Rodados:
  - os 3 arquivos novos (25 testes) passaram.
  - os vizinhos de QR e de ações em massa passaram: acoes-massa, padronizacao-leva4a, rotas-cadastros, ux6-qr, qr-leitor,
    scanner-qr-ui, modulos-equip, cadastro-campo-pg, leva-i2d.
  - todos os que citam os arquivos alterados passaram: 42 arquivos sem Postgres (1.374 testes) e 17 com Postgres (200
    testes). Os de despoluição e ratchet estão nesses 42.
  - Um teste sem relação com QR (`orcamento-materiais-ui`) falhou por tempo com a máquina carregada e passou sozinho.
  - `npm run typecheck`: limpo.
  - `scripts/checar-sql-schema.sh`: ok.
