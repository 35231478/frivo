-- Formulários, modelo único: CÓPIA dos checklists e formulários atuais para as tabelas novas.
--
-- ESTE SQL COPIA DADOS. Só roda com o OK do Edione; nunca é rodado pela sessão.
-- Pré-requisito: prisma/sql/2027-06-28_formularios_modelo_unico.sql (tabelas novas) já aplicado.
--
-- O que faz (só INSERT nas tabelas novas; nenhuma tabela antiga é alterada ou apagada):
--   1. Checklist de equipamento
--      - cada modelo (checklist_modelos) vira um formulário; o checklist geral de cada tipo de equipamento
--        (itens sem modelo) vira o formulário "Checklist geral (<tipo>)";
--      - cada item (checklist_tipo_itens) vira uma pergunta Obrigatória: OK/Atenção/N.A., Medição ou Texto longo,
--        com unidade, faixa, pedir foto e pedir observação em "config";
--      - vínculos: o modelo, com cada tipo de OS em que vale; o geral, com cada tipo de OS que usa o checklist
--        geral e não tem modelo próprio para aquele tipo de equipamento. Obrigatório ao concluir;
--      - respostas (checklist_respostas) viram preenchimentos (um por atividade + equipamento + formulário),
--        com o texto do item na hora da resposta, a faixa, as fotos do item (fotos_atendimento.item_id) e o áudio.
--   2. Formulário configurável
--      - form_type_mappings e formulario_templates.tipo_os_id viram vínculos;
--      - respostas_formulario_equipamento e atividade_respostas viram preenchimentos.
--   3. Checklist de veículo
--      - cada modelo (checklist_templates) vira um formulário; cada item, uma pergunta (OK/NOK e Nível = Seleção
--        única com as opções do item; Texto = Resposta curta; Foto = Foto);
--      - cada checklist preenchido vira um preenchimento do veículo.
--
-- Idempotente: cada linha copiada guarda "origem_legado" (ex.: checklist_item:<id>) e tem id derivado dela;
-- rodar de novo não duplica. Os formulários copiados ficam fora da lista de Configurações › Formulários até a
-- troca de cada tela (o código filtra origem_legado), então aplicar antes da troca não muda nada para o usuário.
--
-- Conferência e desfazer: no fim do arquivo (comentados).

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
ON CONFLICT DO NOTHING;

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
ON CONFLICT DO NOTHING;

-- 1c. itens → perguntas (Obrigatórias: o checklist exige todos os itens para concluir)
INSERT INTO "formulario_campos" ("id", "formulario_id", "label", "tipo", "obrigatorio", "ordem", "ativo", "config", "origem_legado")
SELECT 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23),
  'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id"
                          ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23),
  i."texto",
  (CASE WHEN i."formato_resposta" = 'TEXTO_LONGO' THEN 'TEXTO_LONGO'
        WHEN i."tipo_resposta" = 'MEDICAO' THEN 'MEDICAO' ELSE 'OK_ATENCAO_NA' END)::"TipoCampo",
  true, i."ordem", i."ativo",
  jsonb_strip_nulls(jsonb_build_object(
    'pedirFoto', i."pedir_foto", 'pedirObservacao', i."pedir_observacao", 'unidade', i."unidade",
    'grandeza', i."grandeza", 'valorMin', trim_scale(i."valor_min"), 'valorMax', trim_scale(i."valor_max"))),
  'checklist_item:' || i."id"
FROM "checklist_tipo_itens" i
WHERE EXISTS (SELECT 1 FROM "formulario_templates" f WHERE f."id" = 'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL
  THEN 'checklist_geral:' || i."tipo_equipamento_id" ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23))
ON CONFLICT DO NOTHING;

-- 1d. vínculos do modelo próprio: cada tipo de OS em que ele vale (só modelo ativo, só tipo de OS da empresa)
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('checklist_modelo:' || m."id" || ':' || t."id"), 1, 23), m."empresa_id",
  'fl' || substr(md5('checklist_modelo:' || m."id"), 1, 23), 'TIPO_EQUIPAMENTO', t."id", m."tipo_equipamento_id", true, false
FROM "checklist_modelos" m
JOIN "tipos_os" t ON t."empresa_id" = m."empresa_id" AND t."id" = ANY (m."tipos_os_ids")
WHERE m."ativo"
ON CONFLICT DO NOTHING;

-- 1e. vínculos do geral: cada tipo de OS que usa o checklist geral e não tem modelo próprio ativo para o tipo
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('checklist_geral:' || f_te."te_id" || ':' || t."id"), 1, 23), t."empresa_id",
  'fl' || substr(md5('checklist_geral:' || f_te."te_id"), 1, 23), 'TIPO_EQUIPAMENTO', t."id", f_te."te_id", true, false
FROM (SELECT DISTINCT i."tipo_equipamento_id" AS "te_id", i."empresa_id" FROM "checklist_tipo_itens" i WHERE i."modelo_id" IS NULL) f_te
JOIN "tipos_os" t ON t."empresa_id" = f_te."empresa_id" AND t."checklist_geral"
WHERE NOT EXISTS (SELECT 1 FROM "checklist_modelos" m
                  WHERE m."tipo_equipamento_id" = f_te."te_id" AND m."ativo" AND t."id" = ANY (m."tipos_os_ids"))
ON CONFLICT DO NOTHING;

-- 1f. respostas → preenchimentos (um por atividade + equipamento + formulário)
INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "equipamento_id",
  "preenchido_por_id", "concluido_em", "criado_em", "atualizado_em", "origem_legado")
SELECT 'fp' || substr(md5(x."origem"), 1, 23), x."empresa_id", x."formulario_id", x."atividade_id", x."equipamento_id",
  x."quem", x."ultima", x."primeira", x."ultima", x."origem"
FROM (
  SELECT r."empresa_id", r."atividade_id", r."equipamento_id",
    'fl' || substr(md5(CASE WHEN i."modelo_id" IS NULL THEN 'checklist_geral:' || i."tipo_equipamento_id"
                            ELSE 'checklist_modelo:' || i."modelo_id" END), 1, 23) AS "formulario_id",
    'checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' ||
      CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END AS "origem",
    (array_agg(r."respondido_por_id" ORDER BY r."respondido_em" DESC))[1] AS "quem",
    min(r."respondido_em") AS "primeira", max(r."respondido_em") AS "ultima"
  FROM "checklist_respostas" r
  JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  GROUP BY 1, 2, 3, 4, 5
) x
WHERE EXISTS (SELECT 1 FROM "formulario_templates" f WHERE f."id" = x."formulario_id")
ON CONFLICT DO NOTHING;

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "valor_numero", "arquivos", "observacao",
  "fora_da_faixa", "texto_pergunta", "respondido_por_id", "respondido_em", "origem_legado")
SELECT 'fr' || substr(md5('checklist_resposta:' || r."id"), 1, 23),
  'fp' || substr(md5('checklist_atendimento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' ||
    CASE WHEN i."modelo_id" IS NULL THEN 'geral:' || i."tipo_equipamento_id" ELSE 'modelo:' || i."modelo_id" END), 1, 23),
  'fc' || substr(md5('checklist_item:' || i."id"), 1, 23),
  CASE WHEN i."formato_resposta" = 'TEXTO_LONGO' THEN r."observacao"
       WHEN i."tipo_resposta" = 'MEDICAO' THEN trim_scale(r."valor")::text ELSE r."status"::text END,
  r."valor",
  NULLIF(
    COALESCE((SELECT jsonb_agg(jsonb_build_object('fotoAtendimentoId', fa."id") ORDER BY fa."criado_em")
              FROM "fotos_atendimento" fa
              WHERE fa."item_id" = r."item_id" AND fa."atividade_id" = r."atividade_id" AND fa."equipamento_id" = r."equipamento_id"),
             '[]'::jsonb)
    || CASE WHEN r."audio_url" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('audioUrl', r."audio_url")) ELSE '[]'::jsonb END,
    '[]'::jsonb),
  CASE WHEN i."formato_resposta" = 'TEXTO_LONGO' THEN NULL ELSE r."observacao" END,
  r."fora_da_faixa",
  r."texto_item" || CASE WHEN r."faixa_min" IS NOT NULL OR r."faixa_max" IS NOT NULL
    THEN ' [faixa ' || COALESCE(trim_scale(r."faixa_min")::text, '') || ' a ' || COALESCE(trim_scale(r."faixa_max")::text, '') || COALESCE(' ' || r."unidade", '') || ']'
    ELSE '' END,
  r."respondido_por_id", r."respondido_em", 'checklist_resposta:' || r."id"
FROM "checklist_respostas" r
JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
WHERE EXISTS (SELECT 1 FROM "formulario_campos" c WHERE c."id" = 'fc' || substr(md5('checklist_item:' || i."id"), 1, 23))
ON CONFLICT DO NOTHING;

-- ───────── 2. Formulário configurável ─────────

-- 2a. vínculo por tipo de equipamento (o que o app lê hoje)
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('form_type_mapping:' || m."id"), 1, 23), m."empresa_id", m."formulario_template_id",
  'TIPO_EQUIPAMENTO', m."tipo_os_id", m."tipo_equipamento_id", m."obrigatorio_concluir", m."obrigatorio_impedimento"
FROM "form_type_mappings" m
ON CONFLICT DO NOTHING;

-- 2b. formulário da OS (formulario_templates.tipo_os_id) → vínculo por tipo de OS
INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "obrigatorio_concluir", "obrigatorio_impedir")
SELECT 'fv' || substr(md5('formulario_tipo_os:' || f."id"), 1, 23), f."empresa_id", f."id", 'TIPO_OS', f."tipo_os_id", false, false
FROM "formulario_templates" f
JOIN "tipos_os" t ON t."id" = f."tipo_os_id" AND t."empresa_id" = f."empresa_id"
WHERE f."origem_legado" IS NULL
ON CONFLICT DO NOTHING;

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
ON CONFLICT DO NOTHING;

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "texto_pergunta",
  "respondido_em", "origem_legado")
SELECT 'fr' || substr(md5('formulario_equipamento_resposta:' || r."id"), 1, 23),
  'fp' || substr(md5('formulario_equipamento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || r."formulario_id"), 1, 23),
  r."campo_id", r."resposta",
  CASE WHEN r."arquivoUrl" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."arquivoUrl")) END,
  c."label", r."respondido_em", 'formulario_equipamento_resposta:' || r."id"
FROM "respostas_formulario_equipamento" r
JOIN "formulario_campos" c ON c."id" = r."campo_id"
ON CONFLICT DO NOTHING;

-- 2d. respostas da atividade (formulário da OS)
INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "origem_legado")
SELECT DISTINCT 'fp' || substr(md5('formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"), 1, 23),
  a."empresa_id", r."formulario_id", r."atividade_id", 'formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"
FROM "atividade_respostas" r
JOIN "atividades_os" a ON a."id" = r."atividade_id"
JOIN "formulario_templates" f ON f."id" = r."formulario_id" AND f."empresa_id" = a."empresa_id"
ON CONFLICT DO NOTHING;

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
ON CONFLICT DO NOTHING;

-- ───────── 3. Checklist de veículo ─────────

INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "arquivado_em", "origem_legado")
SELECT 'fl' || substr(md5('checklist_veiculo:' || t."id"), 1, 23), t."empresa_id", left(t."nome", 255), t."descricao",
  t."ativo", 'INTERNO', false, t."criado_em", CASE WHEN t."ativo" THEN NULL ELSE now() END, 'checklist_veiculo:' || t."id"
FROM "checklist_templates" t
ON CONFLICT DO NOTHING;

INSERT INTO "formulario_campos" ("id", "formulario_id", "label", "tipo", "obrigatorio", "ordem", "ativo", "opcoes", "config", "origem_legado")
SELECT 'fc' || substr(md5('checklist_veiculo_item:' || i."id"), 1, 23),
  'fl' || substr(md5('checklist_veiculo:' || i."template_id"), 1, 23), i."descricao",
  (CASE i."tipo"::text WHEN 'TEXTO' THEN 'TEXTO_CURTO' WHEN 'FOTO' THEN 'FOTO' ELSE 'SELECAO_UNICA' END)::"TipoCampo",
  i."obrigatorio", i."ordem", i."ativo",
  CASE WHEN i."tipo"::text IN ('OK_NOK', 'NIVEL')
    THEN COALESCE((SELECT jsonb_agg(btrim(o)) FROM unnest(i."opcoes") o WHERE btrim(o) <> ''), '["OK", "NOK"]'::jsonb) END,
  jsonb_build_object('categoria', i."categoria"),
  'checklist_veiculo_item:' || i."id"
FROM "checklist_item_templates" i
WHERE EXISTS (SELECT 1 FROM "formulario_templates" f WHERE f."id" = 'fl' || substr(md5('checklist_veiculo:' || i."template_id"), 1, 23))
ON CONFLICT DO NOTHING;

INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "veiculo_id", "concluido_em", "criado_em",
  "atualizado_em", "origem_legado")
SELECT 'fp' || substr(md5('checklist_preenchido:' || p."id"), 1, 23), p."empresa_id",
  'fl' || substr(md5('checklist_veiculo:' || p."template_id"), 1, 23), p."veiculo_id",
  CASE WHEN p."status"::text <> 'PENDENTE' THEN COALESCE(p."editado_em", p."criado_em") END,
  p."criado_em", COALESCE(p."editado_em", p."criado_em"), 'checklist_preenchido:' || p."id"
FROM "checklist_preenchidos" p
WHERE p."inativado_em" IS NULL
ON CONFLICT DO NOTHING;

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "observacao", "texto_pergunta", "origem_legado")
SELECT 'fr' || substr(md5('checklist_item_preenchido:' || r."id"), 1, 23),
  'fp' || substr(md5('checklist_preenchido:' || r."checklist_id"), 1, 23),
  'fc' || substr(md5('checklist_veiculo_item:' || r."item_template_id"), 1, 23),
  r."valor",
  CASE WHEN r."foto" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."foto")) END,
  CASE WHEN r."alerta" THEN 'Alerta' END,
  i."descricao", 'checklist_item_preenchido:' || r."id"
FROM "checklist_item_preenchidos" r
JOIN "checklist_item_templates" i ON i."id" = r."item_template_id"
WHERE EXISTS (SELECT 1 FROM "formulario_preenchimentos" p WHERE p."id" = 'fp' || substr(md5('checklist_preenchido:' || r."checklist_id"), 1, 23))
ON CONFLICT DO NOTHING;

COMMIT;

-- ───────── Conferência (só leitura) ─────────
-- SELECT e."nomeFantasia",
--   (SELECT count(*) FROM formulario_templates f WHERE f.empresa_id = e.id AND f.origem_legado IS NOT NULL) AS formularios,
--   (SELECT count(*) FROM formulario_campos c JOIN formulario_templates f ON f.id = c.formulario_id
--      WHERE f.empresa_id = e.id AND c.origem_legado IS NOT NULL) AS perguntas,
--   (SELECT count(*) FROM formulario_vinculos v WHERE v.empresa_id = e.id) AS vinculos,
--   (SELECT count(*) FROM formulario_preenchimentos p WHERE p.empresa_id = e.id AND p.origem_legado IS NOT NULL) AS preenchimentos,
--   (SELECT count(*) FROM formulario_respostas r JOIN formulario_preenchimentos p ON p.id = r.preenchimento_id
--      WHERE p.empresa_id = e.id AND r.origem_legado IS NOT NULL) AS respostas,
--   (SELECT count(*) FROM checklist_respostas x WHERE x.empresa_id = e.id) AS respostas_checklist_origem
-- FROM empresas e ORDER BY 1;
--
-- ───────── Desfazer ─────────
-- Nada além desta cópia grava em formulario_vinculos, formulario_preenchimentos e formulario_respostas hoje.
-- BEGIN;
-- DELETE FROM formulario_preenchimentos WHERE origem_legado IS NOT NULL;   -- as respostas saem em cascata
-- DELETE FROM formulario_vinculos;
-- DELETE FROM formulario_templates WHERE origem_legado IS NOT NULL;        -- perguntas e condições em cascata
-- COMMIT;
