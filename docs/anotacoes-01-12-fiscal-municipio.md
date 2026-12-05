# Anotações de 01/12 — B. Fiscal: ISS por município

ISS por município no modelo do Conta Azul: cada empresa cadastra a regra fiscal das cidades onde presta serviço
(alíquota de ISS, ISS retido e as retenções federais que valem lá). A NFS-e e as retenções do faturamento passam a usar a
cidade do **local de prestação**. Quando o município não está na tabela, vale o que já está no cadastro do serviço (o
padrão de hoje).

🟡 **SQL de deploy (aditivo, rodar ANTES do merge):** `prisma/sql/2027-03-29_iss_municipios.sql`
- Cria **uma** tabela, `iss_municipios`, e um índice único `(empresa_id, chave)`. Não mexe em nenhuma tabela, coluna,
  linha ou enum existente. Idempotente (`IF NOT EXISTS`, testado rodando 3×).
- A tabela nasce **vazia**: até alguém cadastrar uma cidade, nada muda para ninguém.

---

## Levantamento (antes de mexer)

| O quê | Onde estava | O que o código fazia |
|---|---|---|
| Dados fiscais do serviço | `Servico` (`aliquotaISS`, `issRetido`, `retIr…retInss`, `aliquotaIR…INSS`), tela `components/servicos/secao-fiscal-servico.tsx` | Uma regra só por serviço, valendo em qualquer cidade. |
| ISS da empresa | `Configuracao.issAliquota` | Alíquota usada quando o serviço não tem a própria. |
| NFS-e | `lib/nfse/emissao-server.ts` (`carregar` → `itensDe`) → `agruparNotas` / `servicoPlugNotas` (`lib/nfse/nota.ts`, `lib/nfse/servico.ts`) | O item leva o serviço do cadastro; as notas se agrupam por código/alíquota/retido. |
| Retenções herdadas | `lib/financeiro/retencoes-server.ts` (`retencoesHerdadas`), chamada pelo "Faturar" (`faturar-server.ts`) e pela medição do contrato (`medicao-contrato-server.ts`); sugestão na tela da medição (`financeiro/medicoes/[id]`); prévia do contrato (`previaCobrancaContrato`) | Retém o que o cadastro do serviço marca. |
| Local de prestação | `OrdemServico.unidadeId`, `Orcamento.unidadeId`, `ContratoUnidade`, `Unidade.cidade/estado`, `Cliente.cidade/estado` | Já existia em cada lugar; nada fiscal olhava para ele. |

## O que mudou

### Cadastro: Dados fiscais › ISS por município
- Seção nova abaixo do emitente, na mesma tela (`Configurações › Dados fiscais` e `Financeiro › Fiscal`). Permissão:
  **Financeiro › Fiscal (NFS-e)**, a mesma dos Dados fiscais, conferida na tela e em cada rota
  (`/api/fiscal/iss-municipios`, `/api/fiscal/iss-municipios/[id]`).
- Uma linha por cidade com o resumo ("ISS 2% retido · retém IR, CSLL"), editar e tirar. Formulário: cidade, UF, alíquota
  de ISS (vazia = a do serviço), ISS retido, reter IR/PIS/COFINS/CSLL/INSS, observação.
- A mesma cidade não entra duas vezes na empresa: a chave ignora acento, maiúscula e espaços ("Campinas" = "CAMPINAS ").
- No cadastro do serviço, um aviso na Tributação: "o que está aqui é o padrão; onde a cidade tem regra própria, vale a
  da cidade".

### Onde a regra vale (um jeito só: `servicoNoMunicipio`)
- **Local de prestação** de cada linha, nesta ordem: local da OS → local do orçamento → local do contrato (só quando
  todos os locais do contrato ficam na mesma cidade) → cidade do cliente.
- **NFS-e**: a alíquota e o ISS retido da cidade vão para a nota. Itens de cidades com regra própria saem em **notas
  separadas** (rótulo "Código 14.01 · ISS de Campinas/SP"). Sem regra, a chave do grupo é exatamente a de antes (as notas
  já gravadas guardam essa chave).
- **Retenções herdadas**: "Faturar" (OS e orçamento), medição mensal do contrato (cada linha com o seu contrato, também
  na fatura única), a sugestão da tela da medição e a prévia "Cobrança − retenções = cobrado" do formulário do contrato
  (com os locais escolhidos, mostra "pela regra de Campinas/SP").

---

## Decisões de produto

1. **A regra da cidade é completa.** Quando a cidade está na tabela, ela decide ISS retido e as cinco retenções federais
   (marcado ou não). Não é um "acréscimo" ao serviço: assim o que se vê na tabela é o que acontece.
2. **Alíquota de ISS vazia na cidade = a do serviço** (e, sem ela, a da empresa, como já era). Para quem só quer dizer
   "aqui o ISS é retido" sem repetir a alíquota.
3. **A alíquota das retenções federais continua no serviço.** IR, PIS, COFINS, CSLL e INSS são federais: a cidade só diz
   se retém. Se a cidade marca "reter CSLL" e o serviço não tem alíquota de CSLL, a retenção não entra (o mesmo
   comportamento de hoje para retenção sem alíquota) — a tela avisa que a alíquota vem do serviço.
4. **Código LC 116, código municipal, CNAE e tributação (tributável/isento/imune…) continuam do serviço.** A anotação
   pede alíquota e retenções. Tributação por cidade (ex.: "tributável fora do município") e código de tributação
   municipal diferente por cidade ficam para quando houver o caso.
5. **Ordem do local de prestação**: OS → orçamento → contrato → cliente. O local da OS é onde o técnico foi; o contrato
   só decide quando todos os locais dele ficam na mesma cidade (contrato com locais em cidades diferentes e linha sem OS
   cai na cidade do cliente). Fatura única com vários contratos: cada mensalidade usa o local do seu contrato.
6. **Uma nota por cidade com regra própria.** Itens de Campinas e de São Paulo na mesma medição saem em notas separadas
   quando Campinas tem regra; sem regra nenhuma, o agrupamento é o de sempre.
7. **A cidade de incidência não é enviada ao PlugNotas neste PR.** A nota continua sendo emitida pelo município do
   emitente, como hoje; muda a alíquota e a retenção. Mandar o município de incidência depende de confirmar o campo com
   o PlugNotas/prefeitura (próximo passo, se precisar).
8. **Nada muda no que já foi feito.** Tirar ou mudar uma cidade vale para as próximas notas e faturas; medição, fatura e
   nota já gravadas ficam como estão (as retenções gravadas na medição continuam as dela).
9. **Orçamento**: o ISS mostrado no orçamento continua o da empresa (o orçamento não destaca imposto por cidade).
10. **Código IBGE** é opcional e só informativo nesta leva (a cidade é reconhecida pelo nome + UF).

## Testes

- `tests/unit/sql-iss-municipios.test.ts` (Postgres real): cria só a tabela, vazia; nenhuma tabela existente muda;
  idempotente (3×); a mesma cidade não repete na empresa (repete em outra); apagar a empresa leva as dela; o arquivo só
  acrescenta; igual ao `prisma db push`.
- `tests/unit/iss-municipio.test.ts`: chave da cidade; ordem do local; local único do contrato; serviço com/sem regra;
  retenção pela cidade; NFS-e separando por cidade e mantendo a chave de antes sem regra; validação e resumo.
- `tests/unit/iss-municipio-pg.test.ts` (Postgres real, rotas reais): CRUD, validação, repetição com/sem acento,
  **multiempresa** (lista só a dela; editar/tirar a de outra = 404; OS de outra empresa não empresta o local),
  **RBAC** (sem Financeiro › Fiscal = 403); retenção herdada em cada degrau do local (OS, orçamento, contrato de local
  único, contrato misto, cliente); prévia da NFS-e com uma nota por cidade; prévia do contrato com os locais escolhidos;
  tirar a cidade volta ao padrão; sem tabela, tudo como antes.
- `tests/unit/iss-municipio-ui.test.ts` (tela): vazia explica o padrão; incluir manda a regra; erro do servidor aparece
  e o formulário fica; editar abre preenchido e grava por PUT; tirar pede confirmação (cancelar não apaga).
- Ajustados de propósito: `contrato-form-ui` (a prévia do contrato agora manda o cliente e os locais) e
  `padronizacao-leva8c` (a emissão da NFS-e e o agrupamento das notas mudaram de propósito; registrado na lista).

Prints: não foram gerados neste PR.

---

## Teste de campo 05/12 (R3): local dos equipamentos

Caso: OS aberta sem escolher o local, com os equipamentos de uma unidade em outra cidade. O local de prestação caía na
cidade do cliente.

**Ordem do local de prestação agora** (`locaisDasLinhas`, em `lib/fiscal/iss-municipio-server.ts`):

1. local da OS;
2. local dos equipamentos da OS (os vinculados às visitas não canceladas e o equipamento principal), só quando todos
   ficam na mesma cidade;
3. local do orçamento (o da linha ou o que gerou a OS);
4. local do contrato (só quando todos os locais dele ficam na mesma cidade);
5. cidade do cliente.

- O **tomador** da nota continua com o endereço do cliente.
- A tela "Emitir NFS-e" mostra em cada nota "Local da prestação: Cidade/UF". Quando a cidade não está na tabela, diz
  "ISS do cadastro do serviço".
- Continua valendo a decisão 7: o município de incidência não vai ao PlugNotas, e a tributação continua a do serviço.

**O que o sistema NÃO decide** (fica com o dono e o contador):

- Quais itens da LC 116 têm o ISS devido no local da prestação (art. 3º, ex.: 7.02, 7.05, 7.10, 7.11, 7.12, 7.16,
  7.17, 7.18, 7.19, 11.02, 16.01) e quais ficam no estabelecimento do prestador (regra geral do art. 3º, caput, ex.:
  14.01 e 14.06). A tabela "ISS por município" vale para todo serviço com local na cidade; o sistema não separa por
  item.
- Cadastrar cada cidade atendida na tabela, com alíquota e retenção.
- Mandar ou não o município de incidência e a tributação "fora do município" ao PlugNotas (precisa confirmar o campo
  com o PlugNotas e a prefeitura do emitente).

Testes: `tests/unit/r3-iss.test.ts` (ordem e cidades de cada nota), `tests/unit/r3-iss-ui.test.ts` (o texto no modal)
e `tests/unit/r3-iss-pg.test.ts` (Postgres real: cada degrau da ordem, equipamentos em cidades diferentes, visita
cancelada, multiempresa, tomador sem mudança).
