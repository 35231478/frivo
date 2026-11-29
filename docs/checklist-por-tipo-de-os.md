# D10 — Checklist por tipo de OS

**O pedido:** hoje cada tipo de equipamento tem **um** checklist, igual para toda OS. A corretiva abre os mesmos 19
itens da preventiva. A empresa precisa de um checklist **curto** para a corretiva (e, se quiser, de outro para
instalação, visita etc.).

## Como ficou

### Configurações › Tipos de equipamento › (o tipo) › Checklist

Não há tela nova: é a mesma aba de checklist, com uma barra de **modelos** em cima.

| Modelo | Vale para | Observação |
|---|---|---|
| **Geral** | Todos os tipos de OS sem modelo próprio | São os itens que já existem. **Quem não configurar nada segue exatamente igual.** |
| Extra (ex.: **Corretiva (curto)**) | Os tipos de OS escolhidos em "Vale para os tipos de OS…" | Criar, editar e inativar pela mesma tela. |

- **Escolher um modelo** mostra os itens dele no mesmo editor de sempre (texto, OK/Atenção/N.A. ou medição, faixa,
  "pede foto/observação").
- **"Novo modelo":** pede o nome e os tipos de OS (alvos de 44 px). Pode **começar com a cópia dos itens do Geral**,
  para enxugar.
- **"Editar modelo":** muda o nome e os tipos de OS. **Inativar** pede confirmação; o modelo some das próximas OS, e
  elas voltam ao Geral.
- **Regras:** um tipo de OS fica em **um modelo só** por tipo de equipamento (a tela diz qual já tem), e só tipos de
  OS da própria empresa entram.
- **Quem configura:** quem tem Configurações › Gerenciar (como o checklist de sempre). Quem só visualiza escolhe e lê.
- **Alteração não salva:** trocar de modelo com alteração não salva **pergunta antes**.

### No app (e no escritório)

**Ao abrir o equipamento, vale o modelo do tipo da OS; sem modelo, o Geral.**
- **No app:** com e sem sinal. O retrato baixado já traz, de cada tipo da unidade, o conjunto certo. O equipamento
  vinculado ou cadastrado sem sinal entra com ele, e o "Tudo OK" marca só esses itens.
- **No escritório:** a execução da OS e a trava de conclusão usam **o mesmo caminho** do app (`lib/execucao/dados.ts`
  → `lib/checklist/modelos-server.ts`).
- **No relatório e no PDF:** mostram o que foi respondido, ou seja, o mesmo conjunto.

### A OS em andamento não troca de checklist no meio

**Quando a atividade começa, o modelo de cada tipo de equipamento é congelado nela** (`atividade_checklist_modelos`).
Depois disso, nada muda o checklist dela:
- o modelo ser editado (outros tipos de OS);
- o modelo ser inativado;
- a OS mudar de tipo;
- a empresa criar um modelo novo.

A atividade **agendada** ainda segue a configuração do momento: nada é gravado antes de começar.

**Os casos de canto:**

| Caso | Como fica |
|---|---|
| Começou antes desta versão (sem registro) | Vale só o que existia no início dela: o **Geral**. Congela assim, na primeira vez que for aberta. |
| Equipamento de um tipo novo entra depois do início | Congela na primeira vez que for aberto, com o limite do início da atividade. |
| Resposta sem sinal num item do modelo antigo (o aparelho baixou antes de a empresa mudar o modelo) | **Nunca é recusada nem perdida.** Aparece no equipamento como resposta antiga, sem exigir. |
| "Não concluída — precisa voltar" (D1) | A atividade volta a agendada **com o mesmo modelo** das respostas que já tem. |

### Outros lugares que liam o checklist do tipo

| Lugar | Comportamento |
|---|---|
| **Desempenho** ("relatório completo") | Mede pelo modelo congelado da atividade: o técnico nunca é cobrado pelo checklist do outro modelo. |
| **ΔT calculado** | Recalcula só com as medições do modelo da atividade. |
| **Documento do PMOC** (plano) | Lista o checklist **Geral** do tipo, como antes. |

## SQL (🔵, aditivo e idempotente)

`prisma/sql/2027-02-24_checklist_por_tipo_os.sql`:
- **`checklist_modelos`** (tabela nova): os modelos extras e o "vale para os tipos de OS".
- **`checklist_tipo_itens.modelo_id`** (coluna nova, **nula**): os itens que já existem ficam nulos, ou seja, no Geral.
  **Nenhum `UPDATE`.**
- **`atividade_checklist_modelos`** (tabela nova): o congelado, um por atividade × tipo de equipamento (chave única).

Foi testado 3× seguidas: idêntico ao Prisma (colunas, índices e chaves), e um vizinho com chaves de mesmo nome em
outro schema não atrapalha.

```
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-02-24_checklist_por_tipo_os.sql
```

## Testes

| Arquivo | O que prova |
|---|---|
| `d10-checklist-tipo-os-pg` (PostgreSQL real, pelas rotas e pela fila do app) | Sem configurar, nada muda. Corretiva curta × preventiva geral, no app e no escritório (o mesmo conjunto) e no retrato sem sinal. Congela ao iniciar (modelo editado, OS de outro tipo, modelo inativado); o reativar com conflito é recusado. A atividade antiga fica no Geral. "Tudo OK" só no modelo. A resposta sem sinal no item do outro modelo fica. As validações (tipo de outra empresa, tipo repetido, nome, permissão) e o isolamento entre empresas. O desempenho pelo modelo. |
| `d10-checklist-modelos-ui` (tela) | A barra de modelos; escolher carrega e salva no modelo; trocar com alteração não salva pergunta; criar (nome, tipos, 44 px, cópia do Geral, erro do servidor); editar; inativar com confirmação; o aviso de inativo; sem permissão, só lê. |
| `d10-checklist-offline` (fila do aparelho, sem rede) | O equipamento vinculado sem sinal entra com o checklist curto; o "Tudo OK" sem sinal marca só ele; a preventiva usa o Geral. |
| `d10-checklist-modelos` (regras puras) | Qual modelo vale; inativo nunca; o limite do início; um tipo de OS em um modelo só; as mensagens. |
| `sql-checklist-por-tipo-os` | O SQL: idêntico ao Prisma, 3×, só aditivo, os itens existentes no Geral, a chave única do congelado. |

**Mutação:** 35 mutantes; 33 mortos.
- **Viraram prova (6):**
  - o OS que volta a agendada segue no modelo congelado;
  - o item tirado do modelo some da execução;
  - o ΔT nunca cai no outro modelo;
  - o PMOC lista o Geral;
  - a cópia do Geral;
  - quem só visualiza não cria.
- **Equivalentes (2):**
  - o filtro do tipo de OS na consulta (a regra pura filtra de novo);
  - o filtro do modelo ao ler os itens atuais no salvar (a inativação já filtra pelo modelo: o Geral nunca é tocado).
