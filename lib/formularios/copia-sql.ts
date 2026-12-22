/**
 * Formulários, modelo único: o SQL da cópia dos checklists e formulários para as tabelas novas, num lugar só.
 *  - `copiaCompleta()` gera prisma/sql/2027-07-01_formularios_copia/2-copia.sql (o teste confere que o arquivo é igual);
 *  - `espelho(escopo)` dá a MESMA cópia restrita a um tipo de equipamento, a uma atividade ou a um checklist de
 *    veículo: é o que o código roda depois de cada gravação nas tabelas antigas, com a cópia feita.
 * Regras da cópia (sem perda: o modelo novo devolve exatamente o que as tabelas antigas têm):
 *  - checklist de equipamento: modelo e geral viram formulários; item vira pergunta Obrigatória, com o tipo e o
 *    formato originais, a faixa, pedir foto e pedir observação em "config"; vínculos do modelo com os tipos de OS dele
 *    e do geral com os tipos de OS que o usam sem modelo próprio; resposta: status (ou o número) em "valor", número em
 *    "valor_numero", observação, unidade e faixa do momento, fotos do item e áudio em "arquivos";
 *  - formulário configurável: form_type_mappings e o tipo de OS do formulário viram vínculos; respostas copiadas;
 *  - checklist de veículo: modelo, itens (tipo, categoria e opções originais em "config") e cada checklist não inativado.
 * Ids derivados da origem ('fl'/'fc'/'fv'/'fp'/'fr' + md5), então rodar de novo atualiza em vez de duplicar.
 */

export type Escopo =
  | { tipo: "checklistDoTipo"; empresaId: string; tipoEquipamentoId: string }
  | { tipo: "checklistDaAtividade"; empresaId: string; atividadeId: string }
  | { tipo: "veiculoModelo"; empresaId: string; templateId: string }
  | { tipo: "veiculoPreenchido"; empresaId: string; preenchidoId: string };

type Grupo = Escopo["tipo"] | "formulario";

interface Comando {
  grupo: Grupo;
  titulo?: string;
  /** Só no espelho: apaga o que vai ser refeito */
  soEspelho?: boolean;
  sql: (f: string) => string;
}

const ID = (p: string, origem: string) => `'${p}' || substr(md5(${origem}), 1, 23)`;
const FORM_ITEM = (i: string) => ID("fl", `CASE WHEN ${i}."modelo_id" IS NULL THEN 'checklist_geral:' || ${i}."tipo_equipamento_id" ELSE 'checklist_modelo:' || ${i}."modelo_id" END`);
const ORIGEM_ATENDIMENTO = (r: string, i: string) =>
  `'checklist_atendimento:' || ${r}."atividade_id" || ':' || ${r}."equipamento_id" || ':' || CASE WHEN ${i}."modelo_id" IS NULL THEN 'geral:' || ${i}."tipo_equipamento_id" ELSE 'modelo:' || ${i}."modelo_id" END`;

const COMANDOS: Comando[] = [
  // ───────── 1. Checklist de equipamento ─────────
  {
    grupo: "checklistDoTipo", titulo: "1a. modelos próprios",
    sql: (f) => `INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "atualizado_em", "arquivado_em", "origem_legado")
SELECT ${ID("fl", `'checklist_modelo:' || m."id"`)}, m."empresa_id",
  left(m."nome" || ' (' || te."nome" || ')', 255), NULL, m."ativo", 'PUBLICO', false,
  m."criado_em", m."atualizado_em", CASE WHEN m."ativo" THEN NULL ELSE m."atualizado_em" END,
  'checklist_modelo:' || m."id"
FROM "checklist_modelos" m
JOIN "tipos_equipamento_custom" te ON te."id" = m."tipo_equipamento_id"
WHERE true${f}
ON CONFLICT ("id") DO UPDATE SET "nome" = EXCLUDED."nome", "ativo" = EXCLUDED."ativo",
  "atualizado_em" = EXCLUDED."atualizado_em", "arquivado_em" = EXCLUDED."arquivado_em";`,
  },
  {
    grupo: "checklistDoTipo", titulo: "1b. checklist geral de cada tipo de equipamento (itens sem modelo)",
    sql: (f) => `INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "atualizado_em", "origem_legado")
SELECT ${ID("fl", `'checklist_geral:' || te."id"`)}, te."empresa_id",
  left('Checklist geral (' || te."nome" || ')', 255), NULL, true, 'PUBLICO', false,
  min(i."criado_em"), max(i."atualizado_em"), 'checklist_geral:' || te."id"
FROM "checklist_tipo_itens" i
JOIN "tipos_equipamento_custom" te ON te."id" = i."tipo_equipamento_id" AND te."empresa_id" = i."empresa_id"
WHERE i."modelo_id" IS NULL${f}
GROUP BY te."id", te."empresa_id", te."nome"
ON CONFLICT ("id") DO UPDATE SET "nome" = EXCLUDED."nome", "atualizado_em" = EXCLUDED."atualizado_em";`,
  },
  {
    grupo: "checklistDoTipo", titulo: "1c. itens → perguntas (Obrigatórias: o checklist exige todos os itens para concluir)",
    sql: (f) => `INSERT INTO "formulario_campos" ("id", "formulario_id", "label", "tipo", "obrigatorio", "ordem", "ativo", "config", "origem_legado")
SELECT ${ID("fc", `'checklist_item:' || i."id"`)}, ${FORM_ITEM("i")},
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
WHERE EXISTS (SELECT 1 FROM "formulario_templates" ft WHERE ft."id" = ${FORM_ITEM("i")})${f}
ON CONFLICT ("id") DO UPDATE SET "formulario_id" = EXCLUDED."formulario_id", "label" = EXCLUDED."label", "tipo" = EXCLUDED."tipo",
  "ordem" = EXCLUDED."ordem", "ativo" = EXCLUDED."ativo", "config" = EXCLUDED."config";`,
  },
  {
    grupo: "checklistDoTipo", soEspelho: true,
    sql: () => `DELETE FROM "formulario_vinculos" v USING "formulario_templates" ft
WHERE ft."id" = v."formulario_id" AND v."empresa_id" = $1 AND v."tipo_equipamento_id" = $2
  AND (ft."origem_legado" LIKE 'checklist_modelo:%' OR ft."origem_legado" LIKE 'checklist_geral:%');`,
  },
  {
    grupo: "checklistDoTipo", titulo: "1d. vínculos do modelo próprio: cada tipo de OS em que ele vale (só modelo ativo, só tipo de OS da empresa)",
    sql: (f) => `INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT ${ID("fv", `'checklist_modelo:' || m."id" || ':' || t."id"`)}, m."empresa_id",
  ${ID("fl", `'checklist_modelo:' || m."id"`)}, 'TIPO_EQUIPAMENTO', t."id", m."tipo_equipamento_id", true, false
FROM "checklist_modelos" m
JOIN "tipos_os" t ON t."empresa_id" = m."empresa_id" AND t."id" = ANY (m."tipos_os_ids")
WHERE m."ativo"${f}
ON CONFLICT ("id") DO NOTHING;`,
  },
  {
    grupo: "checklistDoTipo", titulo: "1e. vínculos do geral: cada tipo de OS que usa o checklist geral e não tem modelo próprio ativo para o tipo",
    sql: (f) => `INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT ${ID("fv", `'checklist_geral:' || g."te_id" || ':' || t."id"`)}, t."empresa_id",
  ${ID("fl", `'checklist_geral:' || g."te_id"`)}, 'TIPO_EQUIPAMENTO', t."id", g."te_id", true, false
FROM (SELECT DISTINCT i."tipo_equipamento_id" AS "te_id", i."empresa_id" FROM "checklist_tipo_itens" i WHERE i."modelo_id" IS NULL) g
JOIN "tipos_os" t ON t."empresa_id" = g."empresa_id" AND t."checklist_geral"
WHERE NOT EXISTS (SELECT 1 FROM "checklist_modelos" m
                  WHERE m."tipo_equipamento_id" = g."te_id" AND m."ativo" AND t."id" = ANY (m."tipos_os_ids"))${f}
ON CONFLICT ("id") DO NOTHING;`,
  },
  {
    grupo: "checklistDaAtividade", soEspelho: true,
    sql: () => `DELETE FROM "formulario_preenchimentos"
WHERE "empresa_id" = $1 AND "origem_legado" LIKE 'checklist_atendimento:' || $2::text || ':%';`,
  },
  {
    grupo: "checklistDaAtividade", titulo: "1f. respostas → preenchimentos (um por atividade + equipamento + formulário)",
    sql: (f) => `INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "equipamento_id",
  "preenchido_por_id", "concluido_em", "criado_em", "atualizado_em", "origem_legado")
SELECT 'fp' || substr(md5(x."origem"), 1, 23), x."empresa_id", x."formulario_id", x."atividade_id", x."equipamento_id",
  x."quem", x."ultima", x."primeira", x."ultima", x."origem"
FROM (
  SELECT r."empresa_id", r."atividade_id", r."equipamento_id", ${FORM_ITEM("i")} AS "formulario_id",
    ${ORIGEM_ATENDIMENTO("r", "i")} AS "origem",
    (array_agg(r."respondido_por_id" ORDER BY r."respondido_em" DESC, r."id" DESC) FILTER (WHERE r."respondido_por_id" IS NOT NULL))[1] AS "quem",
    min(r."respondido_em") AS "primeira", max(r."respondido_em") AS "ultima"
  FROM "checklist_respostas" r
  JOIN "checklist_tipo_itens" i ON i."id" = r."item_id"
  WHERE true${f}
  GROUP BY 1, 2, 3, 4, 5
) x
WHERE EXISTS (SELECT 1 FROM "formulario_templates" ft WHERE ft."id" = x."formulario_id")
ON CONFLICT ("id") DO UPDATE SET "preenchido_por_id" = EXCLUDED."preenchido_por_id", "concluido_em" = EXCLUDED."concluido_em",
  "atualizado_em" = EXCLUDED."atualizado_em";`,
  },
  {
    grupo: "checklistDaAtividade",
    sql: (f) => `INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "valor_numero", "arquivos", "observacao",
  "fora_da_faixa", "unidade", "faixa_min", "faixa_max", "texto_pergunta", "respondido_por_id", "respondido_em", "origem_legado")
SELECT ${ID("fr", `'checklist_resposta:' || r."id"`)}, 'fp' || substr(md5(${ORIGEM_ATENDIMENTO("r", "i")}), 1, 23),
  ${ID("fc", `'checklist_item:' || i."id"`)},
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
WHERE EXISTS (SELECT 1 FROM "formulario_campos" c WHERE c."id" = ${ID("fc", `'checklist_item:' || i."id"`)})${f}
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "valor_numero" = EXCLUDED."valor_numero", "arquivos" = EXCLUDED."arquivos",
  "observacao" = EXCLUDED."observacao", "fora_da_faixa" = EXCLUDED."fora_da_faixa", "unidade" = EXCLUDED."unidade",
  "faixa_min" = EXCLUDED."faixa_min", "faixa_max" = EXCLUDED."faixa_max", "texto_pergunta" = EXCLUDED."texto_pergunta",
  "respondido_por_id" = EXCLUDED."respondido_por_id", "respondido_em" = EXCLUDED."respondido_em";`,
  },

  // ───────── 2. Formulário configurável (o espelho deste fica em lib/formularios/modelo-novo.ts) ─────────
  {
    grupo: "formulario", titulo: "2a. vínculo por tipo de equipamento (o que o app lê hoje)",
    sql: () => `INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "tipo_equipamento_id",
  "obrigatorio_concluir", "obrigatorio_impedir")
SELECT ${ID("fv", `'form_type_mapping:' || m."id"`)}, m."empresa_id", m."formulario_template_id",
  'TIPO_EQUIPAMENTO', m."tipo_os_id", m."tipo_equipamento_id", m."obrigatorio_concluir", m."obrigatorio_impedimento"
FROM "form_type_mappings" m
ON CONFLICT ("id") DO UPDATE SET "tipo_os_id" = EXCLUDED."tipo_os_id", "obrigatorio_concluir" = EXCLUDED."obrigatorio_concluir",
  "obrigatorio_impedir" = EXCLUDED."obrigatorio_impedir";`,
  },
  {
    grupo: "formulario", titulo: "2b. formulário da OS (formulario_templates.tipo_os_id) → vínculo por tipo de OS",
    sql: () => `INSERT INTO "formulario_vinculos" ("id", "empresa_id", "formulario_id", "alvo", "tipo_os_id", "obrigatorio_concluir", "obrigatorio_impedir")
SELECT ${ID("fv", `'formulario_tipo_os:' || f."id"`)}, f."empresa_id", f."id", 'TIPO_OS', f."tipo_os_id", false, false
FROM "formulario_templates" f
JOIN "tipos_os" t ON t."id" = f."tipo_os_id" AND t."empresa_id" = f."empresa_id"
WHERE f."origem_legado" IS NULL
ON CONFLICT ("id") DO NOTHING;`,
  },
  {
    grupo: "formulario", titulo: "2c. respostas por equipamento",
    sql: () => `INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "equipamento_id",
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
SELECT ${ID("fr", `'formulario_equipamento_resposta:' || r."id"`)},
  ${ID("fp", `'formulario_equipamento:' || r."atividade_id" || ':' || r."equipamento_id" || ':' || r."formulario_id"`)},
  r."campo_id", r."resposta",
  CASE WHEN r."arquivoUrl" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."arquivoUrl")) END,
  c."label", r."respondido_em", 'formulario_equipamento_resposta:' || r."id"
FROM "respostas_formulario_equipamento" r
JOIN "formulario_campos" c ON c."id" = r."campo_id"
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "arquivos" = EXCLUDED."arquivos", "respondido_em" = EXCLUDED."respondido_em";`,
  },
  {
    grupo: "formulario", titulo: "2d. respostas da atividade (formulário da OS)",
    sql: () => `INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "atividade_id", "origem_legado")
SELECT DISTINCT ${ID("fp", `'formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"`)},
  a."empresa_id", r."formulario_id", r."atividade_id", 'formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"
FROM "atividade_respostas" r
JOIN "atividades_os" a ON a."id" = r."atividade_id"
JOIN "formulario_templates" f ON f."id" = r."formulario_id" AND f."empresa_id" = a."empresa_id"
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "texto_pergunta", "origem_legado")
SELECT ${ID("fr", `'formulario_atividade_resposta:' || r."id"`)},
  ${ID("fp", `'formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"`)},
  r."campo_id", r."resposta",
  CASE WHEN r."arquivoUrl" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."arquivoUrl")) END,
  c."label", 'formulario_atividade_resposta:' || r."id"
FROM "atividade_respostas" r
JOIN "formulario_campos" c ON c."id" = r."campo_id"
WHERE EXISTS (SELECT 1 FROM "formulario_preenchimentos" p
              WHERE p."id" = ${ID("fp", `'formulario_atividade:' || r."atividade_id" || ':' || r."formulario_id"`)})
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "arquivos" = EXCLUDED."arquivos";`,
  },

  // ───────── 3. Checklist de veículo ─────────
  {
    grupo: "veiculoModelo", titulo: "3a. modelos e itens (tipo, categoria e opções originais em \"config\")",
    sql: (f) => `INSERT INTO "formulario_templates" ("id", "empresa_id", "nome", "descricao", "ativo", "visibilidade", "avaliado",
  "criado_em", "arquivado_em", "origem_legado")
SELECT ${ID("fl", `'checklist_veiculo:' || t."id"`)}, t."empresa_id", left(t."nome", 255), t."descricao",
  t."ativo", 'INTERNO', false, t."criado_em", CASE WHEN t."ativo" THEN NULL ELSE t."criado_em" END, 'checklist_veiculo:' || t."id"
FROM "checklist_templates" t
WHERE true${f}
ON CONFLICT ("id") DO UPDATE SET "nome" = EXCLUDED."nome", "descricao" = EXCLUDED."descricao", "ativo" = EXCLUDED."ativo",
  "arquivado_em" = EXCLUDED."arquivado_em";`,
  },
  {
    grupo: "veiculoModelo",
    sql: (f) => `INSERT INTO "formulario_campos" ("id", "formulario_id", "label", "tipo", "obrigatorio", "ordem", "ativo", "opcoes", "config", "origem_legado")
SELECT ${ID("fc", `'checklist_veiculo_item:' || i."id"`)}, ${ID("fl", `'checklist_veiculo:' || i."template_id"`)}, i."descricao",
  (CASE i."tipo"::text WHEN 'TEXTO' THEN 'TEXTO_CURTO' WHEN 'FOTO' THEN 'FOTO' ELSE 'SELECAO_UNICA' END)::"TipoCampo",
  i."obrigatorio", i."ordem", i."ativo",
  CASE WHEN i."tipo"::text IN ('OK_NOK', 'NIVEL')
    THEN COALESCE((SELECT jsonb_agg(btrim(o)) FROM unnest(i."opcoes") o WHERE btrim(o) <> ''), '["OK", "NOK"]'::jsonb) END,
  jsonb_build_object('categoria', i."categoria", 'tipoItem', i."tipo"::text, 'opcoesOriginais', to_jsonb(i."opcoes")),
  'checklist_veiculo_item:' || i."id"
FROM "checklist_item_templates" i
WHERE EXISTS (SELECT 1 FROM "formulario_templates" ft WHERE ft."id" = ${ID("fl", `'checklist_veiculo:' || i."template_id"`)})${f}
ON CONFLICT ("id") DO UPDATE SET "label" = EXCLUDED."label", "tipo" = EXCLUDED."tipo", "obrigatorio" = EXCLUDED."obrigatorio",
  "ordem" = EXCLUDED."ordem", "ativo" = EXCLUDED."ativo", "opcoes" = EXCLUDED."opcoes", "config" = EXCLUDED."config";`,
  },
  {
    grupo: "veiculoPreenchido", soEspelho: true,
    sql: () => `DELETE FROM "formulario_preenchimentos" WHERE "empresa_id" = $1 AND "origem_legado" = 'checklist_preenchido:' || $2::text;`,
  },
  {
    grupo: "veiculoPreenchido", titulo: "3b. checklists preenchidos (os inativados ficam de fora); alerta = fora da faixa",
    sql: (f) => `INSERT INTO "formulario_preenchimentos" ("id", "empresa_id", "formulario_id", "veiculo_id", "concluido_em", "criado_em",
  "atualizado_em", "origem_legado")
SELECT ${ID("fp", `'checklist_preenchido:' || p."id"`)}, p."empresa_id",
  ${ID("fl", `'checklist_veiculo:' || p."template_id"`)}, p."veiculo_id",
  CASE WHEN p."status"::text <> 'PENDENTE' THEN COALESCE(p."editado_em", p."criado_em") END,
  p."criado_em", COALESCE(p."editado_em", p."criado_em"), 'checklist_preenchido:' || p."id"
FROM "checklist_preenchidos" p
WHERE p."inativado_em" IS NULL${f}
ON CONFLICT ("id") DO UPDATE SET "concluido_em" = EXCLUDED."concluido_em", "atualizado_em" = EXCLUDED."atualizado_em";`,
  },
  {
    grupo: "veiculoPreenchido",
    sql: (f) => `INSERT INTO "formulario_respostas" ("id", "preenchimento_id", "campo_id", "valor", "arquivos", "fora_da_faixa", "texto_pergunta", "origem_legado")
SELECT ${ID("fr", `'checklist_item_preenchido:' || r."id"`)}, ${ID("fp", `'checklist_preenchido:' || r."checklist_id"`)},
  ${ID("fc", `'checklist_veiculo_item:' || r."item_template_id"`)},
  r."valor",
  CASE WHEN r."foto" IS NOT NULL THEN jsonb_build_array(jsonb_build_object('url', r."foto")) END,
  r."alerta", i."descricao", 'checklist_item_preenchido:' || r."id"
FROM "checklist_item_preenchidos" r
JOIN "checklist_item_templates" i ON i."id" = r."item_template_id"
WHERE EXISTS (SELECT 1 FROM "formulario_preenchimentos" p WHERE p."id" = ${ID("fp", `'checklist_preenchido:' || r."checklist_id"`)})${f}
ON CONFLICT ("id") DO UPDATE SET "valor" = EXCLUDED."valor", "arquivos" = EXCLUDED."arquivos", "fora_da_faixa" = EXCLUDED."fora_da_faixa",
  "texto_pergunta" = EXCLUDED."texto_pergunta";`,
  },
];

/** O filtro de cada comando, por escopo ($1 = empresa, $2 = id) */
const FILTRO_DO_ESCOPO: Record<Exclude<Grupo, "formulario">, string[]> = {
  // na ordem dos comandos do grupo que não são "soEspelho"
  checklistDoTipo: [
    ` AND m."empresa_id" = $1 AND m."tipo_equipamento_id" = $2`,
    ` AND te."empresa_id" = $1 AND te."id" = $2`,
    ` AND i."empresa_id" = $1 AND i."tipo_equipamento_id" = $2`,
    ` AND m."empresa_id" = $1 AND m."tipo_equipamento_id" = $2`,
    ` AND g."empresa_id" = $1 AND g."te_id" = $2`,
  ],
  checklistDaAtividade: [
    ` AND r."empresa_id" = $1 AND r."atividade_id" = $2`,
    ` AND r."empresa_id" = $1 AND r."atividade_id" = $2`,
  ],
  veiculoModelo: [
    ` AND t."empresa_id" = $1 AND t."id" = $2`,
    ` AND i."template_id" = $2 AND EXISTS (SELECT 1 FROM "checklist_templates" t WHERE t."id" = i."template_id" AND t."empresa_id" = $1)`,
  ],
  veiculoPreenchido: [
    ` AND p."empresa_id" = $1 AND p."id" = $2`,
    ` AND r."checklist_id" = $2 AND EXISTS (SELECT 1 FROM "checklist_preenchidos" p2 WHERE p2."id" = r."checklist_id" AND p2."empresa_id" = $1)`,
  ],
};

const CABECALHO_SECAO: Partial<Record<Grupo, string>> = {
  checklistDoTipo: "-- ───────── 1. Checklist de equipamento ─────────",
  formulario: "-- ───────── 2. Formulário configurável ─────────",
  veiculoModelo: "-- ───────── 3. Checklist de veículo ─────────",
};

/** O corpo do 2-copia.sql (BEGIN ... COMMIT), sem filtro */
export function copiaCompleta(): string {
  const partes: string[] = ["BEGIN;"];
  for (const c of COMANDOS) {
    if (c.soEspelho) continue;
    if (CABECALHO_SECAO[c.grupo] && !partes.includes(CABECALHO_SECAO[c.grupo]!)) partes.push("", CABECALHO_SECAO[c.grupo]!);
    partes.push("", ...(c.titulo ? [`-- ${c.titulo}`] : []), c.sql(""));
  }
  partes.push("", "COMMIT;");
  return partes.join("\n");
}

/** Os comandos do espelho de um escopo, na ordem, cada um com os parâmetros [$1, $2] */
export function espelho(e: Escopo): { sql: string; params: [string, string] }[] {
  const id = e.tipo === "checklistDoTipo" ? e.tipoEquipamentoId : e.tipo === "checklistDaAtividade" ? e.atividadeId
    : e.tipo === "veiculoModelo" ? e.templateId : e.preenchidoId;
  const filtros = [...FILTRO_DO_ESCOPO[e.tipo]];
  return COMANDOS.filter((c) => c.grupo === e.tipo).map((c) => ({
    sql: c.soEspelho ? c.sql("") : c.sql(filtros.shift()!),
    params: [e.empresaId, id],
  }));
}
