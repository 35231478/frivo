# Contas a receber: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md` e as perguntas em `perguntas.md`.

O Conta Azul é a referência: o Frivo pega o que ele resolve bem (caminho curto, colunas que respondem
"quando entrou e de quem é", ações em lote amplas, inadimplência à vista) e faz com as peças e a identidade
do Frivo, sem copiar tela. Cada parte vira um ou mais PRs de código, na ordem abaixo, e a Nova conta vem
primeiro.

| Parte | O quê | Banco |
|---|---|---|
| 1 | Nova conta a receber: tela nova, competência, código, "1 de 12", repetir, anexo | Sim |
| 2 | Lista: colunas, filtros, conta bancária na barra | Só a previsão (pergunta 2) |
| 3 | Ações da linha e em lote | Não |
| 4 | Gaveta com ações | Não |
| 5 | Inadimplentes e relatórios | Não |
| 6 | Padrão visual e vocabulário (corre junto das outras) | Não |

## Parte 1. Nova conta a receber

### 1.1 Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. Os estados se trocam pelo endereço (`#a-vista`,
`#parcelado`, `#repetir`, `#personalizar`, `#salvar`, `#anexo`) ou clicando no Parcelamento, na chave Repetir
lançamento e nas abas. Prints gerados por `node docs/contas-receber/rascunho/prints.mjs`.

| | 1366 | 390 |
|---|---|---|
| À vista | ![](prints/rascunho-a-vista-1366.png) | <img width="240" src="prints/rascunho-a-vista-390.png"> |
| Parcelado 3x | ![](prints/rascunho-parcelado-1366.png) | <img width="240" src="prints/rascunho-parcelado-390.png"> |
| Repetir lançamento | ![](prints/rascunho-repetir-1366.png) | <img width="240" src="prints/rascunho-repetir-390.png"> |
| Personalizar… | ![](prints/rascunho-personalizar-1366.png) | <img width="240" src="prints/rascunho-personalizar-390.png"> |
| Salvar ▾ | ![](prints/rascunho-salvar-1366.png) | <img width="240" src="prints/rascunho-salvar-390.png"> |
| Anexo | ![](prints/rascunho-anexo-1366.png) | <img width="240" src="prints/rascunho-anexo-390.png"> |

O rascunho mostra só a área de conteúdo; na tela real a barra lateral e o topo continuam como hoje.

**Entrada.** O botão continua "Nova conta" e leva direto a esta tela, sem escolher tipo. Venda de serviço
com nota já tem caminho (Faturar na OS ou no orçamento, medição de contrato) e não ganha um segundo; venda de
produto com nota não existe no Frivo. Um jeito só para cada coisa.

### 1.2 A tela

```
‹ Nova conta a receber
┌ Informações do lançamento ─────────────────────────────────────────────┐
│ Cliente *                                                              │
│ Data de competência * ⓘ │ Descrição *                       │ Valor *  │
│ Categoria *             │ Centro de custo                   │ Código de referência ⓘ │
└────────────────────────────────────────────────────────────────────────┘
┌ Condição de pagamento   [ ] Repetir lançamento ⓘ ───────────────────────┐
│ Desligado: Parcelamento * │ Vencimento * │ Forma de pagamento │ Conta bancária (padrão) │
│   parcelado: + 1º vencimento, Intervalo entre parcelas, "Parcelas (3)"  │
│ Ligado:    Configurações de repetição * (atalhos + Personalizar…)       │
│            Cobrar sempre no │ 1º vencimento * │ Forma │ Conta bancária  │
│            "Recorrências previstas (12)"                                │
└────────────────────────────────────────────────────────────────────────┘
┌ Observações │ Anexo ────────────────────────────────────────────────────┐
└────────────────────────────────────────────────────────────────────────┘
[Voltar]                                              [Salvar | ▾]  (rodapé fixo)
```

No celular: uma coluna (a Descrição vem logo depois do Cliente), as duas colunas curtas lado a lado
(competência e valor; centro de custo e código), e o rodapé fixo com Voltar e Salvar.

#### Regras

**Informações do lançamento**

- **Data de competência**: obrigatória, padrão hoje. ⓘ "Mês a que a receita pertence. O vencimento é quando o
  cliente paga."
- **Descrição**: obrigatória. Sai o "/ referência" do rótulo.
- **Valor**: campo de dinheiro com R$ e vírgula. É um componente novo em `components/ui`, o único para
  dinheiro dali em diante. Com a repetição ligada, o rótulo vira "Valor de cada ocorrência" (como no contas a
  pagar).
- **Categoria**: obrigatória nesta tela. O seletor mostra só as de receita, se a pergunta 5 for sim.
  Continua opcional no servidor para as contas que nascem de fatura, medição e contrato.
- **Centro de custo**: opcional, como hoje.
- **Código de referência**: opcional, até 60 caracteres. ⓘ "Número que o cliente usa para identificar a
  cobrança, como o pedido de compra." Aparece na gaveta da conta e entra na pesquisa da lista.

**Condição de pagamento**

- **Parcelamento**: um seletor só, À vista, 2x … 48x. Sai a dupla de botões "À vista / Parcelado".
- **À vista**: Vencimento obrigatório, padrão igual à data de competência (muda junto enquanto ninguém mexeu
  nele).
- **Parcelado**: o Vencimento vira **1º vencimento** (padrão: competência + 1 mês) e aparece **Intervalo entre
  parcelas** (pergunta 3). A tabela "Parcelas (N)" fica recolhida e mostra "1 de 3", vencimento, valor e a
  soma; continua editável, com a mesma validação do servidor (`motivoPlanoInvalido`).
- **Forma de pagamento**: como hoje.
- **Conta bancária**: já vem a padrão da empresa (#636), com a marca "Padrão". Sem padrão cadastrada, vazia.
- **Repetir lançamento** (chave no título do bloco): ligada, troca o parcelamento pela repetição. Os dois não
  se combinam.
  - **Configurações de repetição**: o mesmo seletor do contas a pagar (`CamposRecorrencia`), com os mesmos
    atalhos e o mesmo **Personalizar…** (a cada N meses; término por ocorrências, por mês/ano ou sem data).
  - **Cobrar sempre no** e **1º vencimento** andam juntos, como no contas a pagar; fim de semana segue o
    ajuste da regra.
  - **Recorrências previstas (N)**: a prévia, com "1 de 12", vencimento, descrição com a competência e valor.

**Observações e Anexo**: duas abas. Anexo aceita PDF e imagem, mais de um arquivo, no armazenamento fora do
banco (`docs/arquivos-fora-do-banco.md`), pelas rotas que conferem empresa e permissão.

**Salvar**

| Botão | Faz | Aviso |
|---|---|---|
| Salvar | Grava e volta para a lista | "Conta a receber criada." / "3 parcelas criadas." / "12 contas a receber criadas." |
| ▾ Salvar e clonar | Grava e reabre a tela com tudo preenchido, menos o anexo | o mesmo |
| ▾ Salvar e nova em branco | Grava e reabre a tela vazia (competência hoje, conta padrão marcada) | o mesmo |
| Voltar | Volta para a lista; com algo digitado, a pergunta de sair sem salvar que já existe (`ProtegerSaida`) | |

Erro de validação fica no campo (padrão `erro-no-campo`), nunca em toast.

### 1.3 O número da conta no conjunto ("1 de 12")

Um formato e uma função só, `rotuloNoConjunto(n, total)` em `lib/financeiro/parcelas.ts`, usada na lista, na
gaveta, no editor de parcelas, na prévia da repetição, no e-mail de cobrança e na instrução do boleto.

| | Parcela | Ocorrência da repetição |
|---|---|---|
| Número da conta | "CR-950/2" (como hoje) | número próprio, "CR-951" (cada ocorrência é uma conta independente) |
| Na descrição gravada | "… 2 de 3" (hoje "— parcela 2/3"; as antigas ficam como estão) | "… mai/2027" (competência, como no contas a pagar) |
| Rótulo na lista e na gaveta | "2 de 3" | "5 de 12" (sem fim: pergunta 1) |
| De onde vem | `parcela_numero` / `parcela_total` (já existem) | `recorrencia_numero` (novo) e o término da regra |

### 1.4 Como a repetição gera as contas

O motor do contas a pagar, espelhado, sem caminho paralelo para as datas:

- a regra guarda o que se repete: cliente, descrição, valor de cada ocorrência, categoria, centro de custo,
  conta bancária, forma de pagamento, código de referência, observação, passo em meses, dia, ajuste de fim
  de semana, início e término;
- cada ocorrência é uma **conta a receber inteira e independente**, "em aberto" (`A_RECEBER`), com número,
  boleto, recebimento e histórico próprios; receber ou cancelar uma não mexe nas outras;
- competência da ocorrência n = competência inicial + (n − 1) × passo; ela vai para a data de competência e
  para `ref_ano`/`ref_mes`;
- com término, nascem todas de uma vez; sem término, 12 meses à frente, e o cron diário
  (`/api/cron/faturar-contratos`) empurra o horizonte, no mesmo passo que já faz isso para as despesas;
- trava contra conta em dobro: índice único (regra, ano, mês), como na despesa;
- editar uma ocorrência pergunta o alcance ("só esta" ou "esta e as próximas em aberto"); cancelar também.
  Conta recebida nunca muda. Isso vem no PR 2 (seção 8).

As funções de data (`somarMeses`, `diaDoMes`, `ajustarFimDeSemana`) e as de regra (`validarRegra`,
`previaDaRegra`, `atalhoDaRegra`, `textoRepeticao`) saem de `conta-pagar-recorrencia.ts` para um módulo comum
`lib/financeiro/recorrencia.ts`, usado pelos dois lados. O servidor de cada lado continua seu.

### 1.5 O que fica de fora da Nova conta

| Item | Por quê |
|---|---|
| Escolher tipo ao abrir (serviço, produto, diversa) | Serviço com nota já tem caminho; produto com nota o Frivo não emite |
| Consulta de crédito do cliente | Integração paga, fora do pedido |
| Parcelamento "1x" | É o À vista com outro vencimento |
| NSU da maquininha | O Frivo não concilia cartão |
| Atalhos de repetição pelo uso recente | Os atalhos são os fixos do contas a pagar, iguais nos dois lados |
| Rateio | Espera a pergunta 6 |

Também fora: nota fiscal, boleto automático por ocorrência (continua pela lista, conta a conta ou em lote) e
a lista por competência (entra na Parte 2, como opção do período).

## Parte 2. Lista

```
Contas a receber                                              [Exportar ▾]  [Nova conta]
[‹ Dezembro de 2026 ›] por Vencimento ▾   [Pesquisar no período      ]  [Conta bancária ▾]  [Mais filtros]
 Vencidos        Vencem hoje       A vencer           Recebidos        Total do período
 R$ 0,00         R$ 0,00           R$ 36.633,36       R$ 0,00          R$ 36.633,36
 0 contas        0 contas          12 contas          0 contas         12 contas
☐ Vencimento  Recebimento  Lançamento                                       Valor    A receber  Situação  ⋮
☐ 15/12/2026  —            Manutenção corretiva: troca do capacitor          616,68     616,68  A vencer
                           Academia Movimento · Serviços avulsos · 1 de 3 · CR-954/1
☐ 10/12/2026  10/12/2026   Contrato de manutenção                            980,00       0,00  Recebido
                           Cond. Bosque dos Ipês · Contratos · Contrato CT-43
```

| Peça | Hoje | Proposta |
|---|---|---|
| Período | Sempre pelo vencimento | "por" Vencimento, Recebimento, Competência ou Criação. Os cards seguem a escolha |
| Conta bancária | "Banco" em Mais filtros, texto livre no campo antigo | Seletor do cadastro na barra (uma, várias ou todas). O texto antigo entra na busca, para as contas velhas que só têm ele. Sai o filtro de texto |
| Busca | Número, descrição, cliente | + código de referência |
| Mais filtros | Cliente, categoria, forma, banco, valor, status, aviso, cancelados | + centro de custo, origem (lançamento manual, contrato, medição, OS ou orçamento, renegociação, repetição), previsão (pergunta 2) |
| Colunas | Vencimento, Nº, Cliente, Descrição, Situação, Valor, Em aberto | Vencimento, **Recebimento**, **Lançamento** (descrição; embaixo cliente · categoria · "1 de 3" · número · origem), Valor, A receber, Situação. Nº, Cliente, Categoria, Centro de custo, Competência e Previsão ficam no "Colunas" para quem quiser separadas |
| Ordenar | Pelos cabeçalhos | O cabeçalho Lançamento ordena por cliente ou descrição |
| Celular | Cartão com valor em verde e a primeira tela sem nenhuma conta | Ver Parte 6 |

**Previsão de recebimento** (se a pergunta 2 for sim): data em que o cliente disse que paga. Opcional, não
mexe no vencimento, no status nem nos juros do boleto; serve para o fluxo de caixa e para a cobrança. Entra
no Editar, no lote e como coluna e filtro.

## Parte 3. Ações da linha e em lote

### 3.1 Linha

O mesmo conjunto de hoje, em grupos, sem item morto. O que não se aplica à conta some do menu, em vez de
aparecer desabilitado com ⓘ.

```
Receber…
Editar
Duplicar
─────────────
Emitir boleto          (ou Baixar boleto, se já emitido)
Enviar cobrança…       (WhatsApp ou e-mail, uma janela)
Emitir recibo          (só recebida)
─────────────
Parcelar
Renegociar             (ou Desfazer renegociação)
─────────────
Estornar recebimento   (só com recebimento)
Cancelar
Excluir
```

- **Duplicar** é novo: abre a Nova conta preenchida com os dados da conta, sem anexo e sem recebimento.
- **Enviar cobrança…** junta os dois itens de hoje (WhatsApp e e-mail) numa janela com o canal e a
  mensagem. Some a linha quebrada em duas.
- Uma lista só de ações por conta, usada pela linha, pelo cartão do celular e pela gaveta (Parte 4).

### 3.2 Lote

| Ação | Hoje | Proposta |
|---|---|---|
| Receber | "Dar como recebido" | "Receber…": data, forma, conta bancária. Só as em aberto; as outras são contadas e ficam de fora |
| Estornar recebimento | Só na linha | Em lote, com motivo |
| Alterar vencimento | "Editar vencimento", por data ou ±dias | O mesmo, renomeado |
| Alterar previsão | Não existe | Pergunta 2 |
| Alterar valor | Não existe | Novo valor ou reajuste em %. Só as em aberto sem recebimento parcial e sem boleto emitido (boleto emitido pede cancelar o boleto antes) |
| Alterar conta bancária | Não existe | Seletor do cadastro |
| Alterar categoria e centro de custo | Não existe | Seletor do cadastro |
| Emitir boletos / Baixar boletos | Só na linha | Emitir para as marcadas sem boleto; baixar todos num PDF só |
| Enviar cobrança | Só na linha | Por e-mail, para as marcadas, uma mensagem por cliente |
| Renegociar | Botão fixo, desabilitado, com aviso laranja permanente | Fica no menu; com clientes diferentes, o aviso aparece só ao clicar |
| Exportar as marcadas | Não existe | CSV e relação em PDF (Parte 5) só das marcadas |
| Cancelar | "Cancelar cobranças", com motivo | "Cancelar contas", com motivo |

Regras do lote, as que já valem hoje para as três ações (`lib/financeiro/acoes-lote.ts`) e passam a valer
para as novas:

- cada ação pega só as contas que a ação da linha aceitaria; as outras entram no resumo com o motivo, que a
  janela mostra antes de confirmar;
- tela e servidor usam as mesmas regras puras: não nasce um segundo caminho;
- cada conta grava no próprio histórico, como se a ação fosse feita nela;
- permissão igual à da ação da linha;
- a peça é comum com o contas a pagar: as ações novas entram para os dois lados quando fizerem sentido lá
  (alterar valor, conta, categoria), com o rótulo de cada lado.

## Parte 4. Gaveta

A gaveta já mostra mais que o Conta Azul. Ela ganha ações e os campos novos:

```
Conta a receber CR-954/1                                        ×
Academia Movimento                               R$ 616,68  A vencer
Manutenção corretiva: troca do capacitor · 1 de 3
[Receber…]  [Emitir boleto]  [Editar]  [⋮]
DADOS DA CONTA   Competência · Vencimento · Previsão · Recebida em · Forma · Conta bancária
                 Categoria · Centro de custo · Código de referência
PARCELAS · RECEBIMENTOS · ANEXOS · DOCUMENTOS · HISTÓRICO
```

- Botões: a ação principal pelo estado (Receber se em aberto; Emitir recibo se recebida), a cobrança e o
  Editar. O ⋮ é o mesmo menu da linha (Parte 3).
- O valor fica na cor do texto; a cor fica só no chip da situação.
- "1 de 3" no lugar de "1/3" e de "parcela 1/3".
- Seção Anexos (Parte 1).

## Parte 5. Inadimplentes e relatórios

### 5.1 Inadimplentes

Página nova em Recebimentos › Inadimplentes. Lê as mesmas contas e a mesma regra de vencida da lista
(`statusVisualReceber`), sem cálculo paralelo.

```
Inadimplentes                                                    [Exportar ▾]
Vencido total R$ 18.400,00 · 9 clientes · 14 contas
Cliente               1–30 dias   31–60     61–90     mais de 90   Total       Maior atraso  ⋮
Academia Movimento    3.950,00    —         —         —            3.950,00    12 dias
Hotel Ipê Real        950,00      4.300,00  —         —            5.250,00    41 dias
```

- Faixas de atraso por coluna; clicar num valor abre a lista de contas filtrada (cliente e vencidos).
- Ações por cliente: ver contas, enviar cobrança de todas, renegociar.
- Considera vencida a conta em aberto com vencimento antes de hoje, como hoje. Perda e cancelada não entram.
- O cliente marcado como inadimplente em Clientes passa a vir desta mesma regra, se já não vier.

### 5.2 Relatórios

O botão "Exportar" vira "Exportar ▾", com a lista filtrada:

| Opção | O quê |
|---|---|
| Planilha (CSV) | O de hoje, com as colunas novas |
| Relação de contas (PDF) | Para imprimir ou mandar ao contador: agrupada por vencimento ou por cliente, com subtotais e o filtro aplicado no cabeçalho. Gerada com o `pdf-lib`, que o Frivo já usa |
| Análise de inadimplentes (PDF) | A tabela da 5.1 |

Relatórios gerais (resultado, DRE) são de outra sessão do financeiro.

## Parte 6. Padrão visual e vocabulário

Vale para Contas a receber e, onde a peça é comum (`CardResumo`, `MenuAcoes`, `PainelTotais`), para todas as
listas que a usam, conferidas no mesmo PR. Regras do `docs/design-system.md` que a lista hoje não cumpre e o
que muda:

| Hoje | Proposta |
|---|---|
| Ícone decorativo ao lado do título | Sai |
| Cada card com ícone de uma cor e ⓘ | Sem ícone. Rótulo, valor em `text-ink`, quantidade em `text-ink-muted`. Só "Vencidos" acima de zero leva o valor em vermelho. Card ativo: borda do acento. A explicação vai no `title`, não num ⓘ por card |
| Valor em verde para conta a vencer | Dinheiro sempre na cor do texto; verde só no chip "Recebido" |
| Celular: título, dois botões, filtros e cinco cards antes da primeira conta | Título com "Nova conta" ao lado; Exportar no ⋮; período e busca numa linha; cards numa faixa de uma linha que rola para o lado; a primeira conta aparece na primeira tela |
| Menu com texto quebrado e centralizado | Item numa linha, alinhado à esquerda; texto longo encurta |
| Aviso laranja fixo na barra do lote | Só quando a ação pedida não serve |

Vocabulário único, o mesmo na lista, nos cards, no painel de totais, na paginação, no lote e na gaveta:

| Uma coisa | Um nome | Sai |
|---|---|---|
| O registro | conta | "cobrança" nos totais, paginação e lote |
| Registrar o dinheiro | Receber… | "Dar como recebido", "Informar recebimento" |
| Desfazer o recebimento | Estornar recebimento | "definir em aberto" |
| Mudar a data | Alterar vencimento | "Editar vencimento" |
| Tirar do jogo | Cancelar contas | "Cancelar cobranças" |
| A conta onde entra o dinheiro | Conta bancária | "Banco", "Banco / conta" |

## 7. Mapa do banco

Tudo aditivo e idempotente, num arquivo novo em `prisma/sql/` no PR de código. Nenhuma coluna existente muda,
nenhum dado é reescrito, nada precisa de preenchimento.

| Tabela | O que entra | Para quê |
|---|---|---|
| `contas_receber` | `data_competencia` DATE, opcional | Data de competência. As contas antigas ficam vazias; onde precisar de uma data, vale o vencimento |
| `contas_receber` | `codigo_referencia` VARCHAR(60), opcional | Código de referência |
| `contas_receber` | `recorrencia_id` TEXT, opcional, FK com ON DELETE SET NULL | A regra que gerou a ocorrência |
| `contas_receber` | `recorrencia_numero` INT, opcional | "5" de "5 de 12" |
| `contas_receber` | índice único (`recorrencia_id`, `ref_ano`, `ref_mes`) | Uma conta por competência da regra. Nulos não conflitam: as contas de hoje não são alcançadas. `ref_ano`/`ref_mes` já existem; o único de contrato (`contrato_id`, `ref_ano`, `ref_mes`) não é afetado, porque a ocorrência não tem contrato, e toda leitura de previsão de contrato filtra pelo contrato |
| `contas_receber` | índice (`empresa_id`, `data_competencia`) | Filtro e relatório por competência |
| `contas_receber_recorrencias` (nova) | a regra (colunas abaixo) | Repetir lançamento |
| `conta_receber_anexos` (nova) | o anexo, no desenho do `OsAnexo` com o arquivo fora do banco | Aba Anexo |
| `categorias_financeiras` | `tipo` TEXT NOT NULL DEFAULT 'AMBAS' (só se a pergunta 5 for sim) | Mostrar só categorias de receita aqui. As existentes ficam "AMBAS": nada some de nenhuma tela |
| `conta_receber_rateios` (nova) | só se a pergunta 6 for sim, em outro PR | Rateio |
| `contas_receber` | `previsao_recebimento` DATE, opcional (só se a pergunta 2 for sim, PR da Parte 2) | Previsão: quando o cliente disse que paga. Não mexe no vencimento nem no status |

Rascunho do SQL (o arquivo de verdade vem no PR de código, com os testes que rodam ele duas vezes sobre o
schema do Prisma, como `sql-contas-pagar-recorrentes.test.ts`):

```sql
BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "data_competencia" DATE;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "codigo_referencia" VARCHAR(60);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "recorrencia_id" TEXT;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "recorrencia_numero" INTEGER;
-- Parte 2, só se a pergunta 2 for sim (pode ir em arquivo próprio no PR da lista):
-- ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "previsao_recebimento" DATE;

CREATE TABLE IF NOT EXISTS "contas_receber_recorrencias" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "categoria_id" TEXT,
    "centro_custo_id" TEXT,
    "conta_bancaria_id" TEXT,
    "forma_pagamento" "FormaPagamento",
    "codigo_referencia" VARCHAR(60),
    "observacao" TEXT,
    "passo_meses" INTEGER NOT NULL DEFAULT 1,
    "dia_vencimento" INTEGER NOT NULL,
    "ajuste_dia_nao_util" TEXT NOT NULL DEFAULT 'MANTER',
    "inicio_ano" INTEGER NOT NULL,
    "inicio_mes" INTEGER NOT NULL,
    "fim_ano" INTEGER,
    "fim_mes" INTEGER,
    "ocorrencias" INTEGER,
    "situacao" TEXT NOT NULL DEFAULT 'ATIVA',
    "pausada_em" TIMESTAMP(3),
    "encerrada_em" TIMESTAMP(3),
    "encerramento_motivo" TEXT,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "contas_receber_recorrencias_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "contas_receber_recorrencias_empresa_id_situacao_idx"
    ON "contas_receber_recorrencias" ("empresa_id", "situacao");
CREATE INDEX IF NOT EXISTS "contas_receber_recorrencias_cliente_id_idx"
    ON "contas_receber_recorrencias" ("cliente_id");

CREATE UNIQUE INDEX IF NOT EXISTS "contas_receber_recorrencia_id_ref_ano_ref_mes_key"
    ON "contas_receber" ("recorrencia_id", "ref_ano", "ref_mes");
CREATE INDEX IF NOT EXISTS "contas_receber_recorrencia_id_idx" ON "contas_receber" ("recorrencia_id");
CREATE INDEX IF NOT EXISTS "contas_receber_empresa_id_data_competencia_idx"
    ON "contas_receber" ("empresa_id", "data_competencia");

CREATE TABLE IF NOT EXISTS "conta_receber_anexos" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_receber_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conta_receber_anexos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "conta_receber_anexos_conta_receber_id_idx" ON "conta_receber_anexos" ("conta_receber_id");
CREATE INDEX IF NOT EXISTS "conta_receber_anexos_empresa_id_idx" ON "conta_receber_anexos" ("empresa_id");

-- Chaves estrangeiras: cada uma só quando ainda não existe NESTA tabela (guarda por conrelid,
-- como em 2027-01-04_contas_pagar_recorrentes.sql). Todas ON DELETE SET NULL, menos empresa
-- (CASCADE), cliente da regra (RESTRICT) e a conta do anexo (CASCADE).
-- DO $$ ... $$;

COMMIT;
```

Respostas do checklist de multiempresa, para o PR de código:

1. **Os dados ficam isolados por empresa?** Sim. Regra, ocorrências e anexos têm `empresa_id`; cliente,
   categoria, centro de custo e conta bancária são conferidos como da empresa ao gravar (`ref-empresa`), como
   já é hoje.
2. **Muda algo por empresa?** A conta padrão e as categorias já são de cada empresa. Nada novo é fixo no
   código além dos atalhos de repetição, que são os mesmos do contas a pagar.
3. **Muda o banco?** Sim, só aditivo (acima).
4. **Afeta dados que já existem?** Não. Nenhum UPDATE. A troca de "parcela 2/3" por "2 de 3" vale só para as
   parcelas novas.
5. **Ação na publicação?** Rodar o SQL antes do merge.

## 8. Como entra (fase 2, depois das respostas)

| PR | O quê | Banco |
|---|---|---|
| 1 | Parte 1, a tela: blocos, ordem, campo de dinheiro, competência, código de referência, Parcelamento num seletor só, intervalo, "1 de 3", rodapé fixo com Salvar ▾, Editar com os campos novos | Sim (duas colunas) |
| 2 | Parte 1, repetir lançamento: módulo comum de recorrência, regra do receber, geração com trava, horizonte no cron, editar e cancelar com alcance, "5 de 12" | Sim (regra, duas colunas, índice único) |
| 3 | Parte 1, anexo | Sim (tabela) |
| 4 | Parte 2, lista: colunas, período "por", conta bancária, filtros novos, previsão | Só a previsão |
| 5 | Partes 3 e 4: menu agrupado, Duplicar, Enviar cobrança, lote novo, gaveta com ações | Não |
| 6 | Parte 5: Inadimplentes e Exportar ▾ | Não |
| 7 | Parte 6, junto de cada PR acima na tela que ele toca; as peças comuns (`CardResumo`, `MenuAcoes`) num PR próprio, com as outras listas conferidas | Não |
| — | Categoria de receita e rateio, se as perguntas 5 e 6 pedirem | Sim |

Prints antes e depois em 1366 e 390 em cada PR. Testes no padrão do contas a pagar: regras puras, PostgreSQL
real (gerar sem duplicar, duas rodadas ao mesmo tempo, conta recebida intocada, isolamento por empresa, lote
que pula as contas que não servem), o SQL rodando duas vezes e a tela num DOM de verdade.
