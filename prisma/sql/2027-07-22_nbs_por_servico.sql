-- NBS (Nomenclatura Brasileira de Serviços) na NFS-e: o código de cada serviço, o padrão por item da lista de serviços
-- (LC 116) e o código que foi em cada nota.
-- Só aditivo e idempotente: UMA tabela nova e DUAS colunas novas (vazias). Nenhum dado existente muda.
-- Aplicar ANTES de publicar o código.
--
-- Regras (lib/nfse/nbs.ts):
--  - 9 dígitos, sem pontos, da tabela oficial (Anexo B da NFS-e Nacional);
--  - servicos.codigo_nbs vazio = o padrão do item da LC 116 do serviço (nbs_itens); sem padrão, o serviço está sem NBS;
--  - nada é preenchido por este arquivo: cada código é escolhido e confirmado por uma pessoa.

BEGIN;

ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "codigo_nbs" VARCHAR(9);
ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "codigo_nbs" VARCHAR(9);

CREATE TABLE IF NOT EXISTS "nbs_itens" (
  "id"                TEXT NOT NULL,
  "empresa_id"        TEXT NOT NULL,
  "codigo_lc116"      VARCHAR(5) NOT NULL,
  "codigo_nbs"        VARCHAR(9) NOT NULL,
  "confirmado_por_id" TEXT,
  "confirmado_em"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "nbs_itens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "nbs_itens_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "nbs_itens_empresa_id_codigo_lc116_key" ON "nbs_itens"("empresa_id", "codigo_lc116");

COMMIT;

-- Conferência (só leitura): a tabela existe e está vazia.
-- SELECT count(*) FROM "nbs_itens";
