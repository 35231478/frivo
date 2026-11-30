# Projetos / obras — O-4, PR B: as medições da obra, o boletim e a aprovação

A O-4 tem três PRs:
- **PR A:** o plano de recebimento e a forma de faturamento por obra (#332);
- **PR B (este):** as medições, o boletim e a aprovação;
- **PR C:** a medição aprovada vira conta a receber, a Recebida, o resumo, as Pendências e o acumulado na planilha.

**O financeiro não muda neste PR.** A medição aprovada fica **Aprovada**. A conta a receber dela vem no PR C, pelo
mesmo `ContaReceber` das linhas do plano. A medição antiga de Serviços (`medicoes`) continua como está.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-17_projetos_o4_medicoes.sql`, por cima dos SQLs da O-1, da O-2 e
da O-4 PR A.
- **Três tabelas novas:**
  - `projeto_medicoes`, a medição;
  - `projeto_medicao_itens`, as linhas, com a fotografia do item ou da etapa;
  - `projeto_medicao_eventos`, a trilha.
- **Colunas opcionais** em `projetos`:
  - `medicao_periodicidade`;
  - `medicao_dias_vencimento`;
  - `retencao_percentual`;
  - `medicao_assinatura`, com o padrão `false`.
- **Nenhum enum.** Nenhuma linha alterada e nenhum perfil tocado.
- **Conferido** em `sql-projetos-o4-medicoes`:
  - aplicado duas vezes;
  - as colunas, as tabelas, os índices e as chaves são iguais aos do Prisma;
  - apagar a obra leva as medições;
  - apagar o documento ou o item só solta a ligação.

Prints com dados fictícios em `docs/prints/projetos-o4-medicoes/`, a 390 px e a 1366 px.

## A permissão

**Projetos › Medições** (`projetos.medicoes`, criada no PR A) cobre:
- emitir, editar, refazer a proposta, enviar, marcar como aprovada, registrar a recusa, cancelar, excluir e configurar.

**Ver** a aba e o boletim pede Projetos › Visualizar.

O administrador tem sempre. Nenhum UPDATE em perfis.

## Quando a aba aparece

A aba **Medições** só aparece quando o plano de recebimento mede: **Por medição** ou **Misto**. A obra de entrada e
parcelas ou de tudo na entrega não vê medição.

## A medição

**Nova medição:**
- O período vem sugerido pela periodicidade da obra:
  - **mensal:** até o fim do mês;
  - **quinzenal:** 15 dias;
  - **por etapa concluída:** até hoje.
- O período começa no dia seguinte ao fim da última medição. O fim nunca passa de hoje.

**A proposta.** O sistema propõe a quantidade de cada item:
- a quantidade é o contratado × o executado da etapa do item **até o fim do período**, menos o já medido;
- o executado segue a regra do avanço da etapa:
  - o ajuste manual;
  - senão, a quantidade executada nas OS concluídas até o fim do período sobre a prevista;
  - senão, as OS concluídas sobre as OS da etapa;
- o item sem etapa começa em 0;
- **Refazer proposta** recalcula pela execução de agora.

**A base:**
- **Planilha do contrato** (capítulo, item, unidade, quantidade e preço);
- **sem planilha:** cada etapa com valor vira uma linha de 1 vb, medida em %;
- a base é fixada pela primeira medição.

**A linha.** Cada linha mostra:
- o contratado, o acumulado anterior, o período (em quantidade ou em %), o acumulado atual, o saldo e o valor.

**100% do item:**
- o acumulado de todas as medições não canceladas nunca passa do contratado;
- passou: a linha fica marcada com "Passa de 100% do item: o saldo é X m." e nada é gravado;
- o aditivo vem depois.

**Uma medição em rascunho por vez.** Editar só o rascunho. Duas abas abertas: a segunda a salvar recebe "A medição foi
alterada enquanto estava aberta".

## Os valores

| | Regra |
|---|---|
| **Valor do período da linha** | `r2(preço × acumulado atual) − r2(preço × acumulado anterior)`. O item medido até 100% fecha exatamente o contratado. |
| **Medido no período (bruto)** | A soma das linhas. |
| **Desconto da entrada** (só Misto) | Acumulado: o alvo é `entrada × (bruto anterior + bruto) ÷ valor fechado`, nunca mais que a entrada. O desconto é o alvo menos o já descontado, entre 0 e o bruto. Medida a obra inteira, a entrada sai exata. |
| **Retenção** (opcional por obra, desligada por padrão) | `r2((bruto − desconto) × % ÷ 100)` |
| **A faturar (líquido)** | bruto − desconto − retenção |

A liberação do saldo retido como conta a receber própria fica no PR C.

### As contas feitas à mão (o teste `projetos-medicoes-pg`)

Os dados da obra:
- valor fechado **R$ 100.000,00**, plano **Misto** com entrada de **R$ 30.000,00** e retenção de **5%**;
- **A:** duto, 120 m × R$ 250,00 = R$ 30.000,00. A etapa tem 120 m previstos: 48 m em 20/01 e 72 m em 10/02;
- **B:** grelha, 3 un × R$ 33,3333 = R$ 100,00. Sem etapa;
- **C:** split, 10 un × R$ 6.990,00 = R$ 69.900,00. A etapa tem 2 OS: uma concluída em 25/01, outra aberta.

| Medição | Linhas | Bruto | Desconto da entrada | Retenção 5% | A faturar |
|---|---|---|---|---|---|
| 1 (jan, com 1 grelha) | A 48 m = 12.000,00; B 1 un = 33,33; C 5 un = 34.950,00 | 46.983,33 | 30.000 × 46.983,33 ÷ 100.000 = 14.094,999 → **14.095,00** | 5% de 32.888,33 = 1.644,4165 → **1.644,42** | **31.243,91** |
| 2 (fev) | A 72 m = 18.000,00 | 18.000,00 | 30.000 × 64.983,33 ÷ 100.000 = 19.495,00 − 14.095,00 = **5.400,00** | 5% de 12.600 = **630,00** | **11.970,00** |
| 3 (o resto) | B 2 un = r2(33,3333 × 3) − 33,33 = **66,67**; C 5 un = 34.950,00 | 35.016,67 | 30.000 − 19.495 = **10.505,00** | 5% de 24.511,67 = 1.225,5835 → **1.225,58** | **23.286,09** |
| **Total** | | **100.000,00** | **30.000,00** | **3.500,00** = 5% de 70.000 | |

## As situações

| Situação | Editar | Enviar | Aprovar | Recusar | Cancelar | Excluir |
|---|---|---|---|---|---|---|
| **Rascunho** | sim | vira Enviada | escritório, com documento | — | sim | sim |
| **Enviada ao cliente** | — | reenvio | cliente pelo link, ou escritório | volta a Rascunho | sim | — |
| **Aprovada** | — | — | — | — | sim | — |
| **Faturada** (PR C) | — | — | — | — | sim | — |
| **Recebida** (PR C) | — | — | — | — | — | — |
| **Cancelada** | — | — | — | — | — | — |

**Cancelar:**
- pede o motivo;
- tira a medição do acumulado, e o saldo volta;
- a conta a receber não recebida será desfeita no PR C.

**A trilha.** Cada ação fica na trilha da medição: quem, quando e o detalhe.

O histórico da obra registra:
- a criação;
- o envio;
- a aprovação e a recusa;
- o cancelamento;
- a configuração.

## O boletim (PDF e link)

**O PDF.** Folha deitada (A4), feita com a mesma maquinaria dos outros PDFs (`lib/pdf/desenho`):
- a empresa e a obra no alto;
- a tabela por capítulo: contratado, anterior, período, acumulado e saldo, em R$, com a quantidade do período e o % acumulado;
- o total de cada capítulo e o da obra;
- os valores: medido, desconto da entrada, retenção e a faturar;
- a observação e a aprovação (quem, quando, a assinatura).

**Em anexo, o relatório do período:**
- as OS concluídas no período; o número abre o relatório daquela OS (a versão do cliente, a mesma do orçamento e do envio da OS), quando ela tem relatório;
- o avanço de cada etapa no fim do período.

**Nunca custos.**

**O link público** `/obra/medicao/<token>`:
- o token tem as mesmas regras dos outros documentos: 24 bytes aleatórios, único e sem índice de busca;
- mostra o mesmo conteúdo, legível a 390 px, e o botão do PDF.

## A aprovação

**Enviar.** Três canais, como no PMOC:
- **WhatsApp:** wa.me para o contato principal;
- **e-mail:** o da empresa, com o modelo novo "Medição da obra"; sem e-mail configurado, abre o programa de quem envia;
- **Copiar link.**

O rascunho vira **Enviada ao cliente**. A medição sem nada medido não vai.

**O cliente pelo link:**
- **aprova** com o nome, o documento opcional (CPF ou cargo) e a assinatura no quadro, quando a obra pede;
- a assinatura vem desligada por padrão: aprova só com o nome;
- **recusa** com o motivo: a medição volta a Rascunho, com o motivo à vista;
- dois cliques ao mesmo tempo aprovam uma vez só;
- a data, o nome e o IP ficam na trilha.

**O escritório:**
- **Marcar como aprovada:** o nome de quem aprovou e o documento do cliente (PDF, imagem ou planilha). O documento vira
  **documento da obra** (tipo Outro, "Aprovação da medição N"), guardado em `lib/arquivos` como os outros documentos;
- **Registrar recusa:** o motivo; a medição volta a Rascunho.

## A configuração (botão Configurar, na aba)

- **Periodicidade:** mensal, quinzenal ou por etapa concluída.
- **Vencimento:** em dias após a aprovação (usado no PR C).
- **Retenção contratual:** liga ou desliga, com % livre (0,01 a 99,99).
- **Aprovação pelo link com assinatura.**

## Testes

| Teste | O que cobre |
|---|---|
| `projetos-medicao` | As regras puras: arredondamento, 100%, proposta, desconto da entrada, retenção, situações, período sugerido, o que a tela manda. |
| `projetos-medicoes-pg` | Com rotas, Prisma e PostgreSQL reais: as contas acima, proposta, edição, 100%, cancelamento, rascunho único, versão, base por etapas, permissão, outra empresa; envio, aprovação pelo link e pelo escritório, recusa, boletim e PDF. |
| `sql-projetos-o4-medicoes` | O SQL de produção. |
| `projetos-medicoes-ui` | A aba no DOM. |
| `projetos-medicao-link-ui` | A resposta do cliente no link. |
