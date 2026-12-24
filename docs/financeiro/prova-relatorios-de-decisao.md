# Prova dos relatórios de decisão

Uma empresa fictícia com dois anos de movimento (2025 e 2026), sorteada com semente fixa. Cada número dos relatórios é refeito por consulta direta nos registros, sem usar nenhuma função do sistema, e comparado no centavo.

- Empresa: `tests/unit/helpers/empresa-dois-anos.ts`
- Prova: `tests/unit/prova-decisao-dois-anos-pg.test.ts`

```bash
PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/prova-decisao-dois-anos-pg
```

## O que a empresa tem

Seis colaboradores (CLT, PJ e diarista; uma admissão e uma demissão no meio), 12 clientes, 4 contratos, 2 obras, 3 veículos e 6 produtos. Os casos difíceis entram de propósito:

- virada do ano, com visita das 20h às 23h30 de 31/12, que termina já em 1º/01 no horário universal;
- agosto de 2025 sem movimento;
- OS reaberta, OS cancelada e venda cancelada;
- reembolso ao técnico por despesa de campo;
- conta rateada, parcelada, paga em parte e com recebimento estornado;
- fatura com mais de uma OS e com imposto retido;
- visita com parte da equipe ausente.

## O que é conferido

| Número | A conta de fora | Comparado com | Períodos |
|---|---|---|---|
| Margem por OS, obra, contrato e cliente | Receita da competência com o imposto retido somado de volta, menos material, horas, campo e terceiros | Cada linha, o total e o mês a mês | Oito, com cada ano, a virada, o mês parado e um intervalo quebrado |
| Margem por técnico | Horas de cada um × custo por hora | Cada linha; o total com a visão por OS | Oito |
| Atividades, horas e notas | Da chegada à conclusão, menos pausas, só de quem estava | Relatórios e Desempenho | 24 meses |
| Comissões | 5% do serviço, na proporção do recebido | Lançamentos, relatório do mês e extrato do vendedor | 24 meses |
| Custo de pessoal | Salário, extras, encargos de 55,24% na CLT, benefícios e descontos | Folha do mês, pessoa a pessoa | 24 meses |
| Situação dos contratos | Cobranças pelo vencimento | Recebido, a vencer e vencido | Oito |
| Orçamentos ganhos e perdidos | Pela criação e pelo dia da resposta | Situação dos orçamentos e Relatórios | Oito |
| Veículos | Dias de uso e diferença de hodômetro | Cada veículo; a soma dos meses com o ano | Oito, e os 12 meses de 2026 |
| Giro, curva ABC e estoque parado | Movimentos, saldo de cada dia e custo médio | Cada produto; saldo e custo da Posição de estoque | Oito |
| Planilha, CSV e PDF | O total da tela | O arquivo aberto e lido | O ano |

## Defeitos achados

| Defeito | Efeito | Situação |
|---|---|---|
| Visita em aberto dividia o tempo das visitas seguintes da mesma pessoa | Mão de obra menor na margem e na obra; horas menores nos relatórios, no Desempenho e na comissão por horas | Corrigido |
| Nota do cliente ia para quem não estava na OS | Satisfação errada no Desempenho e em Avaliações | Corrigido |
| Conta rateada paga em parte perdia ou repetia um centavo (achado antes desta prova) | Análises por categoria e por centro | Corrigido, com teste próprio |

## Mesmo assunto, contas diferentes

Estas contas são diferentes por definição. A dica de cada uma diz qual é.

| Número | Uma tela | Outra tela |
|---|---|---|
| Orçamentos aprovados | Situação dos orçamentos: pela data de criação | Relatórios, Total aprovado: pelo dia da aprovação |
| Valor do estoque | Giro, Valor em estoque: o saldo no fim do período, mais o separado para OS | Posição de estoque, Custo total: o saldo de hoje, mais o separado para OS |
| Contrato | Situação dos contratos: cobranças pelo vencimento | Margem por contrato: receita da competência menos os custos |
| Margem por OS e por técnico | Sem a mensalidade do contrato, que não é de uma OS | Margem por contrato e por cliente: com a mensalidade |

## Em aberto

**Comissão da venda cobrada pela obra.** A comissão por recebimento só enxerga faturas. Quando a obra cobra a venda pelo plano de recebimento ou pela medição, não há fatura ligada ao orçamento, e a comissão do vendedor fica prevista para sempre. Falta decidir a regra de liberação.
