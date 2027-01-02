-- Retorno do orçamento enviado: quando falar de novo com o cliente, e uma anotação curta.
--   orcamentos.retorno_em: o dia do próximo retorno. Preenchido no envio, pelo prazo do lembrete que já existe.
--   orcamentos.retorno_nota: a anotação de quem vai retornar. Uso interno: não sai no documento nem no link.
-- Só acréscimo, sem preencher nada: o orçamento já enviado fica sem data até alguém informar ou enviar de novo.
-- Pode rodar mais de uma vez.
BEGIN;

ALTER TABLE "orcamentos"
    ADD COLUMN IF NOT EXISTS "retorno_em" DATE,
    ADD COLUMN IF NOT EXISTS "retorno_nota" TEXT;

CREATE INDEX IF NOT EXISTS "orcamentos_empresa_id_retorno_em_idx" ON "orcamentos" ("empresa_id", "retorno_em");

COMMIT;
