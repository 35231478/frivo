# Caçada de defeitos — Fiscal (NFS-e, retenções)

Rodada de 22/12/2026, função permanente "caçador de defeitos do financeiro, portal e configurações". Testes na base de
QA (dados fictícios). Os prints de antes e depois, em 1440 e 390, estão em `docs/varredura/prints/cacada-fiscal/`.

## Corrigidos neste PR

### F-1 — "Total do período" da central de notas contava a fatura duas vezes (médio)

**Onde:** `components/fiscal/notas-central.tsx` › `totalDoPeriodo`.

**Como reproduzir (antes):**
1. Fatura de R$ 1.000,00 em dezembro.
2. Emita a NFS-e e faça a prefeitura rejeitar a primeira. Emita de novo e a segunda é autorizada.
3. Abra Financeiro › Notas fiscais › Dezembro de 2026. "Com falha" mostra R$ 1.000,00 e "Emitidas" mostra R$ 1.000,00, mas "Total do período" mostra R$ 2.000,00 para uma fatura de R$ 1.000,00.

O mesmo acontece sem reemitir: a fatura da nota com falha continua em "Em aberto", porque só uma nota viva tira a fatura de lá, e o total somava o aberto e a falha. No print da base de QA, com as notas de 2.000 e 1.000 emitidas e uma de 1.000 rejeitada, o total dava R$ 4.000,00 para R$ 3.000,00 emitidos.

**Correção:** o total passa a ser em aberto + em transmissão + emitidas. As notas com falha ficam de fora, como já ficavam as canceladas, e a dica do card diz isso.

**Teste:** `tests/unit/nfse-central-ui.test.ts`, com o card na tela e o caso "rejeitada e reemitida".

**Prints:** `antes|depois-central-total-do-periodo-{1440,390}.png`.

### F-2 — O Contador (somente leitura) tirava do sino os avisos das notas (médio)

**Onde:**
- `lib/nfse/central-server.ts` (`carregarCentral`, `detalheNota`);
- `app/(dashboard)/financeiro/notas-fiscais/page.tsx`;
- `app/api/fiscal/notas/route.ts`;
- `app/api/fiscal/notas/[id]/route.ts`.

**Como reproduzir (antes):**
1. Uma NFS-e é rejeitada e o aviso aparece no sino de quem cuida do fiscal.
2. O Contador convidado (perfil Contador, com Financeiro › Fiscal para ver) abre Notas fiscais, ou a nota.
3. O aviso some do sino da empresa inteira. Uma leitura gravava `avisoVistoEm`, e o responsável nunca chega a ver a rejeição.

**Correção:** em somente leitura, a central, o detalhe e a lista de notas da fatura não marcam o aviso como visto. Quem cuida do fiscal continua tirando o aviso ao abrir.

**Teste:** `tests/unit/nfse-central-pg.test.ts`, no caso "somente leitura (Contador)…". Cobre a página, o detalhe e a lista da medição com o Contador, e depois com o usuário do fiscal.

**Prints:** não há o que fotografar. A tela é a mesma, e a diferença está no sino de outra pessoa.

### F-3 — Retenções da fatura mudavam depois de a NFS-e sair (médio)

**Onde:**
- `app/api/medicoes/[id]/retencoes/route.ts`;
- `app/(dashboard)/financeiro/faturas/[id]/page.tsx`;
- `lib/financeiro/retencoes.ts` › `bloqueioRetencoesPorNota` e `bloqueioRetencoesDaFatura`. A regra da tela saiu da página para uma função testável.

**Como reproduzir (antes):**
1. Fatura com ISS retido de 5% e a NFS-e autorizada com esse ISS.
2. Abra a fatura › Retenções, mude para 2% (ou desmarque) e clique em Salvar retenções.
3. A conta a receber passa a cobrar outro líquido, mas a nota autorizada continua com 5%. O que a nota diz não bate mais com o que se cobra.

O mesmo acontece com a nota ainda na prefeitura (Em transmissão).

**Correção:** com uma NFS-e emitida, a tela mostra "NFS-e emitida: cancele a nota para mudar as retenções." e a API devolve 409. Em transmissão, a mensagem é "espere a resposta da prefeitura". Nota cancelada ou rejeitada não segura a mudança. É a mesma trava que já existia para boleto emitido, e segue o Conta Azul, onde a retenção muda depois de cancelar a nota.

**Testes:**
- `tests/unit/faturamento-travas-pg.test.ts`, no caso "retenções: recusas…". Cobre em transmissão (409), emitida (409, sem gravar) e cancelada (200).
- `tests/unit/retencoes.test.ts`, no caso "bloqueioRetencoesDaFatura". Cobre a mensagem da tela; o primeiro print do "depois" mostrou "várias contas" no lugar da nota, por precedência de operador.

**Prints:** `antes|depois-fatura-retencoes-com-nota-{1440,390}.png`. No "antes", o editor aberto com Salvar retenções. No "depois", a linha travada com a dica aberta.

### F-4 — Relatório de retenções (e a DRE) contavam a mesma fatura em dois meses (médio)

**Onde:** `lib/financeiro/relatorio-retencoes-server.ts` › `retencoesDoPeriodo`. É a mesma busca da DRE, então a dedução de retenções da DRE também dobrava.

**Como reproduzir (antes):**
1. Fatura de R$ 3.000,00 com ISS retido de 5% e duas contas a receber, uma com competência em novembro e outra em dezembro. Isso acontece, por exemplo, na fatura única de contratos.
2. Abra Relatórios › Retenções em novembro e depois em dezembro. A fatura aparece nos dois meses, com os R$ 150,00 inteiros em cada um, e o ano soma R$ 300,00.

**Correção:** a fatura entra uma vez, pela primeira conta dela. A regra é a mesma em qualquer período. Antes valia a primeira conta dentro do período consultado.

**Teste:** `tests/unit/relatorio-retencoes-pg.test.ts`, no caso "fatura com contas em meses diferentes…". Cobre maio, junho e o ano.

**Prints:** `antes|depois-relatorio-retencoes-dezembro-{1440,390}.png`. No "depois", a fatura QA-F4 fica só em novembro.

**Também corrige a DRE por centro de custo.** Ela chama a mesma `retencoesDoPeriodo`, mas só com o mês da tela. Por isso pegava a conta de dezembro como "primeira" e, na base de QA, mostrava em dezembro Deduções −250,00 e Outras receitas 45.168,45. A DRE do mesmo mês mostrava −100,00 e 45.018,45. O resultado era igual nas duas, mas os R$ 150,00 contavam em novembro e de novo em dezembro. Com a correção, a DRE por centro de custo de dezembro mostra −100,00 e 45.018,45, igual à DRE (conferido na base de QA).

### F-5 — Data de autorização sem fuso lida como hora do servidor (médio-baixo)

**Onde:** `lib/nfse/nota.ts` › `lerData`, usada na consulta e no webhook do PlugNotas.

**Como reproduzir (antes):** uma resposta com `"dataAutorizacao": "2026-10-31T22:30:00"`, sem fuso, era lida pelo `new Date` como hora do servidor, que é UTC na Vercel. A nota autorizada às 22:30 de 31/10 em Brasília ficava gravada como 19:30. Só com o dia (`"2026-10-31"`), caía às 21:00 de 30/10, no dia e às vezes no mês errados da central e do relatório. O formato brasileiro (`31/10/2026 22:30`) já era lido como Brasília.

**Correção:** data sem fuso é hora de Brasília. Data com `Z` ou com offset continua como veio, e data inválida continua recusada.

**Teste:** `tests/unit/nfse-nota.test.ts`, no caso "lerData: sem fuso é hora de Brasília".

**Prints:** não há tela. É a leitura da resposta do PlugNotas.

## Registrados (regra de negócio ou emissão: só registro, com recomendação)

### D-xx — Nota de homologação tem efeito de nota real (alto)

**Onde:**
- `lib/nfse/emissao-server.ts` › `efeitosAutorizacao` e trava de itens ocupados;
- `lib/nfse/central-server.ts` (cards);
- `lib/nfse/nota.ts` › `STATUS_VIVOS` / `whereMedicaoSemNota`.

**O que acontece:**
- Com o emissor em homologação, a nota de teste autorizada grava o número na fatura, muda a fatura para "NF emitida" e libera a cobrança.
- Ela também ocupa os itens: a nota de produção da mesma fatura é recusada com "Outra emissão desta medição acabou de começar".
- Ela conta em "Emitidas" e no total da central quando o filtro de ambiente está vazio.

**Recomendação:**
- Nota de homologação não deve gravar número nem status na fatura, nem liberar a cobrança.
- Ela não deve ocupar itens para produção, e deve ficar fora dos cards quando o filtro for "Todos". A central pode mostrar só a etiqueta "Homologação".
- Até a decisão, quem testa em homologação precisa cancelar a nota de teste antes de emitir a de produção.
- Mexe na emissão, por isso fica só registrado.

### D-xx — ISS retido da NFS-e vem do cadastro do serviço, não da fatura (alto)

**Onde:** `lib/nfse/servico.ts` (`iss.retido: !!s.issRetido`) e `lib/nfse/nota.ts` (agrupamento) × `lib/financeiro/retencoes.ts` (as retenções da fatura que a conta cobra).

**O que acontece:** quem desmarca o ISS retido na fatura, ou marca sem o serviço reter, emite uma nota que diz outra coisa. A conta cobra o líquido de um jeito e a nota informa à prefeitura de outro.

**Recomendação:** a emissão deve usar as retenções gravadas na fatura (ISS retido e alíquota), como faz o Conta Azul, que leva para a nota as retenções do lançamento. O cadastro do serviço continua só sugerindo ao montar a fatura. Com o F-3, a fatura não muda mais depois de a nota sair, então a divergência fica restrita ao momento da emissão.

**Corrigido (mês de quem emite nota, 24/12):** cada serviço retém o seu na fatura, na conta a receber, na nota e nos relatórios (`lib/financeiro/retencao-por-servico.ts`). A retenção mudada à mão na fatura também vai para a nota.

### Leve — "Gerar URL" do webhook em duas abas

**Onde:** `lib/nfse/webhook-server.ts` (linhas 67–84).

**O que acontece:** dois cliques ao mesmo tempo podem gravar dois segredos, e o PlugNotas fica com o primeiro. As notificações passam a ser recusadas até gerar de novo. O efeito é baixo e a correção é repetir o clique. Recomendação: gravar com `updateMany` condicionado ao segredo anterior.
