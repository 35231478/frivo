-- OS DO QUE JÁ FOI FEITO: a OS aberta depois do serviço, com quem registrou e quando.
-- Aditivo e idempotente: pode rodar mais de uma vez sem mudar nada. Aplicar ANTES de publicar o código.
--
--  os_registros_depois: uma linha por OS registrada depois. `chave` é do aparelho: o mesmo registro confirmado duas
--  vezes (toque repetido, resposta perdida na rede, envio guardado sem internet) não cria duas OS.
--
-- Nenhuma tabela que já existe muda. Nada é apagado. As OS de antes seguem sem a marca.

CREATE TABLE IF NOT EXISTS "os_registros_depois" (
  "id"               TEXT NOT NULL,
  "empresa_id"       TEXT NOT NULL,
  "ordem_servico_id" TEXT NOT NULL,
  "chave"            TEXT NOT NULL,
  "usuario_id"       TEXT,
  "registrado_em"    TIMESTAMP(3) NOT NULL,
  "criado_em"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "os_registros_depois_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "os_registros_depois_ordem_servico_id_key" ON "os_registros_depois" ("ordem_servico_id");
CREATE UNIQUE INDEX IF NOT EXISTS "os_registros_depois_empresa_id_chave_key" ON "os_registros_depois" ("empresa_id", "chave");

-- As chaves estrangeiras: a guarda olha a TABELA (conrelid), porque nome de constraint não é único no banco
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_registros_depois_empresa_id_fkey' AND conrelid = '"os_registros_depois"'::regclass) THEN
    ALTER TABLE "os_registros_depois" ADD CONSTRAINT "os_registros_depois_empresa_id_fkey"
      FOREIGN KEY ("empresa_id") REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_registros_depois_ordem_servico_id_fkey' AND conrelid = '"os_registros_depois"'::regclass) THEN
    ALTER TABLE "os_registros_depois" ADD CONSTRAINT "os_registros_depois_ordem_servico_id_fkey"
      FOREIGN KEY ("ordem_servico_id") REFERENCES "ordens_servico" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'os_registros_depois_usuario_id_fkey' AND conrelid = '"os_registros_depois"'::regclass) THEN
    ALTER TABLE "os_registros_depois" ADD CONSTRAINT "os_registros_depois_usuario_id_fkey"
      FOREIGN KEY ("usuario_id") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
