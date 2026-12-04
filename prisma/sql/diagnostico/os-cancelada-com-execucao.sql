-- DIAGNÓSTICO (só leitura) — OS CANCELADA com execução registrada pelo app do técnico.
-- Teste do Edione (04/12): a OS-4470 foi cancelada no escritório e o técnico registrou chegada, iniciou e concluiu;
-- o cliente recebeu "Técnico chegou ao local". O PR que corrige isso não mexe em dado nenhum: esta consulta só lista
-- os casos que já aconteceram, para o escritório decidir (reabrir a OS ou deixar como está).
-- Pode trazer OS executada ANTES de ser cancelada (o que é normal): confira a data do cancelamento no histórico da OS.
--   psql "$DATABASE_URL" -f prisma/sql/diagnostico/os-cancelada-com-execucao.sql
SELECT
  e.nome                                   AS empresa,
  COALESCE(os.chamado_numero, os.numero)   AS os,
  os.atualizado_em                         AS os_atualizada_em,
  a.titulo                                 AS atividade,
  a.status                                 AS status_atividade,
  a.iniciada_em,
  a.concluida_em,
  (SELECT string_agg(av.evento || ' ' || to_char(av.registrado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI')
                     || ' (' || av.aviso_status || ')', ', ' ORDER BY av.registrado_em)
     FROM atividade_avisos av WHERE av.atividade_id = a.id)            AS avisos_registrados,
  (SELECT count(*) FROM atividade_avisos av
     WHERE av.atividade_id = a.id AND av.aviso_status = 'ENVIADO')      AS avisos_enviados_ao_cliente
FROM ordens_servico os
JOIN empresas e      ON e.id = os.empresa_id
JOIN atividades_os a ON a.ordem_servico_id = os.id
WHERE os.status = 'CANCELADA'
  AND (a.iniciada_em IS NOT NULL OR a.concluida_em IS NOT NULL
       OR EXISTS (SELECT 1 FROM atividade_avisos av WHERE av.atividade_id = a.id))
ORDER BY e.nome, os.atualizado_em DESC, a.titulo;
