-- P-22 (varredura do app, achado g3-06): o checklist de fábrica da CONDENSADORA (unidade externa de split /
-- ar-condicionado). Hoje o equipamento do tipo "Condensadora" abre no app sem checklist.
--
-- Só ACRESCENTA (idempotente: pode rodar mais de uma vez, sem erro e sem efeito repetido). Não muda nem apaga linha
-- nenhuma que já existe:
--   1. a empresa que não tem nenhum tipo de condensadora (nem o de fábrica, chave CONDENSADORA, nem um personalizado
--      chamado "Condensadora") ganha o tipo de fábrica "Condensadora" — o mesmo jeito dos 8 tipos de fábrica
--      (prisma/sql/2026-10-20_execucao_os_checklist.sql, passo 5b);
--   2. todo tipo de condensadora (o de fábrica, ou o personalizado chamado "Condensadora", sem diferenciar maiúsculas,
--      espaços e pontuação) que AINDA NÃO TEM NENHUM ITEM de checklist ganha os itens de fábrica, na ordem — o mesmo
--      jeito do passo 7 da etapa 1. Tipo que já tem checklist (mesmo inativo, mesmo de modelo) não é tocado.
-- Os itens são os de lib/checklist/padrao.ts (TIPO_PADRAO_CONDENSADORA): mesmos textos e opções dos outros tipos, as
-- medições como número + unidade (psi, A). Nenhum pede foto nem observação além do que o "Atenção" já pede.
--
-- Rodar à parte (aprovação própria), no banco da DATABASE_URL de produção:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-06_app_checklist_condensadora.sql

BEGIN;

CREATE TEMP TABLE "_itens_condensadora" ("ordem" INTEGER, "texto" TEXT, "tipo_resposta" TEXT, "unidade" TEXT, "pedir_foto" BOOLEAN, "pedir_observacao" BOOLEAN) ON COMMIT DROP;
INSERT INTO "_itens_condensadora" VALUES
    (1, 'Limpeza da serpentina condensadora', 'OK_ATENCAO_NA', NULL, false, false),
    (2, 'Motor do ventilador e hélice (estado, folga e fixação)', 'OK_ATENCAO_NA', NULL, false, false),
    (3, 'Gabinete e dreno da unidade externa (estado, corrosão e escoamento)', 'OK_ATENCAO_NA', NULL, false, false),
    (4, 'Fixação e estrutura (suportes, base e parafusos)', 'OK_ATENCAO_NA', NULL, false, false),
    (5, 'Ruídos e vibrações anormais', 'OK_ATENCAO_NA', NULL, false, false),
    (6, 'Conexões elétricas, contatora e capacitor: aperto e estado', 'OK_ATENCAO_NA', NULL, false, false),
    (7, 'Carga de fluido refrigerante e verificação de vazamentos', 'OK_ATENCAO_NA', NULL, false, false),
    (8, 'Pressão de sucção', 'MEDICAO', 'psi', false, false),
    (9, 'Pressão de descarga', 'MEDICAO', 'psi', false, false),
    (10, 'Corrente do compressor', 'MEDICAO', 'A', false, false),
    (11, 'Corrente dos ventiladores', 'MEDICAO', 'A', false, false),
    (12, 'Estado do isolamento térmico das tubulações', 'OK_ATENCAO_NA', NULL, false, false),
    (13, 'Teste de funcionamento (liga/desliga, termostato e controle)', 'OK_ATENCAO_NA', NULL, false, false);

-- 1. O tipo de fábrica "Condensadora" na empresa que ainda não tem nenhum tipo de condensadora
INSERT INTO "tipos_equipamento_custom" ("id", "empresa_id", "nome", "chave_enum", "ativo", "criado_em")
SELECT gen_random_uuid()::text, e."id", 'Condensadora', 'CONDENSADORA', true, now()
FROM "empresas" e
WHERE NOT EXISTS (
  SELECT 1 FROM "tipos_equipamento_custom" t
  WHERE t."empresa_id" = e."id"
    AND (t."chave_enum" = 'CONDENSADORA' OR regexp_replace(lower(t."nome"), '[^[:alnum:]]', '', 'g') = 'condensadora')
);

-- 2. Os itens de fábrica em todo tipo de condensadora ainda sem nenhum item
INSERT INTO "checklist_tipo_itens" ("id", "empresa_id", "tipo_equipamento_id", "texto", "tipo_resposta", "unidade", "pedir_foto", "pedir_observacao", "ordem", "ativo", "criado_em", "atualizado_em")
SELECT gen_random_uuid()::text, t."empresa_id", t."id", i."texto", i."tipo_resposta"::"TipoRespostaChecklist", i."unidade", i."pedir_foto", i."pedir_observacao", i."ordem", true, now(), now()
FROM "tipos_equipamento_custom" t
CROSS JOIN "_itens_condensadora" i
WHERE (t."chave_enum" = 'CONDENSADORA' OR (t."chave_enum" IS NULL AND regexp_replace(lower(t."nome"), '[^[:alnum:]]', '', 'g') = 'condensadora'))
  AND NOT EXISTS (SELECT 1 FROM "checklist_tipo_itens" x WHERE x."tipo_equipamento_id" = t."id");

COMMIT;
