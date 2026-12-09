-- QA-24 / QA-31: preenchimento OPCIONAL dos chamados abertos antes das colunas "canal_abertura" e "solicitante_nome".
--
-- Rodar DEPOIS de 2027-05-08_os_canal_abertura.sql. NÃO roda sozinho: quem decide é o Edione.
-- Sem ele, o chamado antigo continua como hoje: etiqueta "Chamado do portal" e "Aberta por" com o nome do contato
-- (quando houver) seguido de "(portal)".
--
-- De onde vem: o registro de abertura que o sistema sempre gravou no histórico da OS ("os_historico"):
--   acao "Chamado aberto via QR Code" ou "Orçamento solicitado via QR Code"  -> canal QR_CODE
--   acao "Chamado aberto pelo portal"                                         -> canal PORTAL
--   detalhes "CHM-12 — Ana Souza"                                             -> solicitante "Ana Souza"
-- Só mexe em OS com origem PORTAL_CLIENTE e "canal_abertura" vazio. Rodar de novo não muda nada.
-- Não apaga nada e não toca em outra coluna.
--
-- 1) PRÉVIA (só leitura): o que seria gravado.
SELECT o.id, o.numero, o.chamado_numero, h.acao,
       CASE WHEN h.acao IN ('Chamado aberto via QR Code', 'Orçamento solicitado via QR Code') THEN 'QR_CODE' ELSE 'PORTAL' END AS canal_abertura,
       CASE WHEN position(' — ' IN h.detalhes) > 0
            THEN NULLIF(btrim(substring(h.detalhes FROM position(' — ' IN h.detalhes) + 3)), '') END AS solicitante_nome
  FROM "ordens_servico" o
  JOIN LATERAL (
        SELECT acao, detalhes FROM "os_historico"
         WHERE ordem_servico_id = o.id
           AND acao IN ('Chamado aberto via QR Code', 'Orçamento solicitado via QR Code', 'Chamado aberto pelo portal')
         ORDER BY criado_em ASC LIMIT 1
       ) h ON TRUE
 WHERE o.origem = 'PORTAL_CLIENTE' AND o.canal_abertura IS NULL
 ORDER BY o.criado_em;

-- 2) GRAVAÇÃO (descomentar para rodar, numa transação):
-- BEGIN;
-- UPDATE "ordens_servico" o
--    SET canal_abertura   = CASE WHEN h.acao IN ('Chamado aberto via QR Code', 'Orçamento solicitado via QR Code') THEN 'QR_CODE' ELSE 'PORTAL' END,
--        solicitante_nome = COALESCE(o.solicitante_nome, CASE WHEN position(' — ' IN h.detalhes) > 0
--                             THEN NULLIF(btrim(substring(h.detalhes FROM position(' — ' IN h.detalhes) + 3)), '') END)
--   FROM (
--         SELECT DISTINCT ON (ordem_servico_id) ordem_servico_id, acao, detalhes FROM "os_historico"
--          WHERE acao IN ('Chamado aberto via QR Code', 'Orçamento solicitado via QR Code', 'Chamado aberto pelo portal')
--          ORDER BY ordem_servico_id, criado_em ASC
--        ) h
--  WHERE h.ordem_servico_id = o.id AND o.origem = 'PORTAL_CLIENTE' AND o.canal_abertura IS NULL;
-- COMMIT;
--
-- Conferência DEPOIS: a prévia (1) volta vazia.
