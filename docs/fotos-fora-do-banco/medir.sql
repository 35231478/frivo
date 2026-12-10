-- Fotos e arquivos dentro do banco: quanto pesam e de onde vem o tráfego. SÓ LEITURA (nenhum comando muda dado).
-- Rodar no banco de produção (Neon), no editor SQL, uma consulta por vez. Devolver o resultado de todas.
-- As 6 e 7 (no fim) medem o que ainda falta da parte (b): é por elas que se escolhe a ordem do que sobra.

-- 1. As 20 tabelas mais pesadas (dados + índices + TOAST, onde o base64 mora)
SELECT c.relname AS tabela,
       pg_size_pretty(pg_total_relation_size(c.oid)) AS total,
       pg_size_pretty(pg_total_relation_size(c.reltoastrelid)) AS toast,
       c.reltuples::bigint AS linhas_aprox
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = current_schema() AND c.relkind = 'r'
ORDER BY pg_total_relation_size(c.oid) DESC
LIMIT 20;

-- 2. As tabelas de foto: quantas linhas, quanto da foto ainda mora no banco e quanto já está no armazenamento
SELECT 'fotos_atendimento' AS tabela, count(*) AS linhas,
       count(*) FILTER (WHERE url LIKE 'data:%') AS no_banco,
       count(*) FILTER (WHERE chave_arquivo IS NOT NULL) AS no_armazenamento,
       pg_size_pretty(sum(octet_length(url))) AS peso_no_banco,
       pg_size_pretty(avg(octet_length(url)) FILTER (WHERE url LIKE 'data:%')::bigint) AS media_por_foto
FROM fotos_atendimento
UNION ALL
SELECT 'os_anexos', count(*), count(*) FILTER (WHERE conteudo LIKE 'data:%'), count(*) FILTER (WHERE chave_arquivo IS NOT NULL),
       pg_size_pretty(sum(octet_length(conteudo))), pg_size_pretty(avg(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%')::bigint)
FROM os_anexos
UNION ALL
SELECT 'os_comentarios_fotos (foto)', count(*), count(*) FILTER (WHERE conteudo LIKE 'data:%'), count(*) FILTER (WHERE chave_arquivo IS NOT NULL),
       pg_size_pretty(sum(octet_length(conteudo))), pg_size_pretty(avg(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%')::bigint)
FROM os_comentarios_fotos
UNION ALL
SELECT 'os_comentarios_fotos (miniatura)', count(*), count(*) FILTER (WHERE miniatura LIKE 'data:%'), count(*) FILTER (WHERE chave_miniatura IS NOT NULL),
       pg_size_pretty(sum(octet_length(miniatura))), pg_size_pretty(avg(octet_length(miniatura)) FILTER (WHERE miniatura LIKE 'data:%')::bigint)
FROM os_comentarios_fotos
UNION ALL
SELECT 'servicos_adicionais_fotos', count(*), count(*) FILTER (WHERE url LIKE 'data:%'), count(*) FILTER (WHERE chave_arquivo IS NOT NULL),
       pg_size_pretty(sum(octet_length(url))), pg_size_pretty(avg(octet_length(url)) FILTER (WHERE url LIKE 'data:%')::bigint)
FROM servicos_adicionais_fotos
UNION ALL
SELECT 'despesas_campo_fotos', count(*), count(*) FILTER (WHERE conteudo LIKE 'data:%'), count(*) FILTER (WHERE chave_arquivo IS NOT NULL),
       pg_size_pretty(sum(octet_length(conteudo))), pg_size_pretty(avg(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%')::bigint)
FROM despesas_campo_fotos
UNION ALL
SELECT 'orcamento_anexos', count(*), count(*) FILTER (WHERE conteudo LIKE 'data:%'), count(*) FILTER (WHERE chave_arquivo IS NOT NULL),
       pg_size_pretty(sum(octet_length(conteudo))), pg_size_pretty(avg(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%')::bigint)
FROM orcamento_anexos
UNION ALL
SELECT 'checklist_item_preenchidos (foto)', count(*), count(*) FILTER (WHERE foto LIKE 'data:%'), 0,
       pg_size_pretty(sum(octet_length(foto))), pg_size_pretty(avg(octet_length(foto)) FILTER (WHERE foto LIKE 'data:%')::bigint)
FROM checklist_item_preenchidos;

-- 3. A foto NOVA nasce no armazenamento? Últimos 7 dias, por dia e por tabela.
--    "no_banco" alto com "no_armazenamento" zero = a foto nova ainda nasce no banco.
SELECT 'fotos_atendimento' AS tabela, date_trunc('day', criado_em)::date AS dia,
       count(*) FILTER (WHERE chave_arquivo IS NULL) AS no_banco,
       count(*) FILTER (WHERE chave_arquivo IS NOT NULL) AS no_armazenamento,
       count(*) FILTER (WHERE arquivo_pendente) AS armazenamento_falhou
FROM fotos_atendimento WHERE criado_em >= now() - interval '7 days' GROUP BY 2
UNION ALL
SELECT 'os_anexos', date_trunc('day', criado_em)::date,
       count(*) FILTER (WHERE chave_arquivo IS NULL), count(*) FILTER (WHERE chave_arquivo IS NOT NULL), count(*) FILTER (WHERE arquivo_pendente)
FROM os_anexos WHERE criado_em >= now() - interval '7 days' GROUP BY 2
UNION ALL
SELECT 'os_comentarios_fotos', date_trunc('day', criado_em)::date,
       count(*) FILTER (WHERE chave_arquivo IS NULL), count(*) FILTER (WHERE chave_arquivo IS NOT NULL), count(*) FILTER (WHERE arquivo_pendente)
FROM os_comentarios_fotos WHERE criado_em >= now() - interval '7 days' GROUP BY 2
ORDER BY 1, 2;

-- 4. Por empresa: onde está o peso (para escolher por qual empresa começar a migração)
SELECT empresa_id, count(*) AS fotos_no_banco, pg_size_pretty(sum(octet_length(url))) AS peso
FROM fotos_atendimento WHERE url LIKE 'data:%'
GROUP BY empresa_id ORDER BY sum(octet_length(url)) DESC;

-- 5. As consultas que mais trazem linhas (precisa da extensão pg_stat_statements; no Neon ela vem ligada).
--    Se der "relation pg_stat_statements does not exist", pule esta.
SELECT calls, rows, round(total_exec_time) AS ms_total, left(regexp_replace(query, '\s+', ' ', 'g'), 220) AS consulta
FROM pg_stat_statements
WHERE query ILIKE ANY (ARRAY['%fotos_atendimento%', '%os_anexos%', '%os_comentarios_fotos%', '%servicos_adicionais_fotos%', '%despesas_campo_fotos%'])
ORDER BY rows DESC
LIMIT 25;

-- 6. O que AINDA nasce no banco (parte b, o que falta): quantas linhas têm arquivo e quanto pesam, por tabela.
--    Ordena a próxima leva: a tabela mais pesada (e que mais cresce, na 7) vai primeiro para o armazenamento.
SELECT 'atividade_respostas (formulário da atividade)' AS tabela, count(*) FILTER (WHERE "arquivoUrl" LIKE 'data:%') AS com_arquivo,
       pg_size_pretty(coalesce(sum(octet_length("arquivoUrl")) FILTER (WHERE "arquivoUrl" LIKE 'data:%'), 0)) AS peso,
       pg_size_pretty(coalesce(avg(octet_length("arquivoUrl")) FILTER (WHERE "arquivoUrl" LIKE 'data:%'), 0)::bigint) AS media
FROM atividade_respostas
UNION ALL
SELECT 'respostas_formulario_equipamento', count(*) FILTER (WHERE "arquivoUrl" LIKE 'data:%'),
       pg_size_pretty(coalesce(sum(octet_length("arquivoUrl")) FILTER (WHERE "arquivoUrl" LIKE 'data:%'), 0)),
       pg_size_pretty(coalesce(avg(octet_length("arquivoUrl")) FILTER (WHERE "arquivoUrl" LIKE 'data:%'), 0)::bigint)
FROM respostas_formulario_equipamento
UNION ALL
SELECT 'anexos_clientes', count(*) FILTER (WHERE conteudo LIKE 'data:%'),
       pg_size_pretty(coalesce(sum(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%'), 0)),
       pg_size_pretty(coalesce(avg(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%'), 0)::bigint)
FROM anexos_clientes
UNION ALL
SELECT 'anexos_contrato', count(*) FILTER (WHERE conteudo LIKE 'data:%'),
       pg_size_pretty(coalesce(sum(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%'), 0)),
       pg_size_pretty(coalesce(avg(octet_length(conteudo)) FILTER (WHERE conteudo LIKE 'data:%'), 0)::bigint)
FROM anexos_contrato
UNION ALL
SELECT 'pedidos_cliente (anexo)', count(*) FILTER (WHERE anexo LIKE 'data:%'),
       pg_size_pretty(coalesce(sum(octet_length(anexo)) FILTER (WHERE anexo LIKE 'data:%'), 0)),
       pg_size_pretty(coalesce(avg(octet_length(anexo)) FILTER (WHERE anexo LIKE 'data:%'), 0)::bigint)
FROM pedidos_cliente
UNION ALL
SELECT 'pmoc_ocorrencias (anexo)', count(*) FILTER (WHERE anexo LIKE 'data:%'),
       pg_size_pretty(coalesce(sum(octet_length(anexo)) FILTER (WHERE anexo LIKE 'data:%'), 0)),
       pg_size_pretty(coalesce(avg(octet_length(anexo)) FILTER (WHERE anexo LIKE 'data:%'), 0)::bigint)
FROM pmoc_ocorrencias
UNION ALL
SELECT 'colaborador_documentos', count(*) FILTER (WHERE arquivo_url LIKE 'data:%'),
       pg_size_pretty(coalesce(sum(octet_length(arquivo_url)) FILTER (WHERE arquivo_url LIKE 'data:%'), 0)),
       pg_size_pretty(coalesce(avg(octet_length(arquivo_url)) FILTER (WHERE arquivo_url LIKE 'data:%'), 0)::bigint)
FROM colaborador_documentos
ORDER BY 1;

-- 7. Quanto cresce: arquivos novos no banco nos últimos 30 dias (as tabelas que têm data de criação).
--    O formulário da atividade não tem data: a 6 basta para ele.
SELECT 'respostas_formulario_equipamento' AS tabela, count(*) AS novos_30_dias,
       pg_size_pretty(coalesce(sum(octet_length("arquivoUrl")), 0)) AS peso_novo
FROM respostas_formulario_equipamento WHERE "arquivoUrl" LIKE 'data:%' AND respondido_em >= now() - interval '30 days'
UNION ALL
SELECT 'anexos_clientes', count(*), pg_size_pretty(coalesce(sum(octet_length(conteudo)), 0))
FROM anexos_clientes WHERE conteudo LIKE 'data:%' AND criado_em >= now() - interval '30 days'
UNION ALL
SELECT 'anexos_contrato', count(*), pg_size_pretty(coalesce(sum(octet_length(conteudo)), 0))
FROM anexos_contrato WHERE conteudo LIKE 'data:%' AND criado_em >= now() - interval '30 days'
UNION ALL
SELECT 'pedidos_cliente (anexo)', count(*), pg_size_pretty(coalesce(sum(octet_length(anexo)), 0))
FROM pedidos_cliente WHERE anexo LIKE 'data:%' AND criado_em >= now() - interval '30 days'
UNION ALL
SELECT 'pmoc_ocorrencias (anexo)', count(*), pg_size_pretty(coalesce(sum(octet_length(anexo)), 0))
FROM pmoc_ocorrencias WHERE anexo LIKE 'data:%' AND criado_em >= now() - interval '30 days'
UNION ALL
SELECT 'colaborador_documentos', count(*), pg_size_pretty(coalesce(sum(octet_length(arquivo_url)), 0))
FROM colaborador_documentos WHERE arquivo_url LIKE 'data:%' AND criado_em >= now() - interval '30 days'
ORDER BY 1;
