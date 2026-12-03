-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- OPCIONAL — itens importados com o cliente no nome viram "Disponível para: só a tabela X"
--
-- Não faz parte do deploy e não está em prisma/sql de propósito: mexe em DADO (o cadastro de serviços e produtos), então
-- quem decide rodar é o dono, depois de olhar as prévias abaixo. NÃO RODAR sem a aprovação dele.
-- Pré-requisito: o SQL de deploy prisma/sql/2027-04-06_item_exclusivo_tabela_preco.sql (cria a coluna).
--
-- Contexto (anotações 03/12, Orçamento e tabelas de preço): na importação vieram serviços e produtos que são PREÇO DE
-- CONTRATO de um cliente, com o cliente no nome/código (sufixos SECULT/-SEC, SSP, HPM; ex.: PREV-12HW-SEC,
-- TROC-COMPRESSOR-13A18-SSP, INST-9A24HW-HPM). Eles estavam soltos no catálogo geral, então apareciam na busca do
-- orçamento de QUALQUER cliente ("por que aqui ficou SECULT?").
--
-- O que faz: preenche "Disponível para" (servicos/produtos."tabela_exclusiva_id") com a tabela do cliente:
--   grupo SECULT → tabela "Preços SECULT"        (serviço: código termina em -SEC ou nome com a palavra SECULT;
--                                                  produto: nome com SECULT ou código de origem SECULT…/…-SEC)
--   grupo HPM    → tabela "Tabela de preços HPM" (código termina em -HPM ou nome com a palavra HPM)
--   grupo SSP    → tabela "Preços SSP"           (código termina em -SSP ou nome com a palavra SSP)
-- Depois disso o item só aparece nos seletores (orçamento, OS, contrato, medição) para os clientes daquela tabela.
--
-- Não muda preço, nome, código, orçamento, OS ou nota nenhuma; não cria nem apaga nada. Só marca item que AINDA NÃO
-- tem "Disponível para" (o que alguém já escolheu à mão fica). Idempotente: rodar de novo não acha mais nada.
--
-- SÓ MARCA SE A TABELA EXISTE (nome exato, uma só) E TEM CLIENTE LIGADO — senão o item sumiria para todo mundo:
--   • SECULT e HPM: as tabelas existem e cada uma tem o seu cliente.
--   • SSP: HOJE NÃO HÁ TABELA (o cliente SSP está sem tabela). Antes de rodar, se quiser os itens SSP exclusivos:
--     Configurações › Tabelas de preço › Nova tabela "Preços SSP" (tipo Contrato) e, na ficha do cliente SSP,
--     Tabela de preço = "Preços SSP". Sem isso, o grupo SSP marca 0 itens (a PRÉVIA 1 mostra) e eles continuam no
--     catálogo geral, como hoje. Dá para rodar este arquivo de novo depois: só os SSP serão marcados.
--
-- Desfazer (se precisar): no cadastro do item, "Disponível para" = Todos os clientes; ou, para um grupo inteiro,
--   UPDATE "servicos" SET "tabela_exclusiva_id" = NULL WHERE "empresa_id" = '…' AND "tabela_exclusiva_id" = '<id da tabela>';
--
-- SÓ UMA EMPRESA: a de id 'cmpod9ukd0000txjc8guqpuuf'. Todo comando abaixo (prévias e alteração) tem o filtro
-- "empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' (nos itens e nas tabelas); as outras empresas não são tocadas.
-- Rode primeiro a PRÉVIA 1 (quantos itens cada tabela recebe) e a PRÉVIA 2 (quais), confira, e só então o BEGIN.
-- ─────────────────────────────────────────────────────────────────────────────────────────────

-- PRÉVIA 1 (só leitura): por tabela — se ela existe, quantos clientes tem e quantos serviços/produtos o UPDATE marca
SELECT g."grupo",
       g."tabela",
       count(DISTINCT t."id") AS tabelas_com_esse_nome,
       (SELECT count(*) FROM "clientes" c JOIN "tabelas_preco" tc ON tc."id" = c."tabela_preco_id"
         WHERE c."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND tc."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND tc."nome" = g."tabela") AS clientes_ligados,
       (SELECT count(*) FROM "servicos" s
         WHERE s."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND s."tabela_exclusiva_id" IS NULL
           AND CASE g."grupo"
                 WHEN 'SECULT' THEN upper(coalesce(s."codigo", '')) ~ '-SEC$' OR upper(s."nome") ~ '\mSECULT\M'
                 WHEN 'HPM'    THEN upper(coalesce(s."codigo", '')) ~ '-HPM$' OR upper(s."nome") ~ '\mHPM\M'
                 WHEN 'SSP'    THEN upper(coalesce(s."codigo", '')) ~ '-SSP$' OR upper(s."nome") ~ '\mSSP\M'
               END) AS servicos_casam,
       (SELECT count(*) FROM "produtos" p
         WHERE p."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND p."tabela_exclusiva_id" IS NULL
           AND CASE g."grupo"
                 WHEN 'SECULT' THEN upper(p."nome") ~ '\mSECULT\M' OR upper(coalesce(p."codigo_origem", '')) ~ '(^SECULT|-SEC$)'
                 WHEN 'HPM'    THEN upper(p."nome") ~ '\mHPM\M' OR upper(coalesce(p."codigo_origem", '')) ~ '-HPM$'
                 WHEN 'SSP'    THEN upper(p."nome") ~ '\mSSP\M' OR upper(coalesce(p."codigo_origem", '')) ~ '-SSP$'
               END) AS produtos_casam,
       CASE WHEN count(DISTINCT t."id") = 1
             AND EXISTS (SELECT 1 FROM "clientes" c WHERE c."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND c."tabela_preco_id" = min(t."id"))
            THEN 'vai marcar' ELSE 'NÃO marca (tabela ausente, repetida ou sem cliente)' END AS situacao
FROM (VALUES ('SECULT', 'Preços SECULT'), ('HPM', 'Tabela de preços HPM'), ('SSP', 'Preços SSP')) AS g("grupo", "tabela")
LEFT JOIN "tabelas_preco" t ON t."nome" = g."tabela" AND t."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf'
GROUP BY g."grupo", g."tabela"
ORDER BY g."grupo";

-- PRÉVIA 2 (só leitura): a lista do que casa em cada grupo (código e nome), para conferir item a item
SELECT 'servico' AS tipo, s."codigo"::text AS codigo, s."nome", s."ativo",
       CASE WHEN upper(coalesce(s."codigo", '')) ~ '-SEC$' OR upper(s."nome") ~ '\mSECULT\M' THEN 'SECULT'
            WHEN upper(coalesce(s."codigo", '')) ~ '-HPM$' OR upper(s."nome") ~ '\mHPM\M' THEN 'HPM'
            WHEN upper(coalesce(s."codigo", '')) ~ '-SSP$' OR upper(s."nome") ~ '\mSSP\M' THEN 'SSP' END AS grupo
FROM "servicos" s
WHERE s."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND s."tabela_exclusiva_id" IS NULL
  AND (upper(coalesce(s."codigo", '')) ~ '-(SEC|HPM|SSP)$' OR upper(s."nome") ~ '\m(SECULT|HPM|SSP)\M')
UNION ALL
SELECT 'produto', p."codigo"::text, p."nome", p."ativo",
       CASE WHEN upper(p."nome") ~ '\mSECULT\M' OR upper(coalesce(p."codigo_origem", '')) ~ '(^SECULT|-SEC$)' THEN 'SECULT'
            WHEN upper(p."nome") ~ '\mHPM\M' OR upper(coalesce(p."codigo_origem", '')) ~ '-HPM$' THEN 'HPM'
            WHEN upper(p."nome") ~ '\mSSP\M' OR upper(coalesce(p."codigo_origem", '')) ~ '-SSP$' THEN 'SSP' END
FROM "produtos" p
WHERE p."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND p."tabela_exclusiva_id" IS NULL
  AND (upper(p."nome") ~ '\m(SECULT|HPM|SSP)\M' OR upper(coalesce(p."codigo_origem", '')) ~ '(^SECULT|-(SEC|HPM|SSP)$)')
ORDER BY 5, 1, 3;

BEGIN;

UPDATE "servicos" s SET "tabela_exclusiva_id" = g."tabela_id"
FROM (
  SELECT min(t."id") AS "tabela_id", t."nome"
  FROM "tabelas_preco" t
  WHERE t."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND t."nome" IN ('Preços SECULT', 'Tabela de preços HPM', 'Preços SSP')
  GROUP BY t."nome"
  HAVING count(*) = 1
     AND EXISTS (SELECT 1 FROM "clientes" c WHERE c."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND c."tabela_preco_id" = min(t."id"))
) g
WHERE s."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND s."tabela_exclusiva_id" IS NULL
  AND CASE g."nome"
        WHEN 'Preços SECULT'        THEN upper(coalesce(s."codigo", '')) ~ '-SEC$' OR upper(s."nome") ~ '\mSECULT\M'
        WHEN 'Tabela de preços HPM' THEN upper(coalesce(s."codigo", '')) ~ '-HPM$' OR upper(s."nome") ~ '\mHPM\M'
        WHEN 'Preços SSP'           THEN upper(coalesce(s."codigo", '')) ~ '-SSP$' OR upper(s."nome") ~ '\mSSP\M'
      END;

UPDATE "produtos" p SET "tabela_exclusiva_id" = g."tabela_id"
FROM (
  SELECT min(t."id") AS "tabela_id", t."nome"
  FROM "tabelas_preco" t
  WHERE t."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND t."nome" IN ('Preços SECULT', 'Tabela de preços HPM', 'Preços SSP')
  GROUP BY t."nome"
  HAVING count(*) = 1
     AND EXISTS (SELECT 1 FROM "clientes" c WHERE c."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND c."tabela_preco_id" = min(t."id"))
) g
WHERE p."empresa_id" = 'cmpod9ukd0000txjc8guqpuuf' AND p."tabela_exclusiva_id" IS NULL
  AND CASE g."nome"
        WHEN 'Preços SECULT'        THEN upper(p."nome") ~ '\mSECULT\M' OR upper(coalesce(p."codigo_origem", '')) ~ '(^SECULT|-SEC$)'
        WHEN 'Tabela de preços HPM' THEN upper(p."nome") ~ '\mHPM\M' OR upper(coalesce(p."codigo_origem", '')) ~ '-HPM$'
        WHEN 'Preços SSP'           THEN upper(p."nome") ~ '\mSSP\M' OR upper(coalesce(p."codigo_origem", '')) ~ '-SSP$'
      END;

COMMIT;
