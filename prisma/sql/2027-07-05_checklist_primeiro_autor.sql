-- Aba Formulários da OS: quem respondeu primeiro o item do checklist, quando outra pessoa corrige a resposta depois.
-- Vazio = quem respondeu é o de respondido_por_id. Só cria a coluna, sem preencher nada; idempotente.
ALTER TABLE "checklist_respostas" ADD COLUMN IF NOT EXISTS "primeiro_por_id" TEXT;
