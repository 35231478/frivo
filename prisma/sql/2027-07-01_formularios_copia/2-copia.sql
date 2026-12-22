-- Formulários, modelo único: cópia dos dados para as tabelas novas. Arquivo 2 de 4.
--   1-antes.sql     só leitura: quantos registros e quais serão copiados, e a contagem das tabelas antigas
--   2-copia.sql     COPIA OS DADOS (só INSERT nas tabelas novas). Só roda com o OK do Edione, vendo o 1-antes.
--   3-depois.sql    só leitura: confere a cópia (nada falta, tabelas antigas iguais, nada entre empresas)
--   4-desfazer.sql  o caminho de volta: apaga só o que foi copiado; as tabelas antigas não são tocadas
-- Pré-requisito: prisma/sql/2027-06-28_formularios_modelo_unico.sql (tabelas novas), já aplicado.
-- O código funciona antes e depois: sem a cópia, tudo lê e grava como hoje; com ela, o formulário configurável
-- passa a ser lido do modelo novo (lib/formularios/modelo-novo.ts) e cada gravação é espelhada nele.
--
-- ESTE ARQUIVO COPIA DADOS. Só roda com o OK do Edione, depois de ver o resultado do 1-antes.sql.
-- Só faz INSERT nas tabelas novas; nenhuma tabela antiga é alterada ou apagada. Tudo numa transação.
-- Idempotente: cada linha copiada guarda "origem_legado" e tem o id derivado dela; rodar de novo não duplica
-- (atualiza o que mudou nas tabelas antigas).
-- Gerado de lib/formularios/copia-sql.ts (npx tsx scripts/formularios/gerar-copia-sql.ts): o código usa o mesmo SQL,
-- restrito a um tipo de equipamento, uma atividade ou um checklist de veículo, para espelhar cada gravação.
--
-- O que copia:
--   1. Checklist de equipamento: cada modelo e o checklist geral de cada tipo viram formulários; cada item, uma
--      pergunta Obrigatória (tipo e formato originais, unidade, faixa, pedir foto e pedir observação em "config");
--      vínculos do modelo com os tipos de OS dele e do geral com os tipos de OS que o usam sem modelo próprio;
--      respostas com status ou número, observação, unidade e faixa do momento, fotos do item e áudio.
--   2. Formulário configurável: form_type_mappings e o tipo de OS do formulário viram vínculos; as respostas por
--      equipamento e as da atividade viram preenchimentos.
--   3. Checklist de veículo: modelos, itens e checklists preenchidos (os inativados ficam de fora).
-- Os checklists copiados ficam fora da lista de Formulários (continuam editados em Configurações › Checklist e
-- Checklists de veículo); o app, a execução e a tela do veículo passam a lê-los do modelo novo.

BEGIN;

-- ───────── 1. Checklist de equipamento ─────────

-- 1a. modelos próprios
INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "atualizado_em", "arquivado_em", "origem_legado")
SELECT 'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23), m."empresa_id",
  left(m."nome" || ' (' || te."nome" || ')', 255), NULL, m."ativo", 'PUBLICO', false,
  m."criado_em", m."atualizado_em", CASE WHEN m."ativo" THEN NULL ELSE m."atualizado_em" END,
  'checklist_modelo:' || m."id"
FROM "checklist_modelos" m
JOIN "tipos_equipamento_custom" te ON te."id" = m."tipo_equipamento_id"
WHERE true
ON CONFLICT ("id") DO UPDATE SET "nome" = EXCLUDED."nome", "ativo" = EXCLUDED."ativo",
  "atualizado_em" = EXCLUDED."atualizado_em", "arquivado_em" = EXCLUDED."arquivado_em";

-- 1b. checklist geral de cada tipo de equipamento (itens sem modelo)
INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "atualizado_em", "origem_legado")
SELECT 'fl' || substr(md5('checklist_geral:' || te."id"), 1, 23), te."empresa_id",
  left('Checklist geral (' || te."nome" || ')', 255), NULL, true, 'PUBLICO', false,
  min(i."criado_em"), max(i."atualizado_em"), 'checklist_geral:' || te."id"
FROM "checklist_tipo_itens" i
JOIN "tipos_equipamento_custom" te ON te."id" = i."tipo_equipamento_id" AND te."empresa_id" = i."empresa_id"
WHERE i."modelo_id" IS NULL
GROUP BY te."id", te."empresa_id", te."nome"
ON CONFLICT ("id") DO UPDATE SET "nome" = EXCLUDED."nome", "atualizado_em" = EXCLUDED."atualizado_em";

-- 1c. itens → perguntas (Obrigatórias: o checklist exige todos os itens para concluir)
INSERT INTO "formulario_campos" ("id", "formulario_id", "label", "tipo", "obrigatorio", "ordem", "ativo", "config", "origem_legado")
SELECT 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23), 'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id" ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23),
  i."texto",
  (CASE WHEN i."formato_resposta" = 'TEXTO_LONGO' THEN 'TEXTO_LONGO'
        WHEN i."tipo_resposta" = 'MEDICAO' THEN 'MEDICAO' ELSE 'OK_ATENCAO_NA' END)::"TipoCampo",
  true, i."ordem", i."ativo",
  jsonb_strip_nulls(jsonb_build_object(
    'pedirFoto', i."pedir_foto", 'pedirObservacao', i."pedir_observacao", 'unidade', i."unidade",
    'grandeza', i."grandeza", 'valorMin', trim_scale(i."valor_min"), 'valorMax', trim_scale(i."valor_max"),
    'tipoResposta', i."tipo_resposta"::text, 'formatoResposta', i."formato_resposta",
    'tipoEquipamentoId', i."tipo_equipamento_id", 'modeloId', i."modelo_id", 'criadoEm', i."criado_em")),
  'checklist_item:' || i."id"
FROM "checklist_tipo_itens" i
WHERE EXISTS (SELECT 1 FROM "formulario_templates" ft WHERE ft."id" = 'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id" ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23))
ON CONFLICT ("id") DO UPDATE SET "formulario_id" = EXCLUDED."formulario_id", "label" = EXCLUDED."label", "tipo" = EXCLUDED."tipo",
  "ordem" = EXCLUDED."ordem", "ativo" = EXCLUDED."ativo", "config" = EXCLUDED."config";

-- 1d. vínculos do modelo próprio: cada tipo de OS em que ele vale (só modelo ativo, só tipo de OS da empresa)
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('checklist_modelo:' || m."id" || ':' || t."id"), 1, 23), m."empresa_id",
  'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23), 'TIPO_EQUIPAMENTO', t."id", m."tipo_equipamento_id", true, false
FROM "checklist_modelos" m
JOIN "tipos_os" t ON t."empresa_id" = m."empresa_id" AND t."id" = ANY (m."tipos_os_ids")
WHERE m."ativo"
ON CONFLICT ("id") DO NOTHING;

-- 1e. vínculos do geral: cada tipo de OS que usa o checklist geral e não tem modelo próprio ativo para o tipo
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('checklist_geral:' || g."te_id" || ':' || t."id"), 1, 23), t."empresa_id",
  'fl' || substr(md5('checklist_geral:' || g."te_id"), 1, 23), 'TIPO_EQUIPAMENTO', t."id", g."te_id", true, false
FROM (SELECT DISTINCT i."tipo_equipamento_id" AS "te_id", i."empresa_id" FROM "checklist_tipo_itens" i WHERE i."modelo_id" IS NULL) g
JOIN "tipos_os" t ON t."empresa_id" = g."empresa_id" AND t."checklist_geral"
WHERE NOT EXISTS (SELECT 1 FROM "checklist_modelos" m
                  WHERE m."tipo_equipamento_id" = g."te_id" AND m."ativo" AND t."id" = ANY (m."tipos_os_ids"))
ON CONFLICT ("id") DO NOTHING;

-- 1f. respostas → preenchimentos (um por atividade + equipamento + formulário)
INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "equipamento_id",
  "preenchido_por_id", "concluido_em", "criado_em", "atualizado_em", "origem_legado")
SELECT 'fp' || substr(md5(x."origem"), 1, 23), x."empresa_id", x."formulario_id", x."atividade_id", x."equipamento_id",
  x."quem", x."ultima", x."primeira", x."ultima", x."origem"
FROM (
  SELECT r."empresa_id", r."atividade_id", r."equipamento_id", 'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id" ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23) AS "formulario_id",
    'checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END AS "origem",
    (array_agg(r."respondido_por_id" ORDER BY r."respondido_em" DESC, r."id" DESC) FILTER (WHERE r."respondido_por_id" IS NOT NULL))[1] AS "quem",
    min(r."respondido_em") AS "primeira", max(r."respondido_em") AS "ultima"
  FROM "checklist_respostas" r
  JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  WHERE true
  GROUP BY 1, 2, 3, 4, 5
) x
WHERE EXISTS (SELECT 1 FROM "formulario_templates" ft WHERE ft."id" = x."formulario_id")
ON CONFLICT ("id") DO UPDATE SET "preenchido_por_id" = EXCLUDED."preenchido_por_id", "concluido_em" = EXCLUDED."concluido_em",
  "atualizado_em" = EXCLUDED."atualizado_em";

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "valor_numero", "arquivos", "observacao",
  "fora_da_faixa", "unidade", "faixa_min", "faixa_max", "texto_pergunta", "respondido_por_id", "respondido_em", "origem_legado")
SELECT 'fr' || substr(md5('checklist_resposta:' || r."id"), 1, 23), 'fp' || substr(md5('checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END), 1, 23),
  'fc' || substr(md5('checklist_item:' || i."id"), 1, 23),
  COALESCE(r."status"::text, trim_scale(r."valor")::text),
  r."valor",
  NULLIF(
    COALESCE((SELECT jsonb_agg(jsonb_build_object('fotoAtendimentoId', fa."id") ORDER BY fa."criado_em", fa."id")
              FROM "fotos_atendimento" fa
              WHERE fa."item_id" = r."item_id" AND fa."atividade_id" = r."atividade_id" AND fa."equipamento_id" = r."equipamento_id"),
             '[]'::jsonb)
    || CASE WHEN r."audio_url" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('audioUrl', r."audio_url")) ELSE '[]'::jsonb END,
    '[]'::jsonb),
  r."observacao", r."fora_da_faixa", r."unidade", r."faixa_min", r."faixa_max", r."texto_item",
  r."respondido_por_id", r."respondido_em", 'checklist_resposta:' || r."id"
FROM "checklist_respostas" r
JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
WHERE EXISTS (SELECT 1 FROM "formulario_campos" c WHERE c."id" = 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23))
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "valor_numero" = EXCLUDED."valor_numero", "arquivos" = EXCLUDED."arquivos",
  "observacao" = EXCLUDED."observacao", "fora_da_faixa" = EXCLUDED."fora_da_faixa", "unidade" = EXCLUDED."unidade",
  "faixa_min" = EXCLUDED."faixa_min", "faixa_max" = EXCLUDED."faixa_max", "texto_pergunta" = EXCLUDED."texto_pergunta",
  "respondido_por_id" = EXCLUDED."respondido_por_id", "respondido_em" = EXCLUDED."respondido_em";

-- ───────── 2. Formulário configurável ─────────

-- 2a. vínculo por tipo de equipamento (o que o app lê hoje)
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('form_type_mapping:' || m."id"), 1, 23), m."empresa_id", m."formulario_template_id",
  'TIPO_EQUIPAMENTO', m."tipo_os_id", m."tipo_equipamento_id", m."obrigatorio_concluir", m."obrigatorio_impedimento"
FROM "form_type_mappings" m
ON CONFLICT ("id") DO UPDATE SET "tipo_os_id" = EXCLUDED."tipo_os_id", "obrigatorio_concluir" = EXCLUDED."obrigatorio_concluir",
  "obrigatorio_impedir" = EXCLUDED."obrigatorio_impedir";

-- 2b. formulário da OS (formulario_templates.tipo_os_id) → vínculo por tipo de OS
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('formulario_tipo_os:' || f."id"), 1, 23), f."empresa_id", f."id", 'TIPO_OS', f."tipo_os_id", false, false
FROM "formulario_templates" f
JOIN "tipos_os" t ON t."id" = f."tipo_os_id" AND t."empresa_id" = f."empresa_id"
WHERE f."origem_legado" IS NULL
ON CONFLICT ("id") DO NOTHING;

-- 2c. respostas por equipamento
INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "equipamento_id",
  "concluido_em", "criado_em", "atualizado_em", "origem_legado")
SELECT 'fp' || substr(md5(x."origem"), 1, 23), x."empresa_id", x."formulario_id", x."atividade_id", x."equipamento_id",
  x."ultima", x."primeira", x."ultima", x."origem"
FROM (
  SELECT r."empresa_id", r."formulario_id", r."atividade_id", r."equipamento_id",
    'formulario_equipamento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || r."formulario_id" AS "origem",
    min(r."respondido_em") AS "primeira", max(r."respondido_em") AS "ultima"
  FROM "respostas_formulario_equipamento" r
  GROUP BY 1, 2, 3, 4, 5
) x
ON CONFLICT ("id") DO UPDATE SET "concluido_em" = EXCLUDED."concluido_em";

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "texto_pergunta",
  "respondido_em", "origem_legado")
SELECT 'fr' || substr(md5('formulario_equipamento_resposta:' || r."id"), 1, 23),
  'fp' || substr(md5('formulario_equipamento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || r."formulario_id"), 1, 23),
  r."campo_id", r."resposta",
  CASE WHEN r."arquivoUrl" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."arquivoUrl")) END,
  c."label", r."respondido_em", 'formulario_equipamento_resposta:' || r."id"
FROM "respostas_formulario_equipamento" r
JOIN "formulario_campos" c ON c."id" = r."campo_id"
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "arquivos" = EXCLUDED."arquivos", "respondido_em" = EXCLUDED."respondido_em";

-- 2d. respostas da atividade (formulário da OS)
INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "origem_legado")
SELECT DISTINCT 'fp' || substr(md5('formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"), 1, 23),
  a."empresa_id", r."formulario_id", r."atividade_id", 'formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"
FROM "atividade_respostas" r
JOIN "atividades_os" a ON a."id" = r."atividade_id"
JOIN "formulario_templates" f ON f."id" = r."formulario_id" AND f."empresa_id" = a."empresa_id"
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "texto_pergunta", "origem_legado")
SELECT 'fr' || substr(md5('formulario_atividade_resposta:' || r."id"), 1, 23),
  'fp' || substr(md5('formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"), 1, 23),
  r."campo_id", r."resposta",
  CASE WHEN r."arquivoUrl" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."arquivoUrl")) END,
  c."label", 'formulario_atividade_resposta:' || r."id"
FROM "atividade_respostas" r
JOIN "formulario_campos" c ON c."id" = r."campo_id"
WHERE EXISTS (SELECT 1 FROM "formulario_preenchimentos" p
              WHERE p."id" = 'fp' || substr(md5('formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"), 1, 23))
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "arquivos" = EXCLUDED."arquivos";

-- ───────── 3. Checklist de veículo ─────────

-- 3a. modelos e itens (tipo, categoria e opções originais em "config")
INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "arquivado_em", "origem_legado")
SELECT 'fl' || substr(md5('checklist_veiculo:' || t."id"), 1, 23), t."empresa_id", left(t."nome", 255), t."descricao",
  t."ativo", 'INTERNO', false, t."criado_em", CASE WHEN t."ativo" THEN NULL ELSE t."criado_em" END, 'checklist_veiculo:' || t."id"
FROM "checklist_templates" t
WHERE true
ON CONFLICT ("id") DO UPDATE SET "nome" = EXCLUDED."nome", "descricao" = EXCLUDED."descricao", "ativo" = EXCLUDED."ativo",
  "arquivado_em" = EXCLUDED."arquivado_em";

INSERT INTO "formulario_campos" ("id", "formulario_id", "label", "tipo", "obrigatorio", "ordem", "ativo", "opcoes", "config", "origem_legado")
SELECT 'fc' || substr(md5('checklist_veiculo_item:' || i."id"), 1, 23), 'fl' || substr(md5('checklist_veiculo:' || i."template_id"), 1, 23), i."descricao",
  (CASE i."tipo"::text WHEN 'TEXTO' THEN 'TEXTO_CURTO' WHEN 'FOTO' THEN 'FOTO' ELSE 'SELECAO_UNICA' END)::"TipoCampo",
  i."obrigatorio", i."ordem", i."ativo",
  CASE WHEN i."tipo"::text IN ('OK_NOK', 'NIVEL')
    THEN COALESCE((SELECT jsonb_agg(btrim(o)) FROM unnest(i."opcoes") o WHERE btrim(o) <> ''), '["OK", "NOK"]'::jsonb) END,
  jsonb_build_object('categoria', i."categoria", 'tipoItem', i."tipo"::text, 'opcoesOriginais', to_jsonb(i."opcoes")),
  'checklist_veiculo_item:' || i."id"
FROM "checklist_item_templates" i
WHERE EXISTS (SELECT 1 FROM "formulario_templates" ft WHERE ft."id" = 'fl' || substr(md5('checklist_veiculo:' || i."template_id"), 1, 23))
ON CONFLICT ("id") DO UPDATE SET "label" = EXCLUDED."label", "tipo" = EXCLUDED."tipo", "obrigatorio" = EXCLUDED."obrigatorio",
  "ordem" = EXCLUDED."ordem", "ativo" = EXCLUDED."ativo", "opcoes" = EXCLUDED."opcoes", "config" = EXCLUDED."config";

-- 3b. checklists preenchidos (os inativados ficam de fora); alerta = fora da faixa
INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "veiculo_id", "concluido_em", "criado_em",
  "atualizado_em", "origem_legado")
SELECT 'fp' || substr(md5('checklist_preenchido:' || p."id"), 1, 23), p."empresa_id",
  'fl' || substr(md5('checklist_veiculo:' || p."template_id"), 1, 23), p."veiculo_id",
  CASE WHEN p."status"::text <> 'PENDENTE' THEN COALESCE(p."editado_em", p."criado_em") END,
  p."criado_em", COALESCE(p."editado_em", p."criado_em"), 'checklist_preenchido:' || p."id"
FROM "checklist_preenchidos" p
WHERE p."inativado_em" IS NULL
ON CONFLICT ("id") DO UPDATE SET "concluido_em" = EXCLUDED."concluido_em", "atualizado_em" = EXCLUDED."atualizado_em";

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "fora_da_faixa", "texto_pergunta", "origem_legado")
SELECT 'fr' || substr(md5('checklist_item_preenchido:' || r."id"), 1, 23), 'fp' || substr(md5('checklist_preenchido:' || r."checklist_id"), 1, 23),
  'fc' || substr(md5('checklist_veiculo_item:' || r."item_template_id"), 1, 23),
  r."valor",
  CASE WHEN r."foto" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."foto")) END,
  r."alerta", i."descricao", 'checklist_item_preenchido:' || r."id"
FROM "checklist_item_preenchidos" r
JOIN "checklist_item_templates" i ON i."id" = r."item_template_id"
WHERE EXISTS (SELECT 1 FROM "formulario_preenchimentos" p WHERE p."id" = 'fp' || substr(md5('checklist_preenchido:' || r."checklist_id"), 1, 23))
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "arquivos" = EXCLUDED."arquivos", "fora_da_faixa" = EXCLUDED."fora_da_faixa",
  "texto_pergunta" = EXCLUDED."texto_pergunta";

COMMIT;
