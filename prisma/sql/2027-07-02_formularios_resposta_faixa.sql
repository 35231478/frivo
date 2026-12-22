-- Formulários, modelo único: a medição guarda a unidade e a faixa do momento da resposta, como o checklist de hoje
-- (checklist_respostas.unidade / faixa_min / faixa_max). Só cria colunas; idempotente.
ALTER TABLE "formulario_respostas" ADD COLUMN IF NOT EXISTS "unidade" TEXT;
ALTER TABLE "formulario_respostas" ADD COLUMN IF NOT EXISTS "faixa_min" DECIMAL(12, 3);
ALTER TABLE "formulario_respostas" ADD COLUMN IF NOT EXISTS "faixa_max" DECIMAL(12, 3);
