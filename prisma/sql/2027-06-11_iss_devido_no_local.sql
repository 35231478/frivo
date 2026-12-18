-- 17/12, item 2: município de incidência do ISS explícito na NFS-e.
-- Padrão: ISS devido no município do prestador (LC 116, art. 3º). Exceção marcada na cidade (ISS por município) ou no
-- serviço: devido no local da prestação. Só aditivo: duas colunas com padrão false (ninguém fica marcado).
ALTER TABLE "iss_municipios" ADD COLUMN IF NOT EXISTS "iss_devido_no_local" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "servicos" ADD COLUMN IF NOT EXISTS "iss_devido_no_local" BOOLEAN NOT NULL DEFAULT false;
