# Reembolso pronto para pagar

Pedido do Zé: aprovar a despesa de campo **com contexto**, sem abrir outras telas, e fazer a conta a pagar do reembolso nascer **pronta para pagar**. Complemento: a Termofrio reembolsa **junto com o salário**, e em casos específicos **antecipa**.

## 1. Quando reembolsar (regra da empresa)

**Configurações › Financeiras › Despesas de campo e reembolso.** Quem vê e muda: Financeiro › Fluxo de caixa, a mesma permissão de aprovar as despesas. Quem só tem Financeiro › Visualizar não vê Configurações, como nas outras telas de lá.

| Opção | O que acontece |
|---|---|
| **Junto com o pagamento do salário** (padrão) | No próximo dia de salário: dia útil N ou dia fixo do mês. É a mesma regra de vencimento das comissões (COM-1.1); o padrão é o 5º dia útil. Feriados não entram, porque não há cadastro de feriados. |
| **Dia fixo da semana** | Toda semana, no dia escolhido. |
| **A cada N dias** | De N em N dias, contando de uma data-base. |
| **Na aprovação** | Uma conta por despesa, vencendo no dia da aprovação. |

- **Agrupar.** Nas três primeiras opções, os reembolsos aprovados do colaborador que vencem no mesmo dia viram **uma conta a pagar só**. Assim, 30 despesas não viram 30 PIX.
- **Corte.** O "fechamento antes da data" vale 3 dias por padrão. O reembolso aprovado a menos de N dias da data vai para a data seguinte, porque o pagamento daquele dia já foi preparado.
- **Trava.** Duas aprovações do mesmo colaborador ao mesmo tempo nunca criam dois grupos: há uma trava por colaborador dentro da transação.

## 2. A política

Fica na mesma tela das Configurações.

- **Limite por categoria**, por despesa e por dia.
  - Não bloqueia. O app avisa o técnico ao lançar ("Acima do limite… Pode lançar: o escritório confere").
  - A despesa chega ao escritório com o sinal de atenção.
- **Exigir a OS.** Sem OS, o app não deixa lançar, e o servidor também recusa.
- **Exigir a foto do cupom.** É o padrão, como sempre foi. Desligado, a foto fica opcional, e a despesa sem foto ganha o sinal de atenção.
- **"Avisar lançada depois de N dias"**: o padrão é 7.
- **Forma de pagamento**: PIX (padrão) ou transferência.
- **Centro de custo** das contas de reembolso: opcional.
- **Sem nada configurado, nada muda**: sem limites, foto obrigatória e reembolso junto com o salário.

## 3. A aprovação com contexto

**Financeiro › Despesas de campo.**

**Filtros**, que ficam na URL e são lembrados:
- colaborador;
- nº da OS;
- período (de/até);
- categoria;
- com ou sem sinal de atenção.

**Cada despesa** mostra:
- colaborador e equipe;
- categoria, valor, data e quem pagou;
- a OS (com link), o cliente e a cidade;
- onde o colaborador estava ("Lançada durante a atividade", "numa pausa (Almoço)", "40 min depois da conclusão");
- os sinais de atenção;
- "Sem dados de pagamento", quando faltar;
- o selo "Corrigida pelo colaborador", quando ele corrigiu a despesa no app (o que mudou fica na gaveta);
- a conta do reembolso, com o vencimento.

**Detalhes** abre a gaveta com:
- a **foto do cupom grande**, com zoom;
- a OS com cliente, unidade, cidade e contrato;
- a atividade **naquele dia**: título, situação, início, fim e número de pausas;
- a hora do lançamento no aparelho e onde ela cai na atividade;
- a distância até o endereço da OS, só quando a empresa **já rastreia** a posição do app e a leitura é de até 30 min da hora do lançamento (nada novo é coletado);
- para onde vai o reembolso (mascarado);
- as correções feitas pelo colaborador (D7);
- a antecipação.

**Sinais de atenção** (calculados na hora):

| Sinal | Quando |
|---|---|
| Sem OS | Lançada fora de uma OS. |
| Sem a foto do cupom | Só quando a empresa liberou a foto. |
| Acima do limite por despesa / do dia | O limite da categoria; o do dia soma as outras do mesmo dia e categoria. |
| Possível duplicada | Mesmo colaborador, mesmo valor, mesma categoria e mesmo dia (sem as recusadas). |
| Fora do horário | Mais de 2 h antes ou depois da atividade **e** fora da jornada do colaborador, também com 2 h de folga. Sem jornada cadastrada, não acusa. |
| Lançada muitos dias depois | A partir de N dias entre o dia da despesa e o lançamento. |
| Cliente reembolsa despesas | O cliente ou o contrato está marcado. É só o sinal para repassar ao cliente: **nada é faturado**. |

**Em massa:**
- Aprovar ou recusar em massa só vale para as despesas **sem nenhum sinal**.
- O servidor recalcula os sinais. A despesa que tem sinal fica de fora, com o porquê.
- A recusa em massa pede um motivo, o mesmo para todas.

**A aprovação** não pede mais o vencimento. A categoria financeira só aparece (e só vai) quando a conta é da própria despesa (na aprovação ou antecipada); no grupo, vale a do grupo. Mostra a prévia antes do clique: o dia do reembolso, a conta do grupo que já existe (ou "conta nova") e para onde vai o pagamento.

## 4. Antecipar

A ação **"Antecipar este reembolso"** aparece:
- na aprovação;
- depois, na despesa aprovada cuja conta ainda não foi paga, nem em parte.

O que ela faz:
- Tira a despesa do grupo para uma **conta própria**, na data escolhida (padrão: hoje).
- A conta do grupo é refeita. Se ficar vazia, é cancelada; nada é apagado.

Regras:
- Motivo obrigatório.
- A data vai de hoje até o dia previsto.
- Permissão própria, **Financeiro › Antecipar reembolso**:
  - nasce desligada nos perfis e não há UPDATE em perfis;
  - o administrador sempre pode.
- Fica na trilha da despesa: "Reembolso antecipado para dd/mm: motivo".
- O técnico vê "Reembolso antecipado para dd/mm".

## 5. A conta a pagar pronta

- **Favorecido = o colaborador** (o cadastro, `tecnicoId`). A conta a pagar mostra o cartão "Favorecido" com o link da ficha.
- **Categoria:**
  - a da despesa (o mapa de categorias que já existia);
  - no grupo com categorias diferentes, "Reembolsos de despesas de campo".
- **Centro de custo**: o da política, quando configurado.
- **Vencimento**: o dia da regra.
- **Forma de pagamento**: PIX, ou transferência sem PIX.
- **Destino**: chave e tipo, ou banco, agência, conta e tipo, com o titular e o CPF/CNPJ. Fica guardado estruturado na conta.
- **Observação**: lista as despesas reembolsadas (dia, categoria, valor, OS).
- **Sem dados de pagamento**: a conta nasce marcada **"dados de pagamento pendentes"** e não bloqueia. Quando os dados são cadastrados, as contas de reembolso abertas do colaborador passam a ter o destino.
- **Baixa** (individual ou em lote, como sempre): todas as despesas da conta ficam "Reembolsada". O técnico vê "Reembolsado em dd/mm".

## 6. Dados de pagamento do colaborador

Ficam na **ficha do colaborador**, seção "Dados de pagamento".
- Reaproveitam o que a admissão já coleta (banco, agência, conta, tipo, chave PIX).
- Acrescentam o **tipo da chave** e o **titular** (nome + CPF/CNPJ; vazio = o próprio colaborador).

**Validação:**
- CPF e CNPJ com dígito verificador;
- e-mail;
- celular com DDD;
- chave aleatória;
- agência e conta com dígito.
- A chave antiga, sem tipo, é deduzida quando dá (CPF, e-mail, aleatória).

**Dado sensível:**
- Só quem tem **Financeiro › Fluxo de caixa** ou **Financeiro › Custo de pessoal** vê e edita; o administrador sempre.
- Nunca no modo técnico.
- O colaborador vê os dele no app (Perfil), **só leitura**.

**Trilha:**
- quem, quando e o quê, sempre **mascarado** (a chave inteira nunca vai para a trilha);
- **trocar a chave PIX avisa o gestor**: push "Chave PIX de colaborador trocada" para quem aprova despesas, porque é um vetor de fraude;
- cadastrar a primeira chave não é troca.

## 7. Fechamento do Desempenho / folha

A folha do fechamento ganha a coluna **"Reembolsos (não é remuneração)"**:
- o total de reembolsos aprovados do bolso de cada pessoa no mês, pelo dia da despesa;
- só para conferir;
- **não entra no Total nem na conta a pagar do fechamento**.

Reembolso não é salário: a conta do reembolso é separada. Como lançar na folha, a empresa combina com o contador.

## 8. Pagamento pelo banco (FUTURO — não implementado)

O ponto único é `lib/financeiro/pagar.ts › pagarConta`. Hoje ele devolve o que pagar e para onde: a pessoa paga no banco da empresa e registra a baixa.

Para plugar um banco parceiro:
1. `pagarConta` lê `contas_pagar.pagamento_destino`, estruturado:
   - `forma`;
   - `pix { tipo, chave }` ou `conta { banco, agencia, conta, tipo }`;
   - `titular { nome, documento }`.
2. Envia o PIX ou a TED pela API do banco e grava o id em `contas_pagar.pagamento_externo_id`.
3. O webhook de confirmação registra o pagamento como a baixa manual faz (`recalcularContaPagar`). As despesas ficam "Reembolsadas" sozinhas.
4. **Antes de ligar**, decidir:
   - quem aprova o envio (alçada);
   - o que fazer com conta "dados de pagamento pendentes";
   - conferir a chave PIX com o nome do titular (o DICT devolve o nome) antes de pagar. Isso evita a fraude da troca de chave.

## O banco (🔵)

`prisma/sql/2027-03-05_reembolso_pronto_para_pagar.sql`: só acrescenta e pode rodar mais de uma vez.

| Tabela | O que entra |
|---|---|
| `configuracoes` | `reembolso_config` (JSONB). |
| `clientes`, `contratos` | `reembolsa_despesas` (padrão false). |
| `tecnicos` | `pix_tipo`, `titular_nome`, `titular_documento`. |
| `colaborador_pagamento_eventos` (nova) | A trilha. |
| `despesas_campo` | `reembolso_conta_id` (FK, SET NULL), `lancada_em`, `posicao_lat/lng/em`, `antecipada_em/por_id`, `antecipacao_motivo`. |
| `contas_pagar` | `reembolso_tipo`, `pagamento_destino`, `dados_pagamento_pendentes`, `pagamento_externo_id`. |

Nenhuma linha muda e nada é apagado. As despesas aprovadas antes continuam na conta 1-1 antiga (`conta_pagar_id`); antecipar essas não vale (a mensagem pede para ajustar o vencimento na conta).

## Prints (dados fictícios)

`docs/prints/reembolso/`:
- `01` a `06`: a aprovação com sinais, a gaveta de detalhes, a prévia, antecipar, o segundo reembolso entrando no grupo e as aprovadas;
- `07`: a conta a pagar com o favorecido;
- `08`: Configurações;
- `09`: a ficha do colaborador;
- `10`: a coluna no fechamento;
- `11` a `13`: o celular (escritório, Minhas despesas e Perfil no app).

## Onde está no código

| O quê | Onde |
|---|---|
| Regras puras | `lib/reembolso/config.ts` (quando, política, limites, textos), `pagamento.ts` (validação, destino, máscara, trilha, permissão), `sinais.ts`. |
| Servidor | `lib/reembolso/servidor.ts`: grupo, antecipar, dados de pagamento, prévia. |
| Outros servidores | `contexto-server.ts`, `lote-server.ts`, `fechamento-server.ts`. |
| Aprovação e lançamento | `lib/execucao/despesas.ts`. |
| Rotas | `app/api/despesas-campo/**` (aprovar, antecipar, prévia, lote, política), `app/api/tecnicos/[id]/pagamento`, `app/api/tecnico/pagamento`. |
| Telas | `components/financeiro/despesas-campo-view.tsx`, `components/config/despesas-reembolso-client.tsx`, `components/financeiro/reembolso-conta.tsx`, a ficha e o app do colaborador, a folha do fechamento. |
