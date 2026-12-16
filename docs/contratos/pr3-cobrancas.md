# Contratos PR3 — Cobranças como no CA

Na visualização do contrato (aba Faturamento e cobranças, e o reajuste na aba Contrato). Tudo derivado, nada digitado,
nenhuma coluna nova (sem SQL).

## Parcela X de N

- Cada cobrança do contrato mostra "Parcela X de N" no lugar de "Conta a receber:".
- X: a posição da competência desde o início do contrato, no passo da periodicidade (mensal 1, trimestral 3...).
- N: o número de cobranças da vigência, a mesma conta do valor total (`mesesDaVigencia` / passo). Contrato sem fim:
  só "Parcela X". Competência fora da vigência (antes do início, depois do fim): sem rótulo.
- A parcela de uma conta parcelada continua com o "Parcela x/y" dela.
- Regra pura: `lib/contratos/parcela.ts` (`parcelaDoContrato`, `textoParcela`); montada em `cobrancasDoContrato`
  (`lib/financeiro/conta-receber-server.ts`); mostrada em `ContasReceberVinculadas` (`rotulo`).

## Histórico das cobranças por ano

- Tabela "Histórico por ano" debaixo das cobranças: Ano, Cobranças, Total, Recebido, A receber; do mais recente.
- O ano é o da competência (sem ela, o do vencimento). Recebido e a receber pelas mesmas regras do Contas a Receber
  (`recebidoDaConta`, `saldoDaConta`). A cancelada fica de fora; a parcelada entra pelas parcelas.
- `cobrancasPorAno` em `lib/contratos/parcela.ts`.

## Último reajuste

- Na seção "Reajuste anual": "Último reajuste: dd/mm/aaaa: x% (R$ a para R$ b)", o aplicado mais recente (o
  dispensado não muda o valor e não conta). O histórico completo continua em "Aditivos e reajustes".

## Testes

- `tests/unit/contrato-parcela.test.ts`: parcela (mensal, trimestral, indeterminado, fora da vigência), por ano,
  último reajuste.
- `tests/unit/contrato-visualizacao-pg.test.ts` (+1, PostgreSQL real): a página mostra as parcelas, a tabela por ano
  e o último reajuste.
