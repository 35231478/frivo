# Conferência dos números, segunda rodada (22/12)

Continuação de [conferencia-numeros.md](conferencia-numeros.md). O método é o mesmo: a conta é feita à mão antes, depois
comparada com o que o Frivo mostra, e o número esperado fica no teste. O "hoje" da conferência é 22/12/2026.

| Área | Teste |
|---|---|
| Comissões, custo de pessoal, custo-hora na margem e na obra | `tests/unit/conferencia-pessoal-pg.test.ts` |
| Contrato, Faturar o mês, retenções por nota | `tests/unit/conferencia-contrato-notas-pg.test.ts` |
| Estoque, contagem e frota | `tests/unit/conferencia-estoque-frota-pg.test.ts` |
| Operacional, avaliações e arquivos exportados | `tests/unit/conferencia-operacional-pg.test.ts` |

## 1. O que não batia

### Contrato, fatura e notas

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 1 | Fatura com dois contratos do mesmo cliente: contas a receber | 1.805,00 e 0,00 | 855,00 e 950,00 | A linha era ligada ao contrato por um texto que os itens do contrato não têm desde 15/12 |
| 2 | Mês em aberto, anterior ao reajuste | 1.302,46 | 1.234,56 | A fatura usava o valor atual do contrato, e não o da parcela prevista |
| 3 | Valor mudado só em uma parcela | 1.302,46 | 1.400,00 | O mesmo motivo |
| 4 | OS do contrato concluída às 23h30 do último dia do mês | fora do mês | 150,00 no mês | O mês era cortado em UTC, três horas à frente de Brasília |
| 5 | Item de 0,5 × 4,27; imposto de 2,01% sobre 50,00 | 2,13; 1,00 | 2,14; 1,01 | O meio centavo descia em alguns valores. Vale para orçamento, contrato, reajuste, fatura e nota |
| 6 | Fatura manual com duas linhas de 2,14 | 4,27 | 4,28 | O total não era a soma das linhas |
| 7 | Margem por contrato, com dois contratos na fatura | imposto só no primeiro | 900,00 e 1.000,00 | A retenção inteira ia para a primeira conta |
| 8 | Total anual na lista de contratos | 9.999,96 | 10.000,00 | Multiplicava por 12 o mês já arredondado |
| 9 | Caução de 2,5% sobre 97,00 | 2,42 | 2,43 | O meio centavo |

### Comissões e custo de pessoal

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 10 | Comissão de 5% sobre 201,50 | 10,07 | 10,08 | O meio centavo |
| 11 | Hora extra: 1,5 h × 13,35 | 20,02 | 20,03 | O meio centavo |
| 12 | Comissões do mês, por recebimento, em novembro | 26,75 | 26,74 | Cada mês era arredondado sozinho, e três parcelas somavam 50,01 |
| 13 | Comissões do mês, por emissão, em dezembro | 525,00 | 535,00 | A fatura sem ISS parecia cobrir só parte da venda |
| 14 | Comissão do técnico já estornada | continuava no relatório | sai | O estorno só era visto no fechamento |
| 15 | Comissão de contrato: mensalidade paga em novembro e dezembro | 0,00 e 300,00 | 120,00 e 180,00 | Ia toda para o mês do último pagamento |
| 16 | Comissão de contrato depois do reajuste | 300,00 | 320,00 | A primeira conta usava o valor antigo |
| 17 | Base da comissão com desconto em três linhas | 200,01 | 200,00 | O desconto era arredondado linha a linha |
| 18 | Vencimento do fechamento feito às 23h30 de 29/12 | 30/12 | 29/12 | O dia era lido em UTC, três horas à frente de Brasília |
| 19 | Mão de obra da obra e da Margem | 60,07 e 60,08 | 60,08 nas duas | Duas contas diferentes para as mesmas horas |
| 20 | Horas em duas OS ao mesmo tempo, em empresa grande | 1 h | 0,5 h | A consulta parava em 2.000 atividades |

### Estoque e frota

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 21 | Separar, consumir ou devolver com cliques simultâneos | 70 | 90 | O mesmo movimento era gravado mais de uma vez |
| 22 | Material corrigido no campo, em simultâneo | 21 | 17 | O mesmo motivo |
| 23 | Nota já lançada, salva por outra aba | "Conciliada" | "Lançada" | Podia ser lançada no estoque em dobro |
| 24 | O mesmo produto em duas contagens abertas | 6 | 8 | A falta era descontada duas vezes |
| 25 | A mesma falta em duas contagens do veículo | 48 | 49 | O mesmo motivo |
| 26 | Documento do veículo com valor, salvo de novo | 4 contas a pagar | 1 | Cliques simultâneos, ou salvar sem recarregar a página |
| 27 | Revisão vencida pela quilometragem | "próxima" | "vencida" | Só a data era conferida |
| 28 | Documento do veículo perto do vencimento | "Vence em 30 dias" sempre | os dias que faltam | O texto era fixo |
| 29 | Seguro e revisão no painel | página inexistente | o veículo | Link errado |

### Operacional, avaliações e arquivos

| | Onde | Mostrava | Certo | Motivo |
|---|---|---:|---:|---|
| 30 | Cumprimento de prazos em empresa grande | 100% | 90% | A conta parava em 2.000 OS |
| 31 | Média das avaliações no cliente | 4,3 em 12 | 4,5 em 11 | Contava a OS cancelada |
| 32 | Média das avaliações na IA | das 5 últimas | de todas | Usava só a lista resumida |
| 33 | Média no Desempenho | 4,6 | 4,5 | Arredondava duas vezes |
| 34 | Pontos do Desempenho | 90,6 | 90,5 | As partes não somavam o total |
| 35 | Prazo no backup | 31/12 21:00 | 01/01/2027 | O dia era convertido como se fosse uma hora |
| 36 | Planilhas com mais de 5.000 linhas | cortadas | inteiras | Havia um limite, sem aviso |
| 37 | Planilha de orçamentos | sem ISS; desconto em % como R$ | com ISS; desconto em R$ | Colunas novas no meio do arquivo: quem lê por posição precisa ajustar |

Os prints estão em `docs/financeiro/prints/numeros2-*-antes-*` e `numeros2-*-depois-*`.

## 2. A conta à mão

### Contrato e notas

| O que | Conta | Esperado |
|---|---|---:|
| Nota com seis impostos | 1.000,00 + 2 × 117,28 = 1.234,56. ISS 24,81, IR 18,52, PIS 8,02, COFINS 37,04, CSLL 12,35 e INSS 135,80 | Retido 236,54; a receber 998,02 |
| A mesma, com uma de duas parcelas cancelada | 12,41 + 9,26 + 4,01 + 18,52 + 6,18 + 67,90 | Retido 118,28 |
| Dois contratos na fatura, ISS de 5% | 1.000,00 menos 10% = 900,00, e 1.000,00. 1.900,00 - 95,00 = 1.805,00 | 855,00 e 950,00 |
| Reajuste de 5,5% | 1.234,56 × 1,055 = 1.302,4608 | 1.302,46 |
| Serviço 800,00, peça 200,00, desconto 100,00 | Base 800,00 - 80,00 = 720,00. ISS 36,00 e INSS 79,20 | Retido 115,20 |
| Contrato de 31/10/2026 a 31/03/2027 | Outubro a fevereiro, que vence dia 28 | 5 cobranças |
| Trimestral de 1.000,00 e mensal de 500,00 | 333,33 + 500,00; 4.000,00 + 6.000,00 | 833,33 por mês; 10.000,00 por ano |
| Caução de 5% em obra de 30.000,00, com entrada de 6.000,00 | 10.000,10 - 2.000,02 - 400,00; 19.999,90 - 3.999,98 - 800,00 | 7.600,08 e 15.199,92 |

### Comissões e custo de pessoal

| O que | Conta | Esperado |
|---|---|---:|
| 50,00 recebida em 3 parcelas de 333,33 | Acumulado 16,67, 33,33 e 50,00 | 16,67 + 16,66 + 16,67 |
| 10% do lucro | 1.000,00 - 100,00 - 350,40 = 549,60 | 54,96 |
| Vendedora, por recebimento | Outubro, novembro, dezembro e janeiro | 16,67; 26,74; 536,67; 5,00 |
| Vendedora, por emissão | Outubro, novembro e dezembro | 50,00; 10,08; 535,00 |
| Fechamento de dezembro | 536,67 + 54,96, vence no 5º dia útil (07/01/2027) | 591,63 |
| Contrato: 10% de 1.000,00 mais 200,00 fixos | 400,00 em 30/11 e 600,00 em 05/12 | 120,00 e 180,00 |
| 10,00 entre três técnicos | A sobra vai para o primeiro | 3,34 + 3,33 + 3,33 |
| CLT com salário de 3.000,00 e adicionais | 4.020,03 + encargos 2.220,67 + benefícios 870,50 - descontos 230,00 | 6.881,20; 31,28 por hora |
| PJ, diarista e autônomo | 4.400,00 ÷ 220; 180,00 × 22 ÷ 176; 2.400,00 ÷ 220 | 20,00; 22,50; 10,91 por hora |
| Folha de dezembro | 6.881,20 + 4.400,00 + 3.960,00 + 2.400,00 | 17.641,20 |
| Mão de obra da obra | 3 × (1h20 a 10,01) + 1h30 a 13,35 | 60,08 |

### Estoque e frota

| O que | Conta | Esperado |
|---|---|---:|
| Custo médio, depois da segunda compra | | 54,5455, depois 50,3024 |
| Nota com fator de conversão | 1.360,00 ÷ 13,6 = 100,00 | Médio 96,80; conta a pagar 1.500,00 |
| Entrada com o saldo negativo | O custo médio recomeça no preço da entrada | 20,00 |
| Contagem com falta de 2,5 | 2,5 × 4,44 | -11,10; saldo 11,5 |
| Aviso de 30 dias dos documentos | 22/12/2026 + 30 dias | até 21/01/2027 |

### Operacional, avaliações e arquivos

| O que | Conta | Esperado |
|---|---|---:|
| Prazos cumpridos em dezembro | 4 de 5 | 80% |
| Prazos cumpridos em empresa grande | 4.509 de 5.010 | 90% |
| Média das avaliações | 50 ÷ 11 | 4,5 |
| Pontos do Desempenho | 34,3 + 26,2 + 30,0 | 90,5 |
| Retornos em 30 e em 90 dias | | 2 (30,30) e 4 (30,33) |
| Planilha de 5.010 linhas de 0,10 | | 501,00 |

## 3. O que já estava certo

- Faturar o mês, fatura, itens, conta a receber, relatório de retenções, DRE e margem, com um contrato por fatura.
- Faturar em duas abas ao mesmo tempo: uma fatura só. Fechar o mês de comissões ou da folha duas vezes: um fechamento só.
- Reabrir e fechar de novo o mês de comissões: o mesmo valor, sem conta em dobro.
- Comissão estornada em parte, comissão sobre o lucro e divisão entre técnicos.
- Folha dos quatro regimes, com lançamento excluído, de outro mês ou de pessoa inativa.
- Aumento de salário: não muda o mês já fechado nem a obra já apontada.
- Custo médio, kit, bonificação e estorno de saída.
- Os relatórios que entraram na master em 22/12: Análise por centros de custo, Receitas e despesas por categoria, Posição de
  contas e Situação dos contratos batem com a planilha da primeira rodada.
- Uma empresa nunca vê números de outra.

## 4. Para decidir

Nada disto foi mudado. São regras, e não contas erradas.

**Estoque e frota**

1. Com "Controlar estoque do veículo" ligado, a contagem do almoxarifado compara com o saldo da empresa inteira, com o que
   está nos veículos. É o caso que mais pesa: a contagem certa do almoxarifado vira falta.
2. O custo da nota não inclui frete, desconto nem IPI. Corrigido em 23/12: [diferencas-de-regra.md](diferencas-de-regra.md). Corrigido em 23/12: [diferencas-de-regra.md](diferencas-de-regra.md).
3. O hodômetro aceita voltar, e a manutenção com quilometragem maior não atualiza a do veículo.
4. Documento renovado, com a conta anterior paga, não gera conta nova.
5. Compras e a planilha do estoque usam o último custo, e não o médio.

**Contrato e notas**

6. A mensalidade entra na DRE e na margem pelo vencimento: a de dezembro que vence em janeiro conta em janeiro.
7. Contrato que começa ou termina no meio do mês cobra o mês inteiro.
8. A retenção prevista em Faturar o mês é calculada linha a linha, e a da fatura, sobre o total. Com serviços que retêm e
   que não retêm na mesma fatura, as duas podem ser diferentes.
9. Cancelar uma fatura anterior ao reajuste devolve a previsão com o valor atual do contrato.
10. O documento da fatura não mostra as retenções.

**Comissões e custo de pessoal**

11. A OS fora de obra usa o custo-hora de hoje: um aumento muda a margem de meses passados.
12. O custo-hora em Custo de pessoal inclui os lançamentos do mês. O da margem e o da obra, não.
13. Quem é admitido no meio do mês entra na folha com o mês inteiro.
14. Uma fatura com parcela cancelada libera a comissão inteira quando o resto é recebido.
15. Planilha da folha com valor no formato 1,234.56 é lida como 1,23, sem aviso.

**Operacional**

16. A avaliação da OS vale para todos os técnicos escalados.
17. Feriado não entra na conta do prazo.
18. 99,5% de prazos cumpridos aparece como 100%.
19. O filtro de alerta das despesas de campo olha só as 2.000 mais recentes, e o relatório mensal do contrato lista até 300
    chamados.

## 5. O que não existe no produto

Quilometragem rodada, consumo por litro, custo por quilômetro, custo mensal por veículo, multas e combustível ligado ao
veículo. Não havia número para conferir. O valor total do estoque e o consumo por período estão no
[PR #1307](https://github.com/35231478/frivo/pull/1307).

## 6. Dado antigo a conferir

As correções valem daqui para a frente. O que já foi gravado não foi mudado. As consultas abaixo só leem, e não foram
executadas em produção.

```sql
-- 1) Fatura com dois contratos ou mais em que uma das contas ficou zerada (o defeito existe desde 15/12)
SELECT m.empresa_id, m.numero AS fatura, c.numero AS conta, c.valor, c.status
FROM contas_receber c JOIN medicoes m ON m.id = c.medicao_id
WHERE m.status <> 'CANCELADA' AND c.excluida_em IS NULL AND c.status <> 'CANCELADO'
  AND EXISTS (SELECT 1 FROM contas_receber z WHERE z.medicao_id = m.id AND z.valor = 0 AND z.contrato_id IS NOT NULL)
ORDER BY m.criado_em;

-- 2) Fatura em que a soma das linhas é diferente do total
SELECT m.empresa_id, m.numero, m.valor_total, SUM(i.valor_total) AS soma
FROM medicoes m JOIN medicao_itens i ON i.medicao_id = m.id
GROUP BY m.id HAVING m.valor_total <> SUM(i.valor_total);

-- 3) Nota lançada no estoque mais de uma vez
SELECT empresa_id, ref_id, produto_id, observacao, COUNT(*) FROM movimentacoes_estoque
WHERE origem = 'COMPRA' AND ref_id IS NOT NULL GROUP BY 1, 2, 3, 4 HAVING COUNT(*) > 1;

-- 4) Estoque baixado pela OS diferente do material dela (pode listar casos certos: conferir um a um)
WITH razao AS (
  SELECT empresa_id, ref_id AS os, produto_id, SUM(quantidade) AS q FROM movimentacoes_estoque
  WHERE origem = 'OS' AND ref_id IS NOT NULL GROUP BY 1, 2, 3
), mat AS (
  SELECT os, produto_id, SUM(q) AS q FROM (
    SELECT ordem_servico_id AS os, produto_id, GREATEST(quantidade_separada, quantidade_consumida) - quantidade_devolvida AS q
    FROM os_materiais WHERE produto_id IS NOT NULL
    UNION ALL
    SELECT ordem_servico_id, produto_id, baixado FROM atividade_materiais WHERE removido_em IS NULL AND produto_id IS NOT NULL
  ) x GROUP BY 1, 2
)
SELECT r.*, m.q AS material FROM razao r LEFT JOIN mat m USING (os, produto_id) WHERE r.q <> -COALESCE(m.q, 0);

-- 5) O mesmo produto ajustado por duas contagens abertas ao mesmo tempo
SELECT a.empresa_id, a.produto_id, a.contagem_id, b.contagem_id AS outra
FROM contagem_estoque_itens a
JOIN contagem_estoque_itens b ON b.produto_id = a.produto_id AND b.contagem_id <> a.contagem_id
JOIN contagens_estoque ca ON ca.id = a.contagem_id
JOIN contagens_estoque cb ON cb.id = b.contagem_id AND cb.veiculo_id IS NOT DISTINCT FROM ca.veiculo_id
WHERE a.movimentacao_id IS NOT NULL AND b.movimentacao_id IS NOT NULL
  AND b.aprovado_em > a.contado_em AND b.aprovado_em < a.aprovado_em;

-- 6) Conta a pagar repetida do documento do veículo
SELECT empresa_id, descricao, valor_total, data_vencimento, COUNT(*) FROM contas_pagar
WHERE descricao LIKE '% · veículo %' AND status <> 'CANCELADO' GROUP BY 1, 2, 3, 4 HAVING COUNT(*) > 1;

-- 7) Comissão de venda com um centavo de diferença
SELECT id, empresa_id, base_valor, taxa, valor, ROUND(base_valor * taxa / 100, 2) AS certo FROM comissoes
WHERE base IN ('PERC_VENDA', 'PERC_LUCRO') AND papel = 'VENDEDOR' AND valor <> ROUND(base_valor * taxa / 100, 2);

-- 8) Lançamento da folha por horas com um centavo de diferença
SELECT id, empresa_id, competencia, horas, valor_hora, valor, ROUND(horas * valor_hora, 2) AS certo FROM folha_lancamentos
WHERE excluido_em IS NULL AND horas IS NOT NULL AND valor_hora IS NOT NULL AND valor <> ROUND(horas * valor_hora, 2);

-- 9) Comissão de contrato: as datas liberadas, para comparar com as dos recebimentos
SELECT c.contrato_id, c.competencia, l.data, l.valor, l.fechamento_id
FROM comissao_lancamentos l JOIN comissoes c ON c.id = l.comissao_id
WHERE c.contrato_id IS NOT NULL AND l.tipo = 'LIBERACAO' ORDER BY 1, 2, 3;
```

Os meses de Desempenho já fechados guardam os pontos e as médias da época do fechamento.

## 7. O que não foi conferido

- O conteúdo dos PDFs, fora o documento da fatura, e o portal do cliente.
- Os números de pessoal na IA e no painel.
- O bônus em dinheiro do Desempenho junto com a comissão, o teto mensal e a troca de vendedor: só pelos testes que já existiam.
- PMOC, solicitações pendentes e o painel "Operação do dia".
- A reserva de material para obra em duas abas ao mesmo tempo.
