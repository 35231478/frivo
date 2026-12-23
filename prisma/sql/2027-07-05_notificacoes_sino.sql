-- Sino com um aviso por acontecimento e Central de notificações (comparação com o Field, linhas 15 a 19).
--
-- Usa o registro de avisos que já existe (push_envios: uma linha por pessoa e acontecimento, sem repetir).
-- Só aditivo e idempotente: três colunas novas e um índice. Não altera nem apaga linha existente; pode rodar de novo.
--
--  - corpo: o texto do aviso. As linhas de antes ficam sem texto e entram na lista como já lidas.
--  - lido_em: quando a pessoa leu (vazio = não lido).
--  - favorito: a estrela (vazio = sem estrela).
--
-- Sem este SQL, os avisos continuam saindo como hoje e o sino mostra só a aba Pendências.

BEGIN;

ALTER TABLE "push_envios" ADD COLUMN IF NOT EXISTS "corpo" TEXT;
ALTER TABLE "push_envios" ADD COLUMN IF NOT EXISTS "lido_em" TIMESTAMP(3);
ALTER TABLE "push_envios" ADD COLUMN IF NOT EXISTS "favorito" BOOLEAN;

CREATE INDEX IF NOT EXISTS "push_envios_usuario_id_criado_em_idx" ON "push_envios"("usuario_id", "criado_em");

COMMIT;
