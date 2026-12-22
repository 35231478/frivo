-- Formulários, modelo único: cópia dos dados para as tabelas novas. Arquivo 3 de 4.
--   1-antes.sql     só leitura: quantos registros e quais serão copiados, e a contagem das tabelas antigas
--   2-copia.sql     COPIA OS DADOS (só INSERT nas tabelas novas). Só roda com o OK do Edione, vendo o 1-antes.
--   3-depois.sql    só leitura: confere a cópia (nada falta, tabelas antigas iguais, nada entre empresas)
--   4-desfazer.sql  o caminho de volta: apaga só o que foi copiado; as tabelas antigas não são tocadas
-- Pré-requisito: prisma/sql/2027-06-28_formularios_modelo_unico.sql (tabelas novas), já aplicado.
-- O código funciona antes e depois: sem a cópia, tudo lê e grava como hoje; com ela, o formulário configurável
-- passa a ser lido do modelo novo (lib/formularios/modelo-novo.ts) e cada gravação é espelhada nele.
--
-- SÓ LEITURA. Rodar depois da cópia.

-- 1. Por empresa e tabela nova: "a_copiar" tem de ser 0 em todas as linhas; "ja_copiados" = o "a_copiar" do 1-antes
WITH
f AS (   -- formulários (1a, 1b, 3)
  SELECT m."empresa_id", 'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23) AS "id", NULL::text AS "pai",
    'Checklist de equipamento, modelo: ' || m."nome" || ' (' || te."nome" || ')' AS "descricao"
  FROM "checklist_modelos" m JOIN "tipos_equipamento_custom" te ON te."id" = m."tipo_equipamento_id"
  UNION ALL
  SELECT te."empresa_id", 'fl' || substr(md5('checklist_geral:' || te."id"), 1, 23), NULL, 'Checklist geral (' || te."nome" || ')'
  FROM "tipos_equipamento_custom" te
  WHERE EXISTS (SELECT 1 FROM "checklist_tipo_itens" i
                WHERE i."modelo_id" IS NULL AND i."tipo_equipamento_id" = te."id" AND i."empresa_id" = te."empresa_id")
  UNION ALL
  SELECT t."empresa_id", 'fl' || substr(md5('checklist_veiculo:' || t."id"), 1, 23), NULL, 'Checklist de veículo: ' || t."nome"
  FROM "checklist_templates" t
),
fx AS (SELECT "empresa_id", "id" FROM f UNION SELECT "empresa_id", "id" FROM "formulario_templates"),
c AS (   -- perguntas (1c, 3)
  SELECT fx."empresa_id", 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23) AS "id", fx."id" AS "pai", i."texto" AS "descricao"
  FROM "checklist_tipo_itens" i
  JOIN fx ON fx."id" = 'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id"
                                               ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23)
  UNION ALL
  SELECT fx."empresa_id", 'fc' || substr(md5('checklist_veiculo_item:' || i."id"), 1, 23), fx."id", i."descricao"
  FROM "checklist_item_templates" i
  JOIN fx ON fx."id" = 'fl' || substr(md5('checklist_veiculo:' || i."template_id"), 1, 23)
),
v AS (   -- vínculos (1d, 1e, 2a, 2b)
  SELECT m."empresa_id", 'fv' || substr(md5('checklist_modelo:' || m."id" || ':' || t."id"), 1, 23) AS "id",
    'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23) AS "pai", 'Modelo ' || m."nome" || ' no tipo de OS ' || t."nome" AS "descricao"
  FROM "checklist_modelos" m
  JOIN "tipos_os" t ON t."empresa_id" = m."empresa_id" AND t."id" = ANY (m."tipos_os_ids")
  WHERE m."ativo"
  UNION ALL
  SELECT t."empresa_id", 'fv' || substr(md5('checklist_geral:' || g."te_id" || ':' || t."id"), 1, 23),
    'fl' || substr(md5('checklist_geral:' || g."te_id"), 1, 23), 'Checklist geral (' || te."nome" || ') no tipo de OS ' || t."nome"
  FROM (SELECT DISTINCT i."tipo_equipamento_id" AS "te_id", i."empresa_id" FROM "checklist_tipo_itens" i WHERE i."modelo_id" IS NULL) g
  JOIN "tipos_os" t ON t."empresa_id" = g."empresa_id" AND t."checklist_geral"
  LEFT JOIN "tipos_equipamento_custom" te ON te."id" = g."te_id"
  WHERE NOT EXISTS (SELECT 1 FROM "checklist_modelos" m
                    WHERE m."tipo_equipamento_id" = g."te_id" AND m."ativo" AND t."id" = ANY (m."tipos_os_ids"))
  UNION ALL
  SELECT m."empresa_id", 'fv' || substr(md5('form_type_mapping:' || m."id"), 1, 23), m."formulario_template_id",
    'Formulário ' || ft."nome" || ' no tipo de equipamento ' || te."nome" || ' e tipo de OS ' || t."nome"
  FROM "form_type_mappings" m
  JOIN "formulario_templates" ft ON ft."id" = m."formulario_template_id"
  JOIN "tipos_equipamento_custom" te ON te."id" = m."tipo_equipamento_id"
  JOIN "tipos_os" t ON t."id" = m."tipo_os_id"
  UNION ALL
  SELECT f."empresa_id", 'fv' || substr(md5('formulario_tipo_os:' || f."id"), 1, 23), f."id",
    'Formulário ' || f."nome" || ' no tipo de OS ' || t."nome" || ' (formulário da OS)'
  FROM "formulario_templates" f
  JOIN "tipos_os" t ON t."id" = f."tipo_os_id" AND t."empresa_id" = f."empresa_id"
  WHERE f."origem_legado" IS NULL
),
p AS (   -- preenchimentos (1f, 2c, 2d, 3)
  SELECT x."empresa_id", 'fp' || substr(md5(x."origem"), 1, 23) AS "id", x."fid" AS "pai",
    'Checklist de equipamento na OS ' || COALESCE(os."numero", '?') AS "descricao"
  FROM (
    SELECT DISTINCT r."empresa_id", r."atividade_id",
      'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id"
                              ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23) AS "fid",
      'checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' ||
        CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END AS "origem"
    FROM "checklist_respostas" r JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  ) x
  JOIN fx ON fx."id" = x."fid"
  LEFT JOIN "atividades_os" a ON a."id" = x."atividade_id" LEFT JOIN "ordens_servico" os ON os."id" = a."ordem_servico_id"
  UNION ALL
  SELECT x."empresa_id", 'fp' || substr(md5('formulario_equipamento:' || x."atividade_id" || ':' || x."equipamento_id" || ':' || x."formulario_id"), 1, 23),
    x."formulario_id", 'Formulário por equipamento na OS ' || COALESCE(os."numero", '?')
  FROM (SELECT DISTINCT r."empresa_id", r."atividade_id", r."equipamento_id", r."formulario_id" FROM "respostas_formulario_equipamento" r) x
  LEFT JOIN "atividades_os" a ON a."id" = x."atividade_id" LEFT JOIN "ordens_servico" os ON os."id" = a."ordem_servico_id"
  UNION ALL
  SELECT x."empresa_id", 'fp' || substr(md5('formulario_atividade:' || x."atividade_id" || ':' || x."formulario_id"), 1, 23),
    x."formulario_id", 'Formulário da OS ' || COALESCE(os."numero", '?')
  FROM (SELECT DISTINCT a."empresa_id", r."atividade_id", r."formulario_id"
        FROM "atividade_respostas" r
        JOIN "atividades_os" a ON a."id" = r."atividade_id"
        JOIN "formulario_templates" f ON f."id" = r."formulario_id" AND f."empresa_id" = a."empresa_id") x
  LEFT JOIN "atividades_os" a ON a."id" = x."atividade_id" LEFT JOIN "ordens_servico" os ON os."id" = a."ordem_servico_id"
  UNION ALL
  SELECT cp."empresa_id", 'fp' || substr(md5('checklist_preenchido:' || cp."id"), 1, 23),
    'fl' || substr(md5('checklist_veiculo:' || cp."template_id"), 1, 23), 'Checklist do veículo ' || COALESCE(ve."placa", '?')
  FROM "checklist_preenchidos" cp LEFT JOIN "veiculos" ve ON ve."id" = cp."veiculo_id"
  WHERE cp."inativado_em" IS NULL
),
px AS (SELECT "empresa_id", "id" FROM p UNION SELECT "empresa_id", "id" FROM "formulario_preenchimentos"),
cx AS (SELECT "id" FROM c UNION SELECT "id" FROM "formulario_campos"),
r AS (   -- respostas (1f, 2c, 2d, 3)
  SELECT px."empresa_id", 'fr' || substr(md5('checklist_resposta:' || r."id"), 1, 23) AS "id", px."id" AS "pai", r."texto_item" AS "descricao"
  FROM "checklist_respostas" r
  JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  JOIN cx ON cx."id" = 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23)
  JOIN px ON px."id" = 'fp' || substr(md5('checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' ||
    CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END), 1, 23)
  UNION ALL
  SELECT px."empresa_id", 'fr' || substr(md5('formulario_equipamento_resposta:' || r."id"), 1, 23), px."id", c."label"
  FROM "respostas_formulario_equipamento" r
  JOIN "formulario_campos" c ON c."id" = r."campo_id"
  JOIN px ON px."id" = 'fp' || substr(md5('formulario_equipamento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || r."formulario_id"), 1, 23)
  UNION ALL
  SELECT px."empresa_id", 'fr' || substr(md5('formulario_atividade_resposta:' || r."id"), 1, 23), px."id", c."label"
  FROM "atividade_respostas" r
  JOIN "formulario_campos" c ON c."id" = r."campo_id"
  JOIN px ON px."id" = 'fp' || substr(md5('formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"), 1, 23)
  UNION ALL
  SELECT px."empresa_id", 'fr' || substr(md5('checklist_item_preenchido:' || r."id"), 1, 23), px."id", i."descricao"
  FROM "checklist_item_preenchidos" r
  JOIN "checklist_item_templates" i ON i."id" = r."item_template_id"
  JOIN px ON px."id" = 'fp' || substr(md5('checklist_preenchido:' || r."checklist_id"), 1, 23)
),
plano AS (
  SELECT f.*, 1 AS "ordem", 'formulários' AS "destino", EXISTS (SELECT 1 FROM "formulario_templates" d WHERE d."id" = f."id") AS "ja" FROM f
  UNION ALL SELECT c.*, 2, 'perguntas', EXISTS (SELECT 1 FROM "formulario_campos" d WHERE d."id" = c."id") FROM c
  UNION ALL SELECT v.*, 3, 'vínculos', EXISTS (SELECT 1 FROM "formulario_vinculos" d WHERE d."id" = v."id") FROM v
  UNION ALL SELECT p.*, 4, 'preenchimentos', EXISTS (SELECT 1 FROM "formulario_preenchimentos" d WHERE d."id" = p."id") FROM p
  UNION ALL SELECT r.*, 5, 'respostas', EXISTS (SELECT 1 FROM "formulario_respostas" d WHERE d."id" = r."id") FROM r
)
SELECT e."nomeFantasia" AS "empresa", pl."destino",
  count(*) FILTER (WHERE NOT pl."ja") AS "a_copiar", count(*) FILTER (WHERE pl."ja") AS "ja_copiados"
FROM plano pl JOIN "empresas" e ON e."id" = pl."empresa_id"
GROUP BY e."nomeFantasia", pl."ordem", pl."destino"
ORDER BY 1, pl."ordem";

-- 2. O que faltou copiar (tem de voltar vazio)
WITH
f AS (   -- formulários (1a, 1b, 3)
  SELECT m."empresa_id", 'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23) AS "id", NULL::text AS "pai",
    'Checklist de equipamento, modelo: ' || m."nome" || ' (' || te."nome" || ')' AS "descricao"
  FROM "checklist_modelos" m JOIN "tipos_equipamento_custom" te ON te."id" = m."tipo_equipamento_id"
  UNION ALL
  SELECT te."empresa_id", 'fl' || substr(md5('checklist_geral:' || te."id"), 1, 23), NULL, 'Checklist geral (' || te."nome" || ')'
  FROM "tipos_equipamento_custom" te
  WHERE EXISTS (SELECT 1 FROM "checklist_tipo_itens" i
                WHERE i."modelo_id" IS NULL AND i."tipo_equipamento_id" = te."id" AND i."empresa_id" = te."empresa_id")
  UNION ALL
  SELECT t."empresa_id", 'fl' || substr(md5('checklist_veiculo:' || t."id"), 1, 23), NULL, 'Checklist de veículo: ' || t."nome"
  FROM "checklist_templates" t
),
fx AS (SELECT "empresa_id", "id" FROM f UNION SELECT "empresa_id", "id" FROM "formulario_templates"),
c AS (   -- perguntas (1c, 3)
  SELECT fx."empresa_id", 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23) AS "id", fx."id" AS "pai", i."texto" AS "descricao"
  FROM "checklist_tipo_itens" i
  JOIN fx ON fx."id" = 'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id"
                                               ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23)
  UNION ALL
  SELECT fx."empresa_id", 'fc' || substr(md5('checklist_veiculo_item:' || i."id"), 1, 23), fx."id", i."descricao"
  FROM "checklist_item_templates" i
  JOIN fx ON fx."id" = 'fl' || substr(md5('checklist_veiculo:' || i."template_id"), 1, 23)
),
v AS (   -- vínculos (1d, 1e, 2a, 2b)
  SELECT m."empresa_id", 'fv' || substr(md5('checklist_modelo:' || m."id" || ':' || t."id"), 1, 23) AS "id",
    'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23) AS "pai", 'Modelo ' || m."nome" || ' no tipo de OS ' || t."nome" AS "descricao"
  FROM "checklist_modelos" m
  JOIN "tipos_os" t ON t."empresa_id" = m."empresa_id" AND t."id" = ANY (m."tipos_os_ids")
  WHERE m."ativo"
  UNION ALL
  SELECT t."empresa_id", 'fv' || substr(md5('checklist_geral:' || g."te_id" || ':' || t."id"), 1, 23),
    'fl' || substr(md5('checklist_geral:' || g."te_id"), 1, 23), 'Checklist geral (' || te."nome" || ') no tipo de OS ' || t."nome"
  FROM (SELECT DISTINCT i."tipo_equipamento_id" AS "te_id", i."empresa_id" FROM "checklist_tipo_itens" i WHERE i."modelo_id" IS NULL) g
  JOIN "tipos_os" t ON t."empresa_id" = g."empresa_id" AND t."checklist_geral"
  LEFT JOIN "tipos_equipamento_custom" te ON te."id" = g."te_id"
  WHERE NOT EXISTS (SELECT 1 FROM "checklist_modelos" m
                    WHERE m."tipo_equipamento_id" = g."te_id" AND m."ativo" AND t."id" = ANY (m."tipos_os_ids"))
  UNION ALL
  SELECT m."empresa_id", 'fv' || substr(md5('form_type_mapping:' || m."id"), 1, 23), m."formulario_template_id",
    'Formulário ' || ft."nome" || ' no tipo de equipamento ' || te."nome" || ' e tipo de OS ' || t."nome"
  FROM "form_type_mappings" m
  JOIN "formulario_templates" ft ON ft."id" = m."formulario_template_id"
  JOIN "tipos_equipamento_custom" te ON te."id" = m."tipo_equipamento_id"
  JOIN "tipos_os" t ON t."id" = m."tipo_os_id"
  UNION ALL
  SELECT f."empresa_id", 'fv' || substr(md5('formulario_tipo_os:' || f."id"), 1, 23), f."id",
    'Formulário ' || f."nome" || ' no tipo de OS ' || t."nome" || ' (formulário da OS)'
  FROM "formulario_templates" f
  JOIN "tipos_os" t ON t."id" = f."tipo_os_id" AND t."empresa_id" = f."empresa_id"
  WHERE f."origem_legado" IS NULL
),
p AS (   -- preenchimentos (1f, 2c, 2d, 3)
  SELECT x."empresa_id", 'fp' || substr(md5(x."origem"), 1, 23) AS "id", x."fid" AS "pai",
    'Checklist de equipamento na OS ' || COALESCE(os."numero", '?') AS "descricao"
  FROM (
    SELECT DISTINCT r."empresa_id", r."atividade_id",
      'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id"
                              ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23) AS "fid",
      'checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' ||
        CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END AS "origem"
    FROM "checklist_respostas" r JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  ) x
  JOIN fx ON fx."id" = x."fid"
  LEFT JOIN "atividades_os" a ON a."id" = x."atividade_id" LEFT JOIN "ordens_servico" os ON os."id" = a."ordem_servico_id"
  UNION ALL
  SELECT x."empresa_id", 'fp' || substr(md5('formulario_equipamento:' || x."atividade_id" || ':' || x."equipamento_id" || ':' || x."formulario_id"), 1, 23),
    x."formulario_id", 'Formulário por equipamento na OS ' || COALESCE(os."numero", '?')
  FROM (SELECT DISTINCT r."empresa_id", r."atividade_id", r."equipamento_id", r."formulario_id" FROM "respostas_formulario_equipamento" r) x
  LEFT JOIN "atividades_os" a ON a."id" = x."atividade_id" LEFT JOIN "ordens_servico" os ON os."id" = a."ordem_servico_id"
  UNION ALL
  SELECT x."empresa_id", 'fp' || substr(md5('formulario_atividade:' || x."atividade_id" || ':' || x."formulario_id"), 1, 23),
    x."formulario_id", 'Formulário da OS ' || COALESCE(os."numero", '?')
  FROM (SELECT DISTINCT a."empresa_id", r."atividade_id", r."formulario_id"
        FROM "atividade_respostas" r
        JOIN "atividades_os" a ON a."id" = r."atividade_id"
        JOIN "formulario_templates" f ON f."id" = r."formulario_id" AND f."empresa_id" = a."empresa_id") x
  LEFT JOIN "atividades_os" a ON a."id" = x."atividade_id" LEFT JOIN "ordens_servico" os ON os."id" = a."ordem_servico_id"
  UNION ALL
  SELECT cp."empresa_id", 'fp' || substr(md5('checklist_preenchido:' || cp."id"), 1, 23),
    'fl' || substr(md5('checklist_veiculo:' || cp."template_id"), 1, 23), 'Checklist do veículo ' || COALESCE(ve."placa", '?')
  FROM "checklist_preenchidos" cp LEFT JOIN "veiculos" ve ON ve."id" = cp."veiculo_id"
  WHERE cp."inativado_em" IS NULL
),
px AS (SELECT "empresa_id", "id" FROM p UNION SELECT "empresa_id", "id" FROM "formulario_preenchimentos"),
cx AS (SELECT "id" FROM c UNION SELECT "id" FROM "formulario_campos"),
r AS (   -- respostas (1f, 2c, 2d, 3)
  SELECT px."empresa_id", 'fr' || substr(md5('checklist_resposta:' || r."id"), 1, 23) AS "id", px."id" AS "pai", r."texto_item" AS "descricao"
  FROM "checklist_respostas" r
  JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  JOIN cx ON cx."id" = 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23)
  JOIN px ON px."id" = 'fp' || substr(md5('checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' ||
    CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END), 1, 23)
  UNION ALL
  SELECT px."empresa_id", 'fr' || substr(md5('formulario_equipamento_resposta:' || r."id"), 1, 23), px."id", c."label"
  FROM "respostas_formulario_equipamento" r
  JOIN "formulario_campos" c ON c."id" = r."campo_id"
  JOIN px ON px."id" = 'fp' || substr(md5('formulario_equipamento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || r."formulario_id"), 1, 23)
  UNION ALL
  SELECT px."empresa_id", 'fr' || substr(md5('formulario_atividade_resposta:' || r."id"), 1, 23), px."id", c."label"
  FROM "atividade_respostas" r
  JOIN "formulario_campos" c ON c."id" = r."campo_id"
  JOIN px ON px."id" = 'fp' || substr(md5('formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"), 1, 23)
  UNION ALL
  SELECT px."empresa_id", 'fr' || substr(md5('checklist_item_preenchido:' || r."id"), 1, 23), px."id", i."descricao"
  FROM "checklist_item_preenchidos" r
  JOIN "checklist_item_templates" i ON i."id" = r."item_template_id"
  JOIN px ON px."id" = 'fp' || substr(md5('checklist_preenchido:' || r."checklist_id"), 1, 23)
),
plano AS (
  SELECT f.*, 1 AS "ordem", 'formulários' AS "destino", EXISTS (SELECT 1 FROM "formulario_templates" d WHERE d."id" = f."id") AS "ja" FROM f
  UNION ALL SELECT c.*, 2, 'perguntas', EXISTS (SELECT 1 FROM "formulario_campos" d WHERE d."id" = c."id") FROM c
  UNION ALL SELECT v.*, 3, 'vínculos', EXISTS (SELECT 1 FROM "formulario_vinculos" d WHERE d."id" = v."id") FROM v
  UNION ALL SELECT p.*, 4, 'preenchimentos', EXISTS (SELECT 1 FROM "formulario_preenchimentos" d WHERE d."id" = p."id") FROM p
  UNION ALL SELECT r.*, 5, 'respostas', EXISTS (SELECT 1 FROM "formulario_respostas" d WHERE d."id" = r."id") FROM r
)
SELECT e."nomeFantasia" AS "empresa", pl."destino", pl."descricao",
  (SELECT count(*) FROM plano filho WHERE filho."pai" = pl."id" AND filho."ordem" IN (2, 5)) AS "perguntas_ou_respostas"
FROM plano pl JOIN "empresas" e ON e."id" = pl."empresa_id"
WHERE pl."ordem" IN (1, 3, 4) AND NOT pl."ja"
ORDER BY 1, pl."ordem", 3;

-- 3. Tabelas antigas, por empresa: tem de ser igual ao item 3 do 1-antes.sql
SELECT e."nomeFantasia" AS "empresa",
  (SELECT count(*) FROM "checklist_modelos" x WHERE x."empresa_id" = e."id") AS "checklist_modelos",
  (SELECT count(*) FROM "checklist_tipo_itens" x WHERE x."empresa_id" = e."id") AS "checklist_tipo_itens",
  (SELECT count(*) FROM "checklist_respostas" x WHERE x."empresa_id" = e."id") AS "checklist_respostas",
  (SELECT count(*) FROM "form_type_mappings" x WHERE x."empresa_id" = e."id") AS "form_type_mappings",
  (SELECT count(*) FROM "formulario_templates" x WHERE x."empresa_id" = e."id" AND x."origem_legado" IS NULL) AS "formularios_proprios",
  (SELECT count(*) FROM "respostas_formulario_equipamento" x WHERE x."empresa_id" = e."id") AS "respostas_por_equipamento",
  (SELECT count(*) FROM "atividade_respostas" x JOIN "atividades_os" a ON a."id" = x."atividade_id" WHERE a."empresa_id" = e."id") AS "respostas_da_atividade",
  (SELECT count(*) FROM "checklist_templates" x WHERE x."empresa_id" = e."id") AS "checklist_veiculo_modelos",
  (SELECT count(*) FROM "checklist_preenchidos" x WHERE x."empresa_id" = e."id") AS "checklist_veiculo_preenchidos",
  (SELECT count(*) FROM "checklist_item_preenchidos" x JOIN "checklist_preenchidos" p ON p."id" = x."checklist_id" WHERE p."empresa_id" = e."id") AS "checklist_veiculo_respostas"
FROM "empresas" e
ORDER BY 1;

-- 4. Nada entre empresas (todas as colunas têm de ser 0)
SELECT
  (SELECT count(*) FROM "formulario_vinculos" v JOIN "formulario_templates" f ON f."id" = v."formulario_id"
    WHERE f."empresa_id" <> v."empresa_id") AS "vinculo_com_formulario_de_outra_empresa",
  (SELECT count(*) FROM "formulario_preenchimentos" p JOIN "formulario_templates" f ON f."id" = p."formulario_id"
    WHERE p."origem_legado" IS NOT NULL AND f."empresa_id" <> p."empresa_id") AS "preenchimento_com_formulario_de_outra_empresa",
  (SELECT count(*) FROM "formulario_preenchimentos" p JOIN "atividades_os" a ON a."id" = p."atividade_id"
    WHERE p."origem_legado" IS NOT NULL AND a."empresa_id" <> p."empresa_id") AS "preenchimento_em_atividade_de_outra_empresa",
  (SELECT count(*) FROM "formulario_respostas" r JOIN "formulario_preenchimentos" p ON p."id" = r."preenchimento_id"
    JOIN "formulario_campos" c ON c."id" = r."campo_id"
    WHERE r."origem_legado" IS NOT NULL AND c."formulario_id" <> p."formulario_id") AS "resposta_com_pergunta_de_outro_formulario";
