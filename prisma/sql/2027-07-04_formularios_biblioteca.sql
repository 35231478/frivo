-- Formulários, biblioteca de climatização: de que modelo o formulário foi importado (ex.: 'split/preventiva-mensal@1').
-- Só informa: a cópia não fica ligada ao modelo. Só cria a coluna, sem preencher nada; idempotente.
ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "origem_biblioteca" TEXT;
