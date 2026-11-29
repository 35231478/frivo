# PMOC — Ocorrências automáticas

**Princípio do produto:** o que o técnico registra em campo vai sozinho para todos os lugares onde deveria estar; ninguém digita duas vezes. Tudo que acontece com um equipamento coberto por um plano vigente precisa estar no PMOC.

Continuação de `docs/pmoc-ocorrencias.md`, que tinha duas pontas soltas: a "Atenção" do app virar ocorrência (feita aqui) e gerar orçamento/OS a partir da ocorrência (o próximo PR).

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-13_pmoc_ocorrencias_automaticas.sql`. Roda **antes** do merge.

**Fora deste PR:** `lib/pmoc-documento*` e o relatório mensal são da outra nuvem e não foram tocados. Eles já leem `pmoc_ocorrencias`, então as automáticas entram no documento como as outras.

## Quando um equipamento está coberto

O equipamento está **no plano**, **ativo** e é **do cliente do plano**. O plano está **publicado, ativo, já começado e não expirado** no dia que conta:
- na resposta do checklist, o dia da resposta;
- na OS, o dia da abertura (a do chamado, quando há).

Com mais de um plano (não deveria acontecer: B-1), vale o que vence por último. Isso vale por empresa: o plano de outra empresa nunca entra.

## 1. A "Atenção" do checklist (app)

**O que vira ocorrência:** a resposta **Atenção** de um item, ou a **medição fora da faixa** (não conforme), num equipamento coberto. Ela nasce assim:

| Campo | Valor |
|---|---|
| Origem | **APP** (selo "App" na lista) |
| Plano | o vigente que cobre o equipamento |
| Equipamento, OS e atividade | os da resposta |
| Descrição | "Limpeza dos filtros: Atenção — " + a observação do técnico. Na medição: "Pressão de sucção: 45 psi, fora da faixa (60 a 80 psi)". |
| Foto | a foto do item, quando há (só imagem de até 3 MB, o limite do anexo) |
| Gravidade | **Média** (o técnico não escolhe; o escritório ajusta) |
| Situação | **Aberta** |
| Quem registrou | o técnico |

**Enquanto o escritório não mexer nela ("nova"):**
- a observação e a foto que o técnico completar depois chegam sozinhas;
- se o técnico **corrigir a resposta para conforme** (OK, Não se aplica ou a medição dentro da faixa) antes de concluir, a ocorrência é **desfeita**. A trilha do plano registra "Ocorrência desfeita".

**Depois que o escritório mexer nela:** nada disso acontece mais.

**Idempotente:**
- A ocorrência é única pela resposta (`checklist_resposta_id`).
- O reenvio da fila offline (a mesma operação) é devolvido pela própria fila.
- Outro envio com a mesma resposta acha a ocorrência que já existe.
- Dois envios ao mesmo tempo: o segundo é ignorado (chave única).

**Onde está o gancho:** `responderItem` (inclusive o ΔT que se recalcula), `adicionarFoto` e `removerFoto` (a foto de item), em `lib/execucao/acoes.ts`. Valem para o app (fila de sincronização) e para o escritório (as rotas de execução da OS).

## 2. A OS corretiva ou o chamado

**O que vira ocorrência:** toda OS que **não é a preventiva do próprio cronograma**: a OS manual, o chamado do portal, o chamado do QR e a OS gerada de orçamento.
- **A preventiva do cronograma** fica de fora: ligada a uma execução do plano ou com o período "PMOC:…".
- **A recorrente de contrato** (origem RECORRENTE) também fica de fora. É preventiva programada, não um problema. Ver as decisões.
- **O pedido de orçamento pelo QR** não é chamado e não gera.

**Uma por equipamento coberto** da OS: o equipamento da OS e os das atividades. Equipamento sem plano não gera nada.

| Campo | Valor |
|---|---|
| Origem | **OS** (selo com o número, que leva à OS) |
| Data | a abertura (do chamado, quando há) |
| Descrição | o problema relatado (a descrição da OS) |
| Gravidade | pela prioridade da OS: Baixa → Baixa, Normal → Média, Alta e Urgente → Alta, Crítico → Crítica |

**A situação segue a OS:**

| OS | Ocorrência |
|---|---|
| Aberta, aguardando, agendada | Aberta |
| Em andamento, pausada, aguardando peça | Em andamento |
| Concluída | Resolvida: a data da conclusão e o que foi feito (o resumo de cada atividade concluída e a observação do equipamento) |
| Reaberta | volta (e a resolução sai) |
| Cancelada | **sai** da lista e do documento; fica nas "Excluídas" e na trilha ("Ocorrência retirada (OS cancelada)"). Se a OS for reaberta, a que o escritório não tinha mexido volta. |

**O escritório manda:**
- **Editar a ocorrência** (qualquer campo): o texto não segue mais a OS.
- **Resolver, reabrir ou mudar a situação à mão:** a situação e a resolução não seguem mais a OS.
- **Ocorrência manual já ligada à mesma OS e equipamento:** a automática não é criada (nada duplicado).
- **Equipamento que sai da OS:** a automática dele sai também, se o escritório ainda não mexeu nela.

**Idempotente e sem corrida:** cada OS é processada sob uma trava (`pg_advisory_xact_lock`). Recalcular sem mudança não grava nada.

**Onde estão os ganchos:**
- `sincronizarStatusOs`, por onde passam a criação, as atividades, o início, a conclusão e a reabertura;
- o `PUT` da OS (status à mão, descrição, equipamento);
- `cancelarOs` (excluir e as ações em massa);
- a criação do chamado no portal e no QR.

Nenhum gancho derruba quem chamou: um erro na ocorrência vai para o log, e a resposta do técnico ou a OS seguem.

## O escritório: o selo, a "nova" e o sino

**Na lista do plano:**
- o selo **App**, ou o **número da OS** com o link;
- a pílula **"Nova"** na automática em que o escritório ainda não mexeu.

**Sino e Pendências:** só a automática **nova** de gravidade **Alta ou Crítica**, não resolvida, de plano ativo ("Ocorrência nova Alta ou Crítica no PMOC"). O toque leva à aba Ocorrências do plano da mais recente. As outras ficam só na aba.

**Quando sai do sino:** depois que o escritório mexe na ocorrência (editar, resolver, excluir).

## Trazer do período (o retroativo)

A automação não é retroativa. No plano, o botão **"Trazer do período"** (PMOC › Editar) abre a **prévia**: as respostas Atenção (ou fora da faixa) e as OS corretivas/chamados dos equipamentos cobertos, da **vigência do plano até hoje**, que ainda não viraram ocorrência.

**O que não entra:** a preventiva, a cancelada, a de antes da vigência e a já ligada a uma ocorrência.

**Ao confirmar:**
- cria todas, com o mesmo texto da automação, uma linha no histórico ("Ocorrências trazidas do período") e quem trouxe;
- elas nascem **vistas**: foi o escritório que trouxe, então não vão ao sino;
- a situação das que vieram de OS continua seguindo a OS.

**Trazer de novo** não duplica nada.

## O selo do checklist: App ou Checklist

A Atenção que vem do **app do técnico** (a fila de sincronização) ganha o selo **App**. A que o **escritório** marcou preenchendo o checklist da OS (as rotas de execução da OS) ganha o selo **Checklist** (origem `CHECKLIST`). As duas seguem as mesmas regras: a observação e a foto acompanham, e corrigir para conforme desfaz a que ninguém viu.

No **"Trazer do período"** a resposta antiga não guarda de onde veio. Por isso:
- respondida por um **técnico**: App;
- respondida por outro perfil: Checklist.

## Gerar o orçamento e a OS corretiva a partir da ocorrência (item 3)

Na linha da ocorrência, enquanto ela não tem o que gerar, aparecem os botões **"Gerar orçamento"** e **"Gerar OS corretiva"**.

| Botão | Permissão | O que faz |
|---|---|---|
| Gerar orçamento | PMOC › Editar **e** Orçamentos › Criar | Cria o orçamento em **rascunho** com o cliente e o local do plano (o local do equipamento, quando é do cliente), o nome "Correção — equipamento" e a descrição. Leva ao orçamento para completar os itens. |
| Gerar OS corretiva | PMOC › Editar **e** OS › Criar | Pede **quem executa** e a data (opcional), como toda OS nova. Cria a OS com o cliente, o local, o **equipamento** (na OS e na atividade) e a descrição. A **prioridade vem da gravidade**: Baixa → Baixa, Média → Normal, Alta → Alta, Crítica → Crítico. Leva à OS. |

**A descrição** do orçamento e da OS é a da ocorrência, com o equipamento e o nome do plano.

**O vínculo:**
- fica gravado na ocorrência (`orcamento_id`, `os_corretiva_id`);
- a linha mostra **"Orçamento ORC-… · situação"** e **"OS corretiva OS-… · situação"**, com o link. A situação é a de agora, a da tabela deles.

**Uma ocorrência gera no máximo um orçamento e uma OS corretiva:**
- gerar de novo responde 409 com o que já existe;
- dois cliques ao mesmo tempo não geram dois, porque a ocorrência fica travada durante a geração.

**Gerar é mexer na ocorrência:** ela deixa de ser "nova" e sai do sino. O histórico do plano registra "Orçamento gerado da ocorrência" e "OS corretiva gerada da ocorrência".

**Não duplica:** a OS gerada da ocorrência, e a OS que nascer do orçamento gerado dela, **não viram outra ocorrência automática**, porque o problema já está registrado nesta.

**Desempenho do técnico:** a OS gerada de uma ocorrência é serviço previsto, não **retorno**. É a regra que já existia para a `os_corretiva_id`, que agora passa a ser preenchida.

**Isolamento:**
- plano ou ocorrência de outra empresa: 404;
- ocorrência excluída ou plano inativo: 409;
- sem a permissão: 403, e o botão não aparece. A lista diz o que quem vê pode gerar.

**Rotas:**
- `POST /api/pmocs/[id]/ocorrencias/[ocorrenciaId]/orcamento`;
- `POST /api/pmocs/[id]/ocorrencias/[ocorrenciaId]/os`, com `{ execucao }`.

Servidor: `lib/pmoc-ocorrencias-gerar-server.ts`. Sem SQL novo: as colunas já existiam.

## Desempenho do técnico

A regra "quem registrou o problema no serviço anterior não é penalizado pelo retorno" usa as ocorrências.
- **A da OS (origem OS)** é o problema que o **cliente** relatou, não um registro do técnico, por isso não conta.
- **A do app** conta.

## Banco

`prisma/sql/2027-03-13_pmoc_ocorrencias_automaticas.sql`: duas colunas em `pmoc_ocorrencias`.

| Coluna | Para quê |
|---|---|
| `vista_em` (opcional) | Quando o escritório mexeu na automática pela 1ª vez. Até lá ela é "nova". |
| `situacao_manual` (padrão false) | O escritório mudou a situação ou a resolução à mão: elas não seguem mais a OS. |

As linhas que já existem ficam como estão: são manuais, e a automação só toca as de origem APP ou OS. A origem "OS" é texto, então não precisa de SQL.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-13_pmoc_ocorrencias_automaticas.sql
```

## Mutação

41 mutantes: 38 mortos e 3 equivalentes.
- **Os três equivalentes:**
  - "desfazer só a não vista" e "o texto só até vista": a gravação tem a mesma guarda no banco (`vista_em` nulo no `where`); a conferência antes só poupa uma escrita;
  - "o envio duplicado ao mesmo tempo": a corrida não se força num teste.
- **Os sobreviventes da 1ª rodada ganharam casos no teste:**
  - plano que ainda não começou;
  - equipamento do plano inativo;
  - OS de outro cliente;
  - a foto antes da Atenção;
  - a ocorrência vista que não volta com a OS reaberta;
  - a resposta antes da vigência;
  - o ΔT calculado.

**Mutação do item 3 e do selo:** 25 mutantes, 25 mortos. Os dois que sobreviveram na 1ª rodada ganharam casos no teste:
- o orçamento sem "Orçamentos › Criar", com a OS liberada;
- a ocorrência que já tem o orçamento mostra só o botão da OS.

## Prints

Em `docs/prints/pmoc-ocorrencias-auto/`, com dados fictícios, em 390 px e 1366 px:
- 01: a aba Ocorrências com os selos (OS e App), a "Nova" e uma manual;
- 02: o "Trazer do período" com a prévia;
- 03: as Pendências com "Ocorrência nova Alta ou Crítica no PMOC".
- 04: o orçamento e a OS corretiva gerados, com a situação deles; o selo Checklist; os botões "Gerar orçamento" e "Gerar OS corretiva";
- 05: o diálogo "Gerar OS corretiva" (quem executa e a data);
- 06: o diálogo "Gerar orçamento".

## Onde está no código

- Regras puras: `lib/pmoc-ocorrencias-auto.ts`
- Servidor: `lib/pmoc-ocorrencias-auto-server.ts`
- Rota do "Trazer do período": `app/api/pmocs/[id]/ocorrencias/periodo/route.ts`
- Tela: `components/pmoc/pmoc-ocorrencias.tsx`
- Testes:
  - `tests/unit/pmoc-ocorrencias-auto-pg.test.ts`: PostgreSQL real, a fila do app (offline incluído), a OS do escritório, o portal e o trazer;
  - `pmoc-ocorrencias-auto.test.ts`: regras puras;
  - `pmoc-ocorrencias-ui.test.ts`: tela;
  - `sql-pmoc-ocorrencias-auto.test.ts`: SQL;
  - `desempenho-pg.test.ts`: o caso da origem OS.
