-- DIAGNÓSTICO (só leitura, não altera nada). G4, teste de campo de 18/12 (OS-4479, REL-4457 e REL-4458).
-- Até o PR do G4, a OS de UMA atividade ganhava dois relatórios na conclusão, no mesmo instante: o da atividade
-- (escopo ATIVIDADE) e o geral (escopo GERAL), com o mesmo conteúdo. Esta consulta lista esses pares.
-- Para VER as linhas: psql "$DATABASE_URL" -f prisma/sql/diagnostico/relatorio-duplicado-conclusao.sql

-- 1) Os pares: OS com uma atividade só, com relatório da atividade e relatório geral
SELECT
  COALESCE(e."nomeFantasia", e.nome)                                   AS empresa,
  os.numero                                         AS os,
  ra.numero                                         AS relatorio_da_atividade,
  rg.numero                                         AS relatorio_geral,
  ra.status                                         AS status_atividade,
  ra.assinado_em IS NOT NULL                        AS atividade_assinado,
  ra.medicao_id IS NOT NULL                         AS atividade_em_medicao,
  to_char(ra.criado_em, 'YYYY-MM-DD HH24:MI:SS.MS') AS criado_atividade,
  to_char(rg.criado_em, 'YYYY-MM-DD HH24:MI:SS.MS') AS criado_geral
FROM relatorios_os ra
JOIN relatorios_os rg ON rg.ordem_servico_id = ra.ordem_servico_id AND rg.escopo = 'GERAL'
JOIN ordens_servico os ON os.id = ra.ordem_servico_id
JOIN empresas e ON e.id = ra.empresa_id
WHERE ra.escopo = 'ATIVIDADE'
  AND (SELECT count(*) FROM atividades_os a WHERE a.ordem_servico_id = ra.ordem_servico_id) = 1
ORDER BY ra.criado_em DESC;

-- 2) Quantos, por empresa e por situação (o que a limpeza proposta apagaria: RASCUNHO, sem assinatura, fora de medição)
SELECT
  COALESCE(e."nomeFantasia", e.nome) AS empresa,
  count(*) FILTER (WHERE ra.status = 'RASCUNHO' AND ra.assinado_em IS NULL AND ra.medicao_id IS NULL) AS apagaveis,
  count(*) FILTER (WHERE NOT (ra.status = 'RASCUNHO' AND ra.assinado_em IS NULL AND ra.medicao_id IS NULL)) AS ficam,
  count(*) AS total
FROM relatorios_os ra
JOIN empresas e ON e.id = ra.empresa_id
WHERE ra.escopo = 'ATIVIDADE'
  AND EXISTS (SELECT 1 FROM relatorios_os rg WHERE rg.ordem_servico_id = ra.ordem_servico_id AND rg.escopo = 'GERAL')
  AND (SELECT count(*) FROM atividades_os a WHERE a.ordem_servico_id = ra.ordem_servico_id) = 1
GROUP BY 1
ORDER BY total DESC;
