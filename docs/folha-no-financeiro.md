# Lançar a folha no financeiro

Fechar a folha guarda a foto do mês. "Lançar no financeiro", em Custo de pessoal, transforma essa foto em contas a pagar.
Telas: `/financeiro/custo-pessoal/lancar` e `/financeiro/custo-pessoal/configurar-lancamento`.
Regras: `lib/folha/financeiro.ts` (puras) e `financeiro-server.ts`.
SQL: `prisma/sql/2027-07-07_folha_no_financeiro.sql`, aplicado antes de publicar o código.

## O que nasce

| Item | Conta | Categoria padrão | Vencimento padrão |
|---|---|---|---|
| Salário | Uma por colaborador: remuneração menos descontos | Salários | 5º dia útil do mês seguinte |
| Horas extras e bônus | Na conta do salário, em rateio | Hora Extra; Gratificações e Benefícios | O do salário |
| Autônomo e PJ | Uma por pessoa | Remuneração de Autônomos | 5º dia útil |
| FGTS | Uma guia da empresa | FGTS e Multa de FGTS | Dia 20 |
| INSS: patronal, RAT e terceiros | Uma guia da empresa | INSS sobre Salários - GPS | Dia 20 |
| Vale-transporte, vale-alimentação, outros benefícios | Uma por benefício | A do benefício | 5º dia útil |
| Plano de saúde | Uma | Plano de Saúde Colaboradores | Dia 10 |
| Provisões de 13º e férias | Nenhuma: só informação | | |

- A competência é o último dia do mês trabalhado. O vencimento sem expediente bancário antecipa.
- Contas mais informação dão sempre o custo da folha. O teste confere.
- Na prévia, a pessoa muda fornecedor, descrição, valor, categoria, centro de custo, competência e vencimento.

## Quem saiu no mês

Quem foi demitido durante o mês entra na folha dele, marcado "demitido neste mês", com o custo do mês e a hora extra lançada
antes (D-42). Em Lançar no financeiro a conta da pessoa vem desmarcada, porque o acerto é pago na rescisão. As guias e os
benefícios são do conjunto: vêm marcados e dizem quantos demitidos têm. Confira o valor com o contador.

Quem foi admitido durante o mês (depois do dia 1º) entra na folha com o salário do mês inteiro. Em Lançar no financeiro a
conta de salário vem desmarcada, com o proporcional ao lado (dias trabalhados sobre 30; admissão em 08/03 = 24 dias). O
valor não é trocado sozinho: a pessoa ajusta e marca. Mês fechado antes desta mudança mostra o aviso depois de refeito.

## Configuração por regime

No Simples e no MEI o item INSS nasce desligado e aparece só como informação. No Anexo III, o INSS patronal já está no DAS;
no Anexo IV, a empresa liga o item. No Presumido e no Real, tudo nasce ligado. A guia de cada encargo é sugerida pelo nome e pode ser trocada.

## Regras de segurança

- Cada item tem uma chave única por mês no banco. Duas abas lançando juntas criam uma conta só.
- Uma linha recusada desfaz o lançamento inteiro.
- Conta cancelada libera a chave, e o item pode ser lançado de novo. A conta antiga não reabre, para não dobrar.
- Conta lançada à mão no mesmo mês aparece na linha. O valor proposto é a diferença, e a linha vem desmarcada. Vale também para o adiantamento salarial.
- Férias lançadas no mesmo mês: a linha da pessoa vem desmarcada, com a conta das férias. O valor continua o da folha, para conferir os dias trabalhados.
- Reabrir mostra as contas já lançadas. As em aberto podem ser canceladas junto. A conta com pagamento nunca muda.
- Refeita a folha com outro valor, a prévia mostra o valor antes e o de agora.
- Competência fechada no financeiro não aceita lançar nem cancelar.

## Permissões e sigilo

Ver e configurar pedem Custo de pessoal. Lançar e cancelar pedem também Fluxo de caixa. Sem Custo de pessoal, salário,
FGTS e INSS seguem o sigilo da folha: o total entra, sem nome nem valor individual. Os benefícios da empresa aparecem normalmente.

## Limite conhecido

O Frivo não calcula o INSS e o IRRF descontados do colaborador. O salário sai sem esses descontos, e a guia sai só com a
parte da empresa. Ajuste pelo holerite na prévia: o que sai do salário soma na guia.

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
