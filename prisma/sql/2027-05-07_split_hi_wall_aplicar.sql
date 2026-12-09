-- P-16 (aprovada pelo Edione em 08/12): UM TIPO SÓ, "Split Hi-Wall (parede)", NO LUGAR DE "Split" E "Split Hi-Wall".
-- MOVE OS EQUIPAMENTOS DE UMA EMPRESA. Dado existente: NÃO RODA SOZINHO e não faz parte das migrações.
--
-- Roda à mão, UMA EMPRESA POR VEZ, só depois de o Edione ver o número no 2027-05-07_split_hi_wall_conferir.sql:
--   1. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-07_split_hi_wall_conferir.sql        (antes)
--      anote o "empresa_id" e o "equipamentos_a_mover" da empresa na consulta 2
--   2. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v empresa_id=<o id da empresa> -f prisma/sql/2027-05-07_split_hi_wall_aplicar.sql
--      (o "UPDATE n" logo depois de "equipamentos movidos:" é o número de equipamentos: o mesmo da consulta 2)
--   3. psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-07_split_hi_wall_conferir.sql        (depois:
--      a empresa não aparece mais; na consulta 1 de antes, o destino fica com os equipamentos das origens)
-- Sem "-v empresa_id=...", o psql para no primeiro comando e nada é gravado. Melhor rodar sem OS em andamento nesses
-- equipamentos (coluna "atividades_em_andamento" da consulta 1): a que estiver em andamento continua, e as respostas
-- já dadas ficam.
--
-- Os tipos (os mesmos do conferir):
--   - DESTINO: o tipo de fábrica (chave_enum = 'AR_CONDICIONADO_SPLIT'). Se a empresa não tiver, é criado com o nome
--     "Split Hi-Wall (parede)". O nome que a empresa deu ao destino não muda.
--   - ORIGEM: tipo personalizado (sem chave_enum) com o nome "Split", "Split Hi-Wall", "Split Hi-Wall (parede)",
--     "Split parede", "Ar-cond. Split" ou "Ar condicionado Split" (sem olhar maiúsculas, espaços e pontuação), ativo
--     ou com equipamento.
--
-- O que faz, dentro de uma transação (tudo ou nada), só na empresa indicada:
--   1. CHECKLIST, se o destino não tem nenhum equipamento e alguma origem tem checklist: os itens e os modelos por tipo
--      de OS da origem com mais equipamentos passam para o destino (o mesmo item, com as respostas e fotos antigas
--      ligadas a ele); os itens e modelos que o destino tinha ficam INATIVOS (não são apagados). Senão, o checklist do
--      destino fica como está e o da origem fica no tipo antigo, inativo, com o histórico.
--   2. A escolha de checklist já congelada nas atividades (modelo por tipo de OS) é copiada para o destino.
--   3. Formulários ligados à origem (por tipo de OS) são copiados para o destino quando ele não tem um para aquele
--      tipo de OS. O da origem fica.
--   4. PMOC: o item do cronograma que vale para a origem passa a valer para o destino (as preventivas continuam a ser
--      geradas). Se o mesmo PMOC já tem um item ativo do destino para o mesmo tipo de OS, o da origem fica como está
--      (sem equipamento, deixa de gerar; o do destino já cobre).
--   5. Modelos de aparelho aprendidos no app ("este modelo é deste tipo") que apontam para a origem passam a apontar
--      para o destino.
--   6. Os EQUIPAMENTOS da origem passam para o destino (tipo_equipamento_id e o tipo base AR_CONDICIONADO_SPLIT).
--   7. O destino fica ativo; as origens ficam INATIVAS (não são apagadas: nome, histórico e itens antigos ficam).
-- Não mexe: faixas de capacidade das Configurações do app (o conferir mostra se há), histórico de correções do
-- cadastro, respostas de checklist, relatórios já enviados. Nenhum DELETE. Rodar de novo não muda nada.
-- Para desfazer: não há volta automática. Guarde a consulta 1 do conferir (com o id de cada tipo) antes de rodar.

BEGIN;

SELECT set_config('p16.empresa', :'empresa_id', true) AS empresa;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "empresas" WHERE "id" = current_setting('p16.empresa')) THEN
    RAISE EXCEPTION 'Empresa % não encontrada. Nada foi alterado.', current_setting('p16.empresa');
  END IF;
END $$;

CREATE TEMP TABLE "_p16_origem" ON COMMIT DROP AS
SELECT t."id", t."criado_em",
       (SELECT count(*) FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id") AS equip,
       (SELECT count(*) FROM "checklist_tipo_itens" i WHERE i."tipo_equipamento_id" = t."id" AND i."ativo") AS itens
  FROM "tipos_equipamento_custom" t
 WHERE t."empresa_id" = current_setting('p16.empresa') AND t."chave_enum" IS NULL
   AND regexp_replace(lower(t."nome"), '[^[:alnum:]]', '', 'g') IN ('split', 'splithiwall', 'splithiwallparede', 'splitparede', 'arcondsplit', 'arcondicionadosplit')
   AND (t."ativo" OR EXISTS (SELECT 1 FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id"));

-- O destino que falta (só se há origem)
INSERT INTO "tipos_equipamento_custom" ("id", "empresa_id", "nome", "chave_enum", "ativo", "criado_em")
SELECT gen_random_uuid()::text, current_setting('p16.empresa'), 'Split Hi-Wall (parede)', 'AR_CONDICIONADO_SPLIT', true, now()
 WHERE EXISTS (SELECT 1 FROM "_p16_origem")
   AND NOT EXISTS (SELECT 1 FROM "tipos_equipamento_custom" WHERE "empresa_id" = current_setting('p16.empresa') AND "chave_enum" = 'AR_CONDICIONADO_SPLIT');

CREATE TEMP TABLE "_p16_destino" ON COMMIT DROP AS
SELECT t."id", (SELECT count(*) FROM "equipamentos" q WHERE q."tipo_equipamento_id" = t."id") AS equip
  FROM "tipos_equipamento_custom" t
 WHERE t."empresa_id" = current_setting('p16.empresa') AND t."chave_enum" = 'AR_CONDICIONADO_SPLIT'
   AND EXISTS (SELECT 1 FROM "_p16_origem")
 ORDER BY t."ativo" DESC, t."criado_em", t."id"
 LIMIT 1;

-- A origem cujo checklist fica (só com o destino sem equipamento)
CREATE TEMP TABLE "_p16_fonte" ON COMMIT DROP AS
SELECT o."id" FROM "_p16_origem" o, "_p16_destino" d
 WHERE d.equip = 0 AND o.itens > 0
 ORDER BY o.equip DESC, o."criado_em", o."id"
 LIMIT 1;

-- 1. Checklist
UPDATE "checklist_tipo_itens" SET "ativo" = false, "atualizado_em" = now()
 WHERE "tipo_equipamento_id" IN (SELECT "id" FROM "_p16_destino") AND "ativo" AND EXISTS (SELECT 1 FROM "_p16_fonte");
UPDATE "checklist_modelos" SET "ativo" = false, "atualizado_em" = now()
 WHERE "tipo_equipamento_id" IN (SELECT "id" FROM "_p16_destino") AND "ativo" AND EXISTS (SELECT 1 FROM "_p16_fonte");
UPDATE "checklist_modelos" SET "tipo_equipamento_id" = (SELECT "id" FROM "_p16_destino"), "atualizado_em" = now()
 WHERE "tipo_equipamento_id" IN (SELECT "id" FROM "_p16_fonte");
UPDATE "checklist_tipo_itens" SET "tipo_equipamento_id" = (SELECT "id" FROM "_p16_destino"), "atualizado_em" = now()
 WHERE "tipo_equipamento_id" IN (SELECT "id" FROM "_p16_fonte");

-- 2. O checklist congelado nas atividades (o modelo da origem que não passou fica de fora: o destino congela o seu)
INSERT INTO "atividade_checklist_modelos" ("id", "empresa_id", "atividade_id", "tipo_equipamento_id", "modelo_id", "sem_checklist", "criado_em")
SELECT gen_random_uuid()::text, a."empresa_id", a."atividade_id", d."id", a."modelo_id", a."sem_checklist", a."criado_em"
  FROM "atividade_checklist_modelos" a, "_p16_destino" d
 WHERE a."tipo_equipamento_id" IN (SELECT "id" FROM "_p16_origem")
   AND (a."modelo_id" IS NULL OR a."tipo_equipamento_id" IN (SELECT "id" FROM "_p16_fonte"))
ON CONFLICT ("atividade_id", "tipo_equipamento_id") DO NOTHING;

-- 3. Formulários por tipo de OS
INSERT INTO "form_type_mappings" ("id", "empresa_id", "tipo_equipamento_id", "tipo_os_id", "formulario_template_id", "obrigatorio_concluir", "obrigatorio_impedimento", "criado_em", "atualizado_em")
SELECT DISTINCT ON (m."tipo_os_id") gen_random_uuid()::text, m."empresa_id", d."id", m."tipo_os_id", m."formulario_template_id",
       m."obrigatorio_concluir", m."obrigatorio_impedimento", now(), now()
  FROM "form_type_mappings" m, "_p16_destino" d
 WHERE m."tipo_equipamento_id" IN (SELECT "id" FROM "_p16_origem")
 ORDER BY m."tipo_os_id", (m."tipo_equipamento_id" IN (SELECT "id" FROM "_p16_fonte")) DESC, m."criado_em", m."id"
ON CONFLICT ("tipo_equipamento_id", "tipo_os_id") DO NOTHING;

-- 4. PMOC
UPDATE "pmoc_cronogramas" c SET "tipo_equipamento_id" = d."id", "atualizado_em" = now()
  FROM "_p16_destino" d
 WHERE c."tipo_equipamento_id" IN (SELECT "id" FROM "_p16_origem")
   AND NOT EXISTS (SELECT 1 FROM "pmoc_cronogramas" x
                    WHERE x."pmoc_id" = c."pmoc_id" AND x."tipo_os_id" = c."tipo_os_id" AND x."tipo_equipamento_id" = d."id" AND x."ativo");

-- 5. Modelos de aparelho aprendidos no app
UPDATE "tipos_equipamento_modelo" SET "tipo" = 'AR_CONDICIONADO_SPLIT', "atualizado_em" = now()
 WHERE "empresa_id" = current_setting('p16.empresa') AND "tipo" IN (SELECT 'custom:' || "id" FROM "_p16_origem");

-- 6. Equipamentos
\echo 'equipamentos movidos:'
UPDATE "equipamentos" q SET "tipo_equipamento_id" = d."id", "tipo" = 'AR_CONDICIONADO_SPLIT', "atualizado_em" = now()
  FROM "_p16_destino" d
 WHERE q."tipo_equipamento_id" IN (SELECT "id" FROM "_p16_origem");

-- 7. Destino ativo, origens inativas
UPDATE "tipos_equipamento_custom" SET "ativo" = true WHERE "id" IN (SELECT "id" FROM "_p16_destino") AND NOT "ativo";
UPDATE "tipos_equipamento_custom" SET "ativo" = false WHERE "id" IN (SELECT "id" FROM "_p16_origem") AND "ativo";

COMMIT;
