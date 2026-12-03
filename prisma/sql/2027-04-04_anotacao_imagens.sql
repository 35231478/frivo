-- Anotações 02/12 (5) — ANOTAÇÕES INTERNAS: imagem anexada à anotação (botão "Anexar imagem" ou Ctrl+V no balão),
-- além do print automático. Ferramenta de construção do dono do Frivo (SUPER_ADMIN); nenhum cliente vê.
--
--   Tabela NOVA: "anotacao_imagens" (nasce vazia). Até 4 imagens por anotação (a regra mora no código).
--   O arquivo segue lib/arquivos: com o armazenamento ligado, "conteudo" fica vazio e "chave_arquivo" aponta para o
--   arquivo privado fora do banco; desligado (ou se falhar), o data URL reduzido fica em "conteudo" e a linha fica
--   "arquivo_pendente" = true, como os anexos da OS.
--   Apagar a anotação apaga as imagens dela (ON DELETE CASCADE).
--
-- ADITIVO e IDEMPOTENTE (pode rodar mais de uma vez): CREATE TABLE/INDEX IF NOT EXISTS e a chave estrangeira só se
-- ainda não existe. Nenhuma tabela existente muda, nenhum UPDATE, nenhum enum, nenhum perfil.
-- Não usa `prisma migrate`.
--
-- Rodar ANTES do merge, no banco da DATABASE_URL de produção (Neon):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-04_anotacao_imagens.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "anotacao_imagens" (
    "id" TEXT NOT NULL,
    "anotacao_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "largura" INTEGER,
    "altura" INTEGER,
    "conteudo" TEXT NOT NULL DEFAULT '',
    "chave_arquivo" TEXT,
    "sha256" TEXT,
    "arquivo_pendente" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "anotacao_imagens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "anotacao_imagens_anotacao_id_criado_em_idx" ON "anotacao_imagens"("anotacao_id", "criado_em");
CREATE INDEX IF NOT EXISTS "anotacao_imagens_empresa_id_idx" ON "anotacao_imagens"("empresa_id");
CREATE INDEX IF NOT EXISTS "anotacao_imagens_chave_arquivo_idx" ON "anotacao_imagens"("chave_arquivo");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'anotacao_imagens_anotacao_id_fkey' AND conrelid = to_regclass('"anotacao_imagens"')
  ) THEN
    ALTER TABLE "anotacao_imagens" ADD CONSTRAINT "anotacao_imagens_anotacao_id_fkey"
      FOREIGN KEY ("anotacao_id") REFERENCES "anotacoes_internas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

COMMIT;
