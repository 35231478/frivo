# Nova conta a receber: proposta

Fase 1, só documento. Uma tela só, na ordem e com o caminho curto do Conta Azul, montada com as peças que
o Frivo já tem. O diagnóstico campo por campo está em `diagnostico.md`; as perguntas em `perguntas.md`.

## 1. Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. Os estados se trocam pelo endereço (`#a-vista`,
`#parcelado`, `#repetir`, `#personalizar`, `#salvar`, `#anexo`) ou clicando no Parcelamento, na chave Repetir
lançamento e nas abas. Prints gerados por `node docs/nova-receita/rascunho/prints.mjs`.

| | 1366 | 390 |
|---|---|---|
| À vista | ![](prints/rascunho-a-vista-1366.png) | <img width="240" src="prints/rascunho-a-vista-390.png"> |
| Parcelado 3x | ![](prints/rascunho-parcelado-1366.png) | <img width="240" src="prints/rascunho-parcelado-390.png"> |
| Repetir lançamento | ![](prints/rascunho-repetir-1366.png) | <img width="240" src="prints/rascunho-repetir-390.png"> |
| Personalizar… | ![](prints/rascunho-personalizar-1366.png) | <img width="240" src="prints/rascunho-personalizar-390.png"> |
| Salvar ▾ | ![](prints/rascunho-salvar-1366.png) | <img width="240" src="prints/rascunho-salvar-390.png"> |
| Anexo | ![](prints/rascunho-anexo-1366.png) | <img width="240" src="prints/rascunho-anexo-390.png"> |

O rascunho mostra só a área de conteúdo; na tela real a barra lateral e o topo continuam como hoje.

## 2. A tela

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

### Regras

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
  se combinam (o Conta Azul também não).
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

### O número da conta no conjunto ("1 de 12")

Um formato e uma função só, `rotuloNoConjunto(n, total)` em `lib/financeiro/parcelas.ts`, usada na lista, na
gaveta, no editor de parcelas, na prévia da repetição, no e-mail de cobrança e na instrução do boleto.

| | Parcela | Ocorrência da repetição |
|---|---|---|
| Número da conta | "CR-950/2" (como hoje) | número próprio, "CR-951" (cada ocorrência é uma conta independente) |
| Na descrição gravada | "… 2 de 3" (hoje "— parcela 2/3"; as antigas ficam como estão) | "… mai/2027" (competência, como no contas a pagar) |
| Rótulo na lista e na gaveta | "2 de 3" | "5 de 12" (sem fim: pergunta 1) |
| De onde vem | `parcela_numero` / `parcela_total` (já existem) | `recorrencia_numero` (novo) e o término da regra |

### Como a repetição gera as contas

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
  Conta recebida nunca muda. Isso vem no segundo PR (seção 5).

As funções de data (`somarMeses`, `diaDoMes`, `ajustarFimDeSemana`) e as de regra (`validarRegra`,
`previaDaRegra`, `atalhoDaRegra`, `textoRepeticao`) saem de `conta-pagar-recorrencia.ts` para um módulo comum
`lib/financeiro/recorrencia.ts`, usado pelos dois lados. O servidor de cada lado continua seu.

## 3. Mapa do banco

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
| `conta_receber_rateios` (nova) | só se a pergunta 4 for sim, em outro PR | Rateio |

Rascunho do SQL (o arquivo de verdade vem no PR de código, com os testes que rodam ele duas vezes sobre o
schema do Prisma, como `sql-contas-pagar-recorrentes.test.ts`):

```sql
BEGIN;

ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "data_competencia" DATE;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "codigo_referencia" VARCHAR(60);
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "recorrencia_id" TEXT;
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "recorrencia_numero" INTEGER;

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

## 4. O que fica de fora

| Item do Conta Azul | Por quê |
|---|---|
| Consultar cliente no Serasa | Integração paga, fora do pedido |
| Parcelamento "1x" | É o À vista com outro vencimento: um jeito só |
| Informar NSU | Só serve para conciliar maquininha de cartão, que o Frivo não concilia |
| Rateio | Espera a pergunta 4 |
| Lista "Mensal 100x / 17x" | São as configurações recentes da conta do Edione no Conta Azul. Aqui entram os atalhos fixos do contas a pagar, os mesmos nos dois lados |

Também fora: nota fiscal (o pedido é a receita sem nota), boleto automático por ocorrência (o boleto continua
saindo pela lista, conta a conta ou em lote) e a lista por competência (a barra de período segue pelo
vencimento; competência pode virar uma opção depois).

## 5. Como entra (fase 2, depois das respostas)

| PR | O quê | Banco |
|---|---|---|
| 1 | A tela nova: seções, ordem, campo de dinheiro, competência, código de referência, Parcelamento num seletor só, intervalo, "1 de 3", rodapé fixo com Salvar ▾, Editar com os campos novos | Sim (as duas colunas) |
| 2 | Repetir lançamento: o módulo comum de recorrência, a regra do receber, a geração com trava, o horizonte no cron, editar e cancelar com alcance, "5 de 12" na lista e na gaveta | Sim (regra, duas colunas, índice único) |
| 3 | Anexo | Sim (tabela) |
| 4 | Categoria de receita e rateio, se as perguntas 4 e 5 pedirem | Sim |

Prints antes e depois em 1366 e 390 em cada PR. Testes no padrão do contas a pagar: regras puras, PostgreSQL
real (gerar sem duplicar, duas rodadas ao mesmo tempo, conta recebida intocada, isolamento por empresa), o SQL
rodando duas vezes e a tela num DOM de verdade (toggle desligado não muda nada; Salvar e clonar; Salvar e nova
em branco; conta padrão marcada).
