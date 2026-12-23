# Conferência dos números, terceira rodada: o que sai do sistema (22/12)

Continuação de [conferencia-numeros.md](conferencia-numeros.md) e [conferencia-segunda-rodada.md](conferencia-segunda-rodada.md).
A pergunta desta rodada: o mesmo valor é igual na tela, no PDF, na planilha, no e-mail, no portal, no app do gestor e na
Frivo IA? A conta foi feita à mão antes, e o número esperado fica no teste.

| Área | Teste |
|---|---|
| Contas a receber, contas a pagar e faturas | `tests/unit/conferencia-saidas-contas-pg.test.ts` |
| DRE, competência, fluxo de caixa, extrato e saldos | `tests/unit/conferencia-saidas-resultado-pg.test.ts` |
| Contratos, orçamentos e licitações | `tests/unit/conferencia-saidas-comercial-pg.test.ts` |
| Comissão e estoque | `tests/unit/conferencia-saidas-comissao-estoque-pg.test.ts` |
| Contagem do almoxarifado | `tests/unit/conferencia-estoque-frota-pg.test.ts` |

Casos usados: 100,00 em três partes, quantidade quebrada, baixa às 23h30 do último dia do mês e do ano, conta parcial,
estornada, renegociada, rateada, cancelada e com retenção.

## 1. Contagem do almoxarifado (decisão de 22/12)

Com "Controlar estoque do veículo" ligado, o esperado no almoxarifado é o saldo da empresa menos o que está nos veículos.
Antes a contagem comparava com o saldo da empresa inteira, e o material dos veículos virava falta.

A conta à mão, em kg, a 12,50 o kg:

| Passo | Empresa | Van 1 | Van 2 | Van 3 |
|---|---:|---:|---:|---:|
| Entrada de 100; Van 1 contada com 6 | 100,00 | 6,00 | | |
| Van 1 carrega 4,5 e usa 2,25 | 97,75 | 8,25 | | |
| Van 2, nunca contada, carrega 3 e usa 1 | 96,75 | 8,25 | 2,00 | |
| Van 3 carrega 1 e usa 5 | 91,75 | 8,25 | 2,00 | 0,00 |
| 10 separados para uma OS e carregados na Van 1 | 81,75 | 8,25 | 2,00 | 0,00 |

Almoxarifado: 81,75 − 10,25 = **71,50**. Contados 70: falta 1,5, ou 18,75. A regra antiga acusava falta de 11,75.

- **Veículo nunca contado:** entra só o que foi carregado menos o usado, e a tela avisa a placa.
- **Nunca menos que zero:** usar mais do que havia no veículo quer dizer que o material saiu do almoxarifado sem registro.
- **Separado para a OS:** não desconta de novo, porque a separação já tirou do saldo da empresa.
- **Almoxarifado contado antes do veículo:** a primeira contagem do veículo, quando aprovada, corrige a conta do almoxarifado que ainda está para conferir.
- **Contagem já aprovada:** não muda.

## 2. O que não batia

### Contas e faturas

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 1 | Rascunho de fatura com serviço, produto e retenção, salvo de novo | 61,75 **gravado** | 49,40 | A retenção era calculada também sobre o produto |
| 2 | Retenções no detalhe da conta a receber | 47,50 e 14,25 | 38,00 e 11,40 | O mesmo motivo |
| 3 | "Total do filtro" de Contas a receber | 11.060,78 | 11.160,78 | Faltava o que já tinha entrado da conta renegociada; o card Total contava |
| 4 | Frivo IA, consulta de OS com permissão do financeiro | erro | responde | Lia um campo que não existe |
| 5 | Frivo IA, maiores vencidos | 1,00 em primeiro lugar; vencimento um dia antes | 900,62 em primeiro | Ordenava pelo valor cheio, e não pelo que falta |
| 6 | Frivo IA, faturas do cliente | 1.000,02 | 950,02 | Ignorava o desconto |

### Resultado e caixa

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 7 | Frivo IA, faturado do mês | 10.606,78 | 1.223,45 | Somava pelo vencimento, e não pela competência |
| 8 | Gráfico de vendas, venda parcelada sem data de competência | 200,00 em nov. e 925,05 em dez. | 300,00 e 825,05 | A venda se espalhava pelos meses das parcelas |
| 9 | DRE e Visão de caixa por e-mail agendado, coluna Acumulado | −394,28000000000014 | −394,28 | Resto de conta na planilha |

### Contratos, orçamentos, comissão e licitações

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 10 | Orçamento com quantidade 0,333: lista, portal, e-mail e planilhas | 99,66 | 99,63 | O total usava três casas; o documento, as duas que ficam gravadas |
| 11 | Contrato com quantidade 0,333 × 10,01 | 3,33 | 3,30 | O mesmo motivo |
| 12 | Material cobrado à parte, 2,345 m × 10,00 (aparece como 2,35 m) | 23,45 | 23,50 | O mesmo motivo |
| 13 | Despesa do orçamento, prévia de 0,5 × 4,27 | 2,13 | 2,14 | O meio centavo descia |
| 14 | Planilha dos itens do orçamento | sem as despesas | linha "Despesa" | A soma da planilha não fechava com o total |
| 15 | Relatório mensal do contrato, mês anterior ao reajuste | 1.302,46 | 1.234,56 | Usava o valor de hoje, e não o da fatura |
| 16 | Próximo vencimento na lista de contratos | 1.234,56 em 05/01 | 800,00 em 05/02 | Contava conta excluída e ignorava o recebido em parte |
| 17 | Comissão de conta renegociada em parcelas, dezembro | 21,66 | 29,17 | O dinheiro que entrava nas parcelas não liberava a comissão |
| 18 | Sessão de licitação às 21:00 | dia seguinte | no dia | 21:00 em Brasília é meia-noite em UTC |
| 19 | Frivo IA, contrato vencido | Ativo | Vencido | Não olhava a data do fim. Agora informa também o valor por mês e por ano |

### Estoque

| | Onde | Mostrava | Certo | Motivo |
|---|---|---|---|---|
| 20 | Contagem do almoxarifado | falta de 11,75 | falta de 1,5 | Seção 1 |
| 21 | Contagem no celular: "Aprovar tudo" e "Concluir contagem" | cobertos pela barra de navegação | recebem o toque | Não havia como aprovar nem concluir pelo celular |
| 22 | Conta inativa, aba Movimentações: planilha e impressão | vazias | as linhas da tela | Só as contas ativas eram aceitas no arquivo |

## 3. Valores iguais em todos os canais conferidos

| Valor | Esperado | Canais |
|---|---:|---|
| Vencido a receber | 1.985,39 | cards, posição de contas, planilha de inadimplentes, Frivo IA |
| Em aberto a receber | 2.812,05 | lista, posição de contas, Frivo IA |
| Em aberto a pagar | 873,42 | lista, posição de contas |
| Relação de contas de dezembro, em aberto | 1.920,63 | CSV, Excel, PDF e pacote do contador |
| Cliente com atraso: vencido e em aberto | 1.300,72 e 2.010,73 | lembrete por e-mail, portal, Frivo IA |
| Conta parcial de 1.000,00: falta | 666,67 | lista, detalhe, planilha, cobrança, e-mail, portal, Frivo IA |
| Fatura com desconto e retenção: nota e a pagar | 950,02 e 900,62 | nota: lista, link, impressão, e-mail e portal; a pagar: conta e cobrança |
| Resultado da DRE: out., nov., dez. e ano | 2.829,84; 9.004,50; −2.745,95; 9.088,39 | tela, CSV, Excel e PDF agendados, pacote do contador |
| Saldo projetado de dezembro | 19.321,72 | fluxo de caixa (tela, planilha, impressão), extrato, Frivo IA |
| Orçamento | 99,63 | lista, ficha, link, impressão, portal, e-mail, planilhas |
| Contrato depois do reajuste | 1.302,46 | lista, ficha, ações em massa, backup, Frivo IA |
| Comissão de novembro e dezembro, por recebimento | 16,67 e 29,17 | relatório, prévia, planilha do fechamento, conta a pagar |
| Estoque: saldo e custo médio | 8,667 e 10,777 | lista, ficha, consulta de custos; o backup traz o saldo |

## 4. Para decidir

Só o item 2 foi mudado.

1. **Valor total do contrato depois do reajuste.** A ficha continua com 24 × o valor antigo, 29.629,44; o certo é 30.444,24. Recomendação: somar o já cobrado com o que falta pelo valor novo.
2. **Fatura com retenção para o cliente.** Decidido em 22/12 e feito: e-mail, portal e PDF mostram Valor da fatura (950,02), Impostos retidos (49,40) e Valor a pagar (900,62), em destaque e igual ao boleto.
3. **Comissão de renegociação com juros ou desconto.** Visto no código, sem teste: os juros adiantam a comissão, e com desconto uma parte nunca é liberada. Recomendação: usar a proporção paga da conta nova.
4. **Quantidade com três casas no orçamento, no contrato e na OS.** O sistema guarda duas: 2,345 m vira 2,35 m, e o total agora segue o que aparece. Guardar três casas pede mudança no banco.
5. **Dinheiro recebido em conta inativa ou antes do saldo inicial.** Corrigido em 23/12: o fluxo de caixa também conta. Ver [diferencas-de-regra.md](diferencas-de-regra.md).
6. **Mensalidade prevista de contrato.** O Gráfico de vendas inclui; o faturado da Frivo IA, não. Recomendação: a IA dizer que não inclui.
7. **Pacote do contador.** A relação de contas segue o vencimento, e a DRE, a competência; no mesmo mês, não fecham entre si. Recomendação: uma nota no LEIA-ME do pacote.
8. **Pagamento parcial no portal.** Visto no código: o cliente vê o saldo, mas não o que já pagou daquela conta. Recomendação: mostrar.
9. **"Valor mensal" nas ações em massa de contratos.** Traz o valor da cobrança: 1.000,00 no trimestral. Recomendação: renomear para "Valor da cobrança", depois do #1325.
10. **Visita às 21:00 em ponto.** O sistema grava a OS sem horário como meia-noite UTC, que é 21:00 em Brasília. As telas que mostram a hora podem tratar as duas como dia sem horário. Na licitação foi corrigido, porque ela sempre tem hora. Nas OS, pede um campo próprio.

## 5. O que não existe no produto

- **App do gestor:** são as mesmas telas do escritório no celular; não há conta separada.
- **Frivo IA:** não tem consulta de DRE, saldo por conta, orçamento, comissão, estoque nem licitação.
- **Portal:** não foi encontrada página de contratos com valor.
- **DRE:** não tem página de impressão própria.
- **Licitações:** não têm exportação.
- **Estoque:** a lista não mostra o valor total.

## 6. Dado antigo a conferir

As correções valem daqui para a frente. As consultas só leem; foram testadas na base local, não em produção.

Fatura com produto e retenção gravada errada:

```sql
WITH f AS (
  SELECT m.id, m.empresa_id, m.numero, m.status::text AS status, m.valor_liquido, m.valor_retencoes,
         COALESCE(SUM(i.valor_total) FILTER (WHERE i.tipo::text = 'SERVICO'), 0) * m.valor_liquido / NULLIF(m.valor_total, 0) AS base,
         ARRAY[m.ret_iss_aliquota, m.ret_ir_aliquota, m.ret_pis_aliquota, m.ret_cofins_aliquota, m.ret_csll_aliquota, m.ret_inss_aliquota] AS aliquotas
  FROM medicoes m JOIN medicao_itens i ON i.medicao_id = m.id
  WHERE m.valor_retencoes > 0 AND m.status::text <> 'CANCELADA'
  GROUP BY m.id
  HAVING BOOL_OR(i.tipo::text = 'PRODUTO')
), c AS (
  SELECT f.*, (SELECT SUM(ROUND(f.base * a / 100, 2)) FROM unnest(f.aliquotas) a WHERE a IS NOT NULL) AS retencao_certa FROM f
)
SELECT empresa_id, numero, status, valor_liquido, ROUND(base, 2) AS base_servicos, valor_retencoes AS retencao_gravada, retencao_certa
FROM c WHERE ABS(valor_retencoes - retencao_certa) > 0.05 ORDER BY 1, 2;
```

Contagem do almoxarifado aprovada que lançou falta, em empresa com o estoque do veículo ligado. A falta pode ser o material dos veículos:

```sql
SELECT i.empresa_id, c.numero AS contagem, p.nome AS produto, i.saldo_sistema, i.quantidade AS contado, m.quantidade AS ajuste, m.data
FROM contagem_estoque_itens i
JOIN contagens_estoque c ON c.id = i.contagem_id AND c.local_tipo = 'ALMOXARIFADO'
JOIN configuracoes g ON g.empresa_id = i.empresa_id AND g.controlar_estoque_veiculo
JOIN movimentacoes_estoque m ON m.id = i.movimentacao_id AND m.quantidade < 0
JOIN produtos p ON p.id = i.produto_id
ORDER BY i.empresa_id, m.data;
```

Contrato com valor diferente da soma dos itens menos o desconto:

```sql
SELECT c.empresa_id, c.numero, c.status, c.valor_mensal AS gravado, x.itens AS soma_dos_itens, x.certo
FROM contratos c JOIN LATERAL (
  SELECT s.itens, round(s.itens - CASE c.desconto_tipo::text WHEN 'PERCENTUAL' THEN round(s.itens * coalesce(c.desconto,0) / 100, 2) WHEN 'VALOR' THEN coalesce(c.desconto,0) ELSE 0 END, 2) AS certo
  FROM (SELECT sum(round(i.quantidade * i.valor_unitario, 2)) AS itens FROM contrato_itens i WHERE i.contrato_id = c.id) s
) x ON x.itens IS NOT NULL
WHERE c.valor_mensal IS DISTINCT FROM x.certo;
```

Orçamento com linha que não fecha com quantidade × unitário:

```sql
SELECT o.empresa_id, o.codigo, l.descricao, l.quantidade, l.valor_unitario, l.valor_total, o.total_geral
FROM orcamentos o JOIN (
  SELECT orcamento_id, descricao, quantidade, valor_unitario, valor_total FROM orcamento_servicos
  UNION ALL SELECT orcamento_id, descricao, quantidade, valor_unitario, valor_total FROM orcamento_produtos
) l ON l.orcamento_id = o.id
WHERE abs(l.valor_total - l.quantidade * l.valor_unitario) > 0.005 * l.quantidade + 0.005;
```

Venda parcelada sem data de competência, que muda de mês no Gráfico de vendas:

```sql
SELECT empresa_id, numero, valor, data_vencimento FROM contas_receber
WHERE status = 'PARCELADO' AND data_competencia IS NULL AND excluida_em IS NULL ORDER BY empresa_id, data_vencimento;
```

A comissão de conta renegociada em parcelas que já recebeu dinheiro passa a ser liberada no próximo cálculo. Pode aparecer valor de meses anteriores em aberto.

## 7. O que não foi conferido

- **PDF aberto de volta:** só a relação de contas, a DRE agendada e a DRE do pacote do contador. No orçamento e na fatura, foi conferido o conteúdo da página que vira PDF.
- **PDF da Visão de caixa, das baixas e da DRE por centro agendados:** conferida só a planilha, que usa a mesma tabela.
- **Recibo, confirmação de pagamento e valor pago no portal:** são do #1325.
- **WhatsApp, boleto, proposta comercial, venda recorrente e orçamento com opções.**
- **Fatura com várias contas e retenção em parcelas.**
- **Ficha nova da licitação:** é do #1351.
- **Frivo IA:** foi conferido o dado que ela recebe, não a frase que ela escreve.
