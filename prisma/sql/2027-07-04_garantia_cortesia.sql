-- Lote 8 (decisões do Edione): garantia por CORTESIA fora do prazo, com motivo e permissão própria.
-- Aditivo e idempotente: só cria a coluna e só ACRESCENTA a chave da permissão onde ela falta.
-- 1) O motivo da garantia por cortesia (vazio = garantia no prazo)
ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "garantia_cortesia_motivo" TEXT;
-- 2) "Ordens de serviço › Dar garantia fora do prazo" (ordens.garantiaCortesia) nos perfis Administrador e Supervisor
--    já gravados. O administrador master (role ADMIN) já pode sem isso; os outros perfis o dono liga na tela.
--    Não mexe em perfil de outro tipo nem em permissão já gravada (true ou false).
UPDATE "perfis_acesso"
SET "permissoes" = jsonb_set("permissoes"::jsonb, '{ordens,garantiaCortesia}', 'true'::jsonb, true)
WHERE "tipo" IN ('ADMINISTRADOR', 'SUPERVISOR')
  AND jsonb_typeof("permissoes"::jsonb) = 'object'
  AND jsonb_typeof("permissoes"::jsonb -> 'ordens') = 'object'
  AND NOT (("permissoes"::jsonb -> 'ordens') ? 'garantiaCortesia');
-- Conferir:
-- SELECT nome, tipo, permissoes->'ordens'->'garantiaCortesia' FROM perfis_acesso ORDER BY tipo, nome;
