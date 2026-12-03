-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL — "Mostrar materiais ao cliente" LIGADO por padrão nos orçamentos novos das empresas que já existem
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mexe em DADO (a configuração de cada empresa), então
-- quem decide rodar é o responsável, depois de olhar a prévia abaixo.
--
-- Contexto (anotações de 01/12, item A7: "quero por padrão esse botão ativo", na tela do orçamento): o único alternador
-- daquela tela é "Mostrar materiais ao cliente" (Documento do cliente). O código já nasce LIGADO desde o "Orçamento E"
-- (prisma/sql/2027-02-06_produto_uso_material_peca.sql mudou o DEFAULT da coluna para true), mas as empresas que já
-- existiam ficaram com o valor antigo (false), porque o UPDATE daquele SQL ficou comentado à espera desta decisão.
-- Resultado: todo orçamento novo dessas empresas nasce com o botão desligado.
--
-- O que faz: liga o padrão da empresa (Configurações › Orçamentos › "Mostrar materiais ao cliente"). Vale para os
-- orçamentos criados DEPOIS; não mexe em orçamento nenhum que já existe (cada um guarda a sua opção). A empresa que
-- quiser desligado continua podendo desligar na mesma tela. Idempotente: rodar de novo não acha mais nada.
--
-- Alternativa sem SQL: o dono liga em Configurações › Orçamentos (um clique por empresa).
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA (só leitura): as empresas que hoje nascem com o botão desligado
SELECT e."nome" AS empresa, c."orcamento_mostrar_materiais" AS padrao_hoje
FROM "configuracoes" c
JOIN "empresas" e ON e."id" = c."empresa_id"
WHERE c."orcamento_mostrar_materiais" = false
ORDER BY e."nome";

BEGIN;
UPDATE "configuracoes" SET "orcamento_mostrar_materiais" = true WHERE "orcamento_mostrar_materiais" = false;
COMMIT;
