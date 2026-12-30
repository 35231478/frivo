# Folha do mês

"Gerar contas a pagar" fecha o mês e cria as contas, na mesma gravação: ou tudo, ou nada.
Telas: `/financeiro/folha-do-mes` e `/financeiro/folha-do-mes/configurar`. Os endereços antigos redirecionam. Custo de pessoal fica
em Relatórios, só para análise.
Regras: `lib/folha/financeiro.ts`, `vales.ts`, `itens-fixos.ts` e `mes.ts` (puras); `financeiro-server.ts`, `vales-server.ts` e `mes-server.ts`.
SQL: `prisma/sql/2027-07-07_folha_no_financeiro.sql` e `2027-07-21_folha_do_mes.sql`, aplicados antes de publicar o código.

## A tela

- O mês abre com os ativos, o salário, os itens fixos e os benefícios da ficha. Sem mês no endereço, abre o mês passado enquanto falta gerar e o salário não venceu.
- A situação (A gerar, Em aberto, Pago parcial, Pago) vem da conta a pagar.
- "Informar pagamento" e as ações em lote são as de Contas a pagar.
- "Reabrir mês" fica em Mais opções, com as travas de sempre.
- O sino avisa "Folha do mês a gerar" nos dias antes do salário definidos na configuração (3 de fábrica; 0 desliga), sem nome nem valor.

## Adiantamento de salário

- Vira uma conta a pagar na categoria Adiantamento Salarial, com o colaborador como favorecido e o centro de custo que a configuração da folha dá ao salário dele.
- Desconta sozinho na folha do mês escolhido, ou dividido em até N meses. Salário mais adiantamento dão o salário.
- O que não cabe no valor a pagar passa para o mês seguinte, com aviso. Mês já gerado: o desconto vai para o seguinte.
- Cancelar a conta desfaz o desconto. Se a folha já descontou, é preciso reabrir o mês antes.
- No código, as tabelas e os arquivos usam "vale". Na tela, vale é só o transporte e a alimentação.

## Benefício em cartão ou direto

"Pago em" tem o padrão da empresa na configuração, a exceção do colaborador na ficha e a exceção só do mês na linha da pessoa.
Cartão é uma conta só, com a operadora como fornecedor. Direto é uma conta por colaborador, com o sigilo da folha.

## Itens fixos

Nome, valor e categoria, na ficha do colaborador. Entram todo mês e podem ser tirados só em um mês. O pró-labore não tem encargo de CLT.

## O que nasce

| Item | Conta | Categoria padrão | Vencimento padrão |
|---|---|---|---|
| Salário | Uma por colaborador: remuneração menos descontos | Salários | 5º dia útil do mês seguinte |
| Horas extras e bônus | Na conta do salário, em rateio | Hora Extra; Gratificações e Benefícios | O do salário |
| Autônomo e PJ | Uma por pessoa | Remuneração de Autônomos | 5º dia útil |
| FGTS | Uma guia da empresa | FGTS e Multa de FGTS | Dia 20 |
| INSS: patronal, RAT e terceiros | Uma guia da empresa | INSS sobre Salários - GPS | Dia 20 |
| Itens fixos (assiduidade, gratificação, pró-labore) | Na conta do salário, em rateio | A do item | O do salário |
| Adiantamento de salário | Uma por adiantamento, no dia dele | Adiantamento Salarial | O dia informado |
| Vale-transporte, vale-alimentação, outros benefícios | Uma por benefício; paga direto, uma por colaborador | A do benefício | 5º dia útil |
| Plano de saúde | Uma | Plano de Saúde Colaboradores | Dia 10 |
| Provisões de 13º e férias | Nenhuma: só informação | | |

- A competência é o último dia do mês trabalhado. O vencimento sem expediente bancário antecipa.
- Contas mais informação dão sempre o custo da folha. O teste confere.
- Na prévia, a pessoa muda fornecedor, descrição, valor, categoria, centro de custo, competência e vencimento.

## Quem saiu no mês

Quem foi demitido durante o mês entra na folha dele, marcado "demitido neste mês", com o custo do mês e a hora extra lançada
antes (D-42). Ao gerar as contas, a da pessoa vem desmarcada, porque o acerto é pago na rescisão. As guias e os
benefícios são do conjunto: vêm marcados e dizem quantos demitidos têm. Confira o valor com o contador.

Quem foi admitido durante o mês (depois do dia 1º) entra na folha com o salário do mês inteiro. Ao gerar as contas, a
de salário vem desmarcada, com o proporcional ao lado (dias trabalhados sobre 30; admissão em 08/03 = 24 dias). O
valor não é trocado sozinho: a pessoa ajusta e marca. Mês fechado antes desta mudança mostra o aviso depois de refeito.

## Configuração por regime

No Simples e no MEI o item INSS nasce desligado e aparece só como informação. No Anexo III, o INSS patronal já está no DAS;
no Anexo IV, a empresa liga o item. No Presumido e no Real, tudo nasce ligado. A guia de cada encargo é sugerida pelo nome e pode ser trocada.

## Regras de segurança

- Cada item tem uma chave única por mês no banco. Duas abas lançando juntas criam uma conta só.
- Uma linha recusada desfaz o lançamento inteiro.
- Conta cancelada libera a chave, e o item pode ser lançado de novo. A conta antiga não reabre, para não dobrar.
- Conta lançada à mão no mesmo mês aparece na linha. O valor proposto é a diferença, e a linha vem desmarcada. O adiantamento de salário lançado na Folha do mês não passa por aqui: já vem descontado, com a linha marcada.
- Férias lançadas no mesmo mês: a linha da pessoa vem desmarcada, com a conta das férias. O valor continua o da folha, para conferir os dias trabalhados.
- Reabrir mostra as contas já lançadas. As em aberto podem ser canceladas junto. A conta com pagamento nunca muda.
- Refeita a folha com outro valor, a prévia mostra o valor antes e o de agora.
- Competência fechada no financeiro não aceita lançar nem cancelar.

## Permissões e sigilo

Ver e configurar pedem Custo de pessoal. Lançar e cancelar pedem também Fluxo de caixa. Sem Custo de pessoal, salário,
FGTS e INSS seguem o sigilo da folha: o total entra, sem nome nem valor individual. Os benefícios da empresa aparecem normalmente.

## Limite conhecido

O Frivo não calcula o INSS e o IRRF descontados do colaborador. O salário sai sem esses descontos, e a guia sai só com a
parte da empresa. Com CLT na lista, a prévia avisa. Ajuste pelo contracheque na prévia: o que sai do salário soma na guia.

## A prova de fevereiro

O ensaio da virada tem os totais publicados, mas não os dados por colaborador. O teste `folha-financeiro-pg` refaz um
fevereiro fictício com os mesmos totais: 14 colaboradores, bases de R$ 46.880,00 e folha de R$ 82.325,19.

| Fevereiro | Antes | Depois |
|---|---:|---:|
| Salários | 46.880,00 | 45.125,20 |
| Hora extra | 0,00 | 1.442,50 |
| FGTS | 0,00 | 3.865,80 |
| INSS | 0,00 | 13.433,68 |
| Vale-transporte | 0,00 | 2.420,00 |
| Vale-alimentação | 0,00 | 4.620,00 |
| Plano de saúde | 0,00 | 2.024,12 |
| **Pessoal na DRE** | **46.880,00** | **72.931,30** |
| **Resultado líquido** | **−16.516,74** | **−42.568,04** |

O salário desce de 46.880,00 para 45.125,20 pelo desconto do vale-transporte (1.754,80). Dos R$ 35.445,19 que faltavam,
26.051,30 chegam à DRE. Os outros 9.393,89 são as provisões, que entram quando o 13º e as férias forem pagos.
A divisão por item é do fevereiro fictício; os totais de partida são os do ensaio.
