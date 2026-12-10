-- Fluxo de caixa e extrato: o que existe hoje em cada empresa. SÓ LEITURA (nenhum comando muda dado).
-- Rodar no banco de produção (Neon), no editor SQL, uma consulta por vez, antes do PR F1. Devolver o resultado
-- ao Edione: responde a pergunta 2 (movimentos sem conta) de docs/fluxo-extrato/perguntas.md.

-- 1. Contas bancárias por empresa: quantas, quantas sem saldo inicial e quantas sem a data do saldo inicial
SELECT e.nome AS empresa,
       count(cb.id) AS contas,
       count(cb.id) FILTER (WHERE cb.ativo) AS ativas,
       count(cb.id) FILTER (WHERE cb.saldo_inicial IS NULL) AS sem_saldo_inicial,
       count(cb.id) FILTER (WHERE cb.saldo_inicial_em IS NULL) AS sem_data_do_saldo_inicial
FROM empresas e LEFT JOIN contas_bancarias cb ON cb.empresa_id = e.id
GROUP BY e.nome ORDER BY e.nome;

-- 2. Recebimentos (não estornados) com e sem conta, por empresa, e o período deles
SELECT e.nome AS empresa,
       count(r.id) AS recebimentos,
       count(r.id) FILTER (WHERE r.conta_bancaria_id IS NULL) AS sem_conta,
       sum(r.valor) FILTER (WHERE r.conta_bancaria_id IS NULL) AS valor_sem_conta,
       min(r.data) AS primeiro, max(r.data) AS ultimo
FROM empresas e JOIN conta_receber_recebimentos r ON r.empresa_id = e.id AND r.estornado_em IS NULL
GROUP BY e.nome ORDER BY e.nome;

-- 3. Contas recebidas antigas, sem linha de recebimento (entram no saldo pela data de recebimento)
SELECT e.nome AS empresa, count(c.id) AS recebidas_antigas, sum(c.valor) AS valor
FROM empresas e JOIN contas_receber c ON c.empresa_id = e.id
WHERE c.status = 'RECEBIDO' AND c.valor_recebido = 0 AND c.excluida_em IS NULL
GROUP BY e.nome ORDER BY e.nome;

-- 4. Pagamentos (não estornados) por empresa: hoje nenhum tem conta (o P0 do Contas a pagar cria a coluna)
SELECT e.nome AS empresa, count(p.id) AS pagamentos, sum(p.valor) AS valor,
       count(p.id) FILTER (WHERE coalesce(trim(p.banco), '') <> '') AS com_texto_de_banco,
       min(p.data_pagamento) AS primeiro, max(p.data_pagamento) AS ultimo
FROM empresas e
JOIN contas_pagar cp ON cp.empresa_id = e.id
JOIN pagamentos_conta_pagar p ON p.conta_pagar_id = cp.id AND p.estornado_em IS NULL
GROUP BY e.nome ORDER BY e.nome;

-- 5. Os textos de banco mais usados nos pagamentos (ajudam a apontar a conta em lote depois)
SELECT e.nome AS empresa, trim(p.banco) AS banco_digitado, count(*) AS pagamentos
FROM empresas e
JOIN contas_pagar cp ON cp.empresa_id = e.id
JOIN pagamentos_conta_pagar p ON p.conta_pagar_id = cp.id AND p.estornado_em IS NULL
WHERE coalesce(trim(p.banco), '') <> ''
GROUP BY e.nome, trim(p.banco) ORDER BY e.nome, count(*) DESC;

-- 6. Recebimentos de contas canceladas ou excluídas (hoje o saldo conta, o Realizado não)
SELECT e.nome AS empresa, count(r.id) AS recebimentos, sum(r.valor) AS valor
FROM empresas e
JOIN conta_receber_recebimentos r ON r.empresa_id = e.id AND r.estornado_em IS NULL
JOIN contas_receber c ON c.id = r.conta_receber_id
WHERE c.status = 'CANCELADO' OR c.excluida_em IS NOT NULL
GROUP BY e.nome ORDER BY e.nome;
