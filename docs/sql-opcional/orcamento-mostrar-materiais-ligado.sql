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
--
-- SÓ UMA EMPRESA: aprovado pelo dono (03/12) apenas para a empresa de id 'cmpod9ukd0000txjc8guqpuuf'. Todo comando
-- abaixo (prévias e alteração) tem o filtro "empresa_id = 'cmpod9ukd0000txjc8guqpuuf'"; as outras empresas não são
-- tocadas. Rode primeiro a PRÉVIA 1 (quantas linhas o UPDATE atinge) e confira antes do BEGIN.
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA 1 (só leitura): quantas linhas o UPDATE atinge, só na empresa aprovada (1 = vai ligar, 0 = já está ligado)
SELECT 'configuracoes: "Mostrar materiais ao cliente" ligado por padrão (UPDATE)' AS passo, count(*) AS linhas
FROM "configuracoes" c
WHERE c."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND c."orcamento_mostrar_materiais" = false;

-- PRÉVIA 2 (só leitura): a empresa e o padrão de hoje
SELECT e."nome" AS empresa, c."orcamento_mostrar_materiais" AS padrao_hoje
FROM "configuracoes" c
JOIN "empresas" e ON e."id" = c."empresa_id"
WHERE c."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf';

BEGIN;
UPDATE "configuracoes" SET "orcamento_mostrar_materiais" = true
WHERE "empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
  AND "orcamento_mostrar_materiais" = false;
COMMIT;
