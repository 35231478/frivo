-- LEVA DE CAMPO 05/12 (T2): fotos, checklist e abas por tipo de OS no app do técnico.
--
--   1. "tipos_os" (tabela existente) ganha três colunas, com padrão que mantém o comportamento de hoje:
--      - "etapas_equipamento": as abas do equipamento no app. 'ANTES_DEPOIS' = Antes / Checklist / Depois (o de hoje);
--        'FOTOS' = Fotos / Checklist (vistoria). TEXTO validado no código (lib/os/perfil-tipo-os.ts), não enum.
--      - "aba_materiais": a aba Materiais da OS no app (true = como hoje; a vistoria desliga).
--      - "checklist_geral": sem modelo de checklist próprio, o tipo usa o checklist GERAL do tipo de equipamento
--        (true = como hoje). Desligado, o tipo de OS sem modelo próprio abre SEM checklist.
--      Os tipos que já existem ficam com os padrões (nada muda para eles até o escritório mexer no cadastro).
--   2. "checklist_tipo_itens"."formato_resposta" (nula): 'TEXTO_LONGO' = o item é respondido com um texto longo.
--      Nula = vale o "tipo_resposta" de sempre (o enum não muda).
--   3. "atividade_checklist_modelos"."sem_checklist": a atividade CONGELOU "sem checklist" para aquele tipo de
--      equipamento (o tipo de OS não usa o checklist geral). false = como hoje (o modelo ou o geral).
--   4. "os_anexos" (fotos da OS): "origem" ('GALERIA' = escolhida da galeria do celular; nula = câmera ou escritório)
--      e "tirada_em" (data/hora original da foto da galeria: EXIF, senão a data do arquivo).
--   5. "configuracoes"."app_fotos_gerais_limite": quantas fotos GERAIS da OS (sem equipamento) o app do técnico envia
--      por OS. Padrão 60, por empresa (Equipes › App do colaborador). As fotos do equipamento não contam.
--
--   A assinatura do colaborador ("Minha assinatura" no Perfil do app) NÃO está aqui: usa o que o SQL
--   2027-04-12_tecnico_assinatura.sql já criou (tecnicos.assinatura_url/assinatura_chave e o histórico tecnico_assinaturas).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez). Nenhum UPDATE, nenhum DELETE, nenhum enum novo ou alterado.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-10_app_fotos_checklist_abas.sql

BEGIN;

ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "etapas_equipamento" TEXT NOT NULL DEFAULT 'ANTES_DEPOIS';
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "aba_materiais" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "checklist_geral" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "checklist_tipo_itens" ADD COLUMN IF NOT EXISTS "formato_resposta" TEXT;

ALTER TABLE "atividade_checklist_modelos" ADD COLUMN IF NOT EXISTS "sem_checklist" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "origem" TEXT;
ALTER TABLE "os_anexos" ADD COLUMN IF NOT EXISTS "tirada_em" TIMESTAMP(3);

ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_fotos_gerais_limite" INTEGER NOT NULL DEFAULT 60;

COMMIT;
