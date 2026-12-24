-- D-36: as contas criadas antes da mudança que contam em outro mês na DRE por competência. SÓ LEITURA: não muda nada.
-- Comissão: o mês do fechamento. Medição: o mês da aprovação (dia de Brasília). Documento de veículo: a data de início da
-- validade não era guardada, então a consulta lista a conta para conferir na apólice ou na guia.
-- Conta com data de competência já informada, cancelada ou excluída fica de fora.
SELECT 'Comissão' AS origem, cp.empresa_id, cp.numero, cp.fornecedor AS nome, cp.valor_total AS valor, cp.status::text AS situacao,
       to_char(cp.data_vencimento, 'YYYY-MM') AS mes_hoje, f.competencia AS mes_pela_regra
  FROM contas_pagar cp
  JOIN desempenho_fechamento_linhas l ON l.conta_pagar_id = cp.id
  JOIN desempenho_fechamentos f ON f.id = l.fechamento_id AND f.situacao = 'FECHADO'
 WHERE cp.data_competencia IS NULL AND cp.status <> 'CANCELADO' AND to_char(cp.data_vencimento, 'YYYY-MM') <> f.competencia
UNION ALL
SELECT 'Medição de obra', cr.empresa_id, cr.numero, m.numero::text, cr.valor, cr.status::text,
       to_char(cr.data_vencimento, 'YYYY-MM'), to_char(m.aprovada_em AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')
  FROM contas_receber cr
  JOIN projeto_medicoes m ON m.id = cr.projeto_medicao_id
 WHERE cr.data_competencia IS NULL AND cr.status <> 'CANCELADO' AND cr.excluida_em IS NULL AND m.aprovada_em IS NOT NULL
   AND to_char(cr.data_vencimento, 'YYYY-MM') <> to_char(m.aprovada_em AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM')
UNION ALL
SELECT 'Documento de veículo', cp.empresa_id, cp.numero, d.nome, cp.valor_total, cp.status::text,
       to_char(cp.data_vencimento, 'YYYY-MM'), 'conferir'
  FROM contas_pagar cp
  JOIN veiculo_documentos d ON d.conta_pagar_id = cp.id
 WHERE cp.data_competencia IS NULL AND cp.status <> 'CANCELADO'
 ORDER BY 1, 2, 3;
