# Contratos — PR 1: itens de serviço (como a venda recorrente)

Sessão Contratos (15/12): o contrato com o melhor do Conta Azul (itens e faturamento) e do Field Control (acompanhamento
operacional). Este é o 1º de 5 PRs, um por vez saindo da master.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-06-03_contrato_itens.sql` — rodar antes do merge.

## O que muda

- **Itens no contrato.** Na aba Contrato, a seção **Itens** é a mesma tabela do orçamento e da medição
  (`ItensTabela`): buscar um serviço do catálogo (ou criar ali mesmo, pelo cadastro rápido), quantidade, valor unitário
  e subtotal por linha. A busca respeita a tabela de preço do cliente (o preço dela sugere, não trava: o valor do
  contrato é negociado).
- **Desconto em R$ ou %** sobre a soma dos itens, e o quadro **Itens − Desconto = Total líquido**.
- **O valor da cobrança é derivado.** "Valor mensal / Valor da cobrança" virou só leitura: é o total líquido dos itens.
  O servidor recalcula a cada salvar (`valorMensal` = itens − desconto) e o resto do sistema continua lendo dele:
  previsões, medição, rotina automática, reajuste, renovação, comissão, ART.
  - O **valor total da vigência** também é calculado no servidor (a mesma conta da renovação,
    `valorTotalDaVigencia`); o formulário não manda mais o número.
  - O **serviço da nota** (`contratos.servico_id`) é derivado: o do 1º item que tem serviço. O seletor "Serviço da nota"
    saiu; a prévia "cobrança − retenções" continua, com o serviço e o valor derivados.
- **Os itens alimentam a nota.** A medição do contrato (botão "Gerar medições do mês" e a rotina automática, o mesmo
  núcleo `gerarMedicaoDeContratos`) sai com **uma linha por item**, cada uma com o serviço dela (retenções e NFS-e por
  serviço). O desconto do contrato vai para o desconto da medição; a NFS-e já rateia esse desconto pelos itens
  (desconto incondicionado). O líquido da medição = a soma das previsões que ela cobra.
  - A cada N meses, ou com "Período anterior", a linha leva a referência: "… Ref. jan–mar/2026".
- **Visualização:** a aba Contrato mostra os itens (serviço, detalhes, quantidade, valor unitário, subtotal) e o total.
- **Reajuste:** aplicar o reajuste sobe o valor unitário de cada item (e o desconto em R$) no mesmo percentual; o
  centavo de arredondamento vai num item de quantidade 1, para o total bater com o valor sugerido.
- **Outros caminhos que criam contrato** gravam o item único com o valor: a conversão da proposta de contrato e a
  importação por planilha. O contrato novo a partir do orçamento aprovado abre com um item "Orçamento <código>".

## Contratos existentes

O SQL transforma o valor atual de cada contrato em **um item**, sem perder nada: o serviço da nota que ele já tinha,
quantidade 1, o valor atual e a mesma descrição que a cobrança já levava ("Contrato N — mensalidade" ou "— cobrança").
Por isso a medição e a nota desses contratos saem **com o mesmo texto e o mesmo valor de antes**. Nenhuma linha
existente muda (nem `valor_mensal`, nem `servico_id`, nem as previsões).

Contrato sem item (criado pela versão antiga entre o SQL e o merge) cobra como sempre: um item só com o valor
(`itensDaCobranca`, um jeito só para os dois casos). Ao salvar, o item é gravado.

## Regras

- Item: descrição obrigatória, quantidade > 0, valor ≥ 0, até 100 itens. Serviço da empresa; escolha nova precisa estar
  ativa (o que o contrato já tinha, mesmo inativo, vale).
- Desconto: até 100% ou até a soma dos itens. Sem valor, sem tipo (os dois ficam nulos).
- Contrato sem itens: sem valor, não gera cobrança (como o contrato sem valor de antes).
- A tela antiga (aberta antes da atualização, sem itens no envio) não muda os itens nem o valor; o contrato novo dela
  vira um item único com o valor mandado.
- A "Nova medição" manual (Mensal fixo com contrato) continua trazendo uma linha com o valor líquido do contrato.

## Arquivos

- `lib/contratos/itens.ts` (puro): subtotal, totais, conferência, item único, linha da medição, serviço derivado,
  reajuste pelos itens.
- `lib/contratos/itens-server.ts`: validar e gravar os itens com os derivados; catálogo de serviços do formulário.
- `components/contratos/itens-contrato.tsx`: a seção Itens (tabela, desconto, total).
- Rotas: `app/api/contratos` (POST) e `app/api/contratos/[id]` (PUT); `gerar-contrato` da proposta; importação.
- `lib/faturamento/medicao-contrato-server.ts`: as linhas da medição pelos itens.
- `lib/contratos/reajuste-server.ts`: o reajuste pelos itens.

## Testes

- `tests/unit/contrato-itens.test.ts`: a regra pura (inclusive: a linha do item único é exatamente o texto de antes).
- `tests/unit/sql-contrato-itens.test.ts`: o SQL num PostgreSQL real (aditivo, item único, idempotente, chaves,
  `migrate diff` vazio).
- `tests/unit/contrato-itens-pg.test.ts`: de ponta a ponta no PostgreSQL real: salvar com itens e desconto (valor da
  cobrança e total da vigência derivados), erros por campo, medição com uma linha por item e o desconto, tela antiga
  (valor solto vira o item único), serviço de outra empresa recusado, reajuste pelos itens.
- Ajustados de propósito: `contrato-form-ui`, `padronizacao-leva6a-ui` (o valor da cobrança agora é texto calculado) e
  `contrato-servico-pg` (o serviço da nota mora nos itens, a mensagem diz "Serviço do item").
