-- P-16 (aprovada pelo Edione em 08/12): UM TIPO SÓ, "Split Hi-Wall (parede)", NO LUGAR DE "Split" E "Split Hi-Wall".
-- CONFERÊNCIA, SÓ LEITURA. Rodar ANTES do 2027-05-07_split_hi_wall_aplicar.sql (mostra, por empresa, quantos
-- equipamentos e checklists estão em cada tipo e o que o aplicar faz) e DEPOIS dele (nada mais nos tipos antigos).
-- Não grava nada: são duas consultas SELECT.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-07_split_hi_wall_conferir.sql
--
-- Os tipos envolvidos, em cada empresa:
--   - DESTINO: o tipo de fábrica do split de parede (chave_enum = 'AR_CONDICIONADO_SPLIT'; o nome é o da empresa,
--     "Split Hi-Wall (parede)" de fábrica);
--   - ORIGEM: tipo personalizado (sem chave_enum) com o nome "Split", "Split Hi-Wall", "Split Hi-Wall (parede)",
--     "Split parede", "Ar-cond. Split" ou "Ar condicionado Split" (sem olhar maiúsculas, espaços e pontuação).
-- Só aparecem as empresas que têm pelo menos uma ORIGEM.

-- 1) Por empresa e tipo: equipamentos (e os ativos), checklist (itens ativos e modelos por tipo de OS ativos),
--    formulários ligados, itens de PMOC ativos, modelos de aparelho aprendidos no app e atividades EM ANDAMENTO com
--    equipamento do tipo (rodar o aplicar com zero, de preferência). "faixa_capacidade": a empresa tem uma faixa de
--    capacidade própria para o tipo (Configurações do app): o aplicar não mexe, conferir à mão.
WITH tipos AS (
  SELECT t.*, regexp_replace(lower(t."nome"), '[^[:alnum:]]', '', 'g') AS chave_nome FROM "tipos_equipamento_custom" t
), origem AS (
  SELECT t."id", t."empresa_id" FROM tipos t
   WHERE t."chave_enum" IS NULL
     AND t.chave_nome IN ('split', 'splithiwall', 'splithiwallparede', 'splitparede', 'arcondsplit', 'arcondicionadosplit')
     AND (t."ativo" OR EXISTS (SELECT 1 FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id"))
), destino AS (
  SELECT DISTINCT ON (t."empresa_id") t."id", t."empresa_id" FROM "tipos_equipamento_custom" t
   WHERE t."chave_enum" = 'AR_CONDICIONADO_SPLIT' AND t."empresa_id" IN (SELECT "empresa_id" FROM origem)
   ORDER BY t."empresa_id", t."ativo" DESC, t."criado_em", t."id"
), envolvidos AS (
  SELECT o."id", o."empresa_id", 'origem' AS papel FROM origem o
  UNION ALL SELECT d."id", d."empresa_id", 'destino' FROM destino d
)
SELECT e."nome" AS empresa, t."nome" AS tipo, v.papel, t."ativo",
       (SELECT count(*) FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id") AS equipamentos,
       (SELECT count(*) FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id" AND q."ativo") AS equipamentos_ativos,
       (SELECT count(*) FROM "checklist_tipo_itens" i WHERE i."tipo_equipamento_id" = t."id" AND i."ativo") AS itens_checklist,
       (SELECT count(*) FROM "checklist_modelos" m WHERE m."tipo_equipamento_id" = t."id" AND m."ativo") AS modelos_checklist,
       (SELECT count(*) FROM "form_type_mappings" f WHERE f."tipo_equipamento_id" = t."id") AS formularios,
       (SELECT count(*) FROM "pmoc_cronogramas" c WHERE c."tipo_equipamento_id" = t."id" AND c."ativo") AS itens_pmoc,
       (SELECT count(*) FROM "tipos_equipamento_modelo" a
         WHERE a."empresa_id" = t."empresa_id" AND a."tipo" = CASE WHEN v.papel = 'origem' THEN 'custom:' || t."id" ELSE 'AR_CONDICIONADO_SPLIT' END) AS modelos_aprendidos,
       (SELECT count(DISTINCT a."id") FROM "atividades_os" a
          JOIN "atividade_equipamentos" ae ON ae."atividade_id" = a."id"
          JOIN "equipamentos" q ON q."id" = ae."equipamento_id"
         WHERE q."tipo_equipamento_id" = t."id" AND a."status" = 'EM_ANDAMENTO') AS atividades_em_andamento,
       coalesce((SELECT c."app_tipo_equipamento_regras"::text LIKE '%' || CASE WHEN v.papel = 'origem' THEN 'custom:' || t."id" ELSE 'AR_CONDICIONADO_SPLIT' END || '%'
                   FROM "configuracoes" c WHERE c."empresa_id" = t."empresa_id"), false) AS faixa_capacidade,
       t."id"
  FROM envolvidos v
  JOIN "tipos_equipamento_custom" t ON t."id" = v."id"
  JOIN "empresas" e ON e."id" = v."empresa_id"
 ORDER BY e."nome", v.papel DESC, t."nome", t."id";

-- 2) O NÚMERO e o que o aplicar faz, por empresa: equipamentos que mudam de tipo (o número para aprovar), se o destino
--    é criado, e qual checklist fica. A regra do checklist:
--      - destino SEM equipamento e alguma origem com checklist: fica o checklist da origem com mais equipamentos (os
--        itens e os modelos passam para o destino, com as respostas antigas); o do destino fica inativo;
--      - senão: fica o checklist do destino; o da origem fica no tipo antigo (inativo), com o histórico.
--    A última linha, "(total)", soma os equipamentos de todas as empresas. Depois do aplicar, a empresa some daqui.
WITH tipos AS (
  SELECT t.*, regexp_replace(lower(t."nome"), '[^[:alnum:]]', '', 'g') AS chave_nome FROM "tipos_equipamento_custom" t
), origem AS (
  SELECT t."id", t."empresa_id", t."nome", t."criado_em",
         (SELECT count(*) FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id") AS equip,
         (SELECT count(*) FROM "checklist_tipo_itens" i WHERE i."tipo_equipamento_id" = t."id" AND i."ativo") AS itens
    FROM tipos t
   WHERE t."chave_enum" IS NULL
     AND t.chave_nome IN ('split', 'splithiwall', 'splithiwallparede', 'splitparede', 'arcondsplit', 'arcondicionadosplit')
     AND (t."ativo" OR EXISTS (SELECT 1 FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id"))
), destino AS (
  SELECT DISTINCT ON (t."empresa_id") t."id", t."empresa_id", t."nome",
         (SELECT count(*) FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id") AS equip,
         (SELECT count(*) FROM "checklist_tipo_itens" i WHERE i."tipo_equipamento_id" = t."id" AND i."ativo") AS itens
    FROM "tipos_equipamento_custom" t
   WHERE t."chave_enum" = 'AR_CONDICIONADO_SPLIT'
   ORDER BY t."empresa_id", t."ativo" DESC, t."criado_em", t."id"
), fonte AS (
  SELECT DISTINCT ON (o."empresa_id") o."empresa_id", o."nome", o.itens
    FROM origem o LEFT JOIN destino d ON d."empresa_id" = o."empresa_id"
   WHERE coalesce(d.equip, 0) = 0 AND o.itens > 0
   ORDER BY o."empresa_id", o.equip DESC, o."criado_em", o."id"
), por_empresa AS (
  SELECT o."empresa_id", sum(o.equip) AS equipamentos_a_mover, string_agg(o."nome", ', ' ORDER BY o."nome") AS tipos_que_ficam_inativos
    FROM origem o GROUP BY o."empresa_id"
)
SELECT r.empresa_id, r.empresa, r.equipamentos_a_mover, r.tipos_que_ficam_inativos, r.destino, r.equipamentos_ja_no_destino, r.checklist
  FROM (
    SELECT e."id" AS empresa_id, e."nome" AS empresa, p.equipamentos_a_mover, p.tipos_que_ficam_inativos,
           coalesce(d."nome", 'Split Hi-Wall (parede), a criar') AS destino, coalesce(d.equip, 0) AS equipamentos_ja_no_destino,
           CASE WHEN f."empresa_id" IS NOT NULL
                THEN 'fica o de "' || f."nome" || '" (itens: ' || f.itens || '); o do destino (itens: ' || coalesce(d.itens, 0) || ') fica inativo'
                ELSE 'fica o do destino (itens: ' || coalesce(d.itens, 0) || ')' END AS checklist, 0 AS ordem
      FROM por_empresa p
      JOIN "empresas" e ON e."id" = p."empresa_id"
      LEFT JOIN destino d ON d."empresa_id" = p."empresa_id"
      LEFT JOIN fonte f ON f."empresa_id" = p."empresa_id"
    UNION ALL
    SELECT NULL, '(total)', coalesce(sum(p.equipamentos_a_mover), 0), NULL, NULL, NULL, NULL, 1 FROM por_empresa p
  ) r
 ORDER BY r.ordem, r.empresa;
