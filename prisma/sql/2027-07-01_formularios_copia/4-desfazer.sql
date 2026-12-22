-- Formulários, modelo único: cópia dos dados para as tabelas novas. Arquivo 4 de 4.
--   1-antes.sql     só leitura: quantos registros e quais serão copiados, e a contagem das tabelas antigas
--   2-copia.sql     COPIA OS DADOS (só INSERT nas tabelas novas). Só roda com o OK do Edione, vendo o 1-antes.
--   3-depois.sql    só leitura: confere a cópia (nada falta, tabelas antigas iguais, nada entre empresas)
--   4-desfazer.sql  o caminho de volta: apaga só o que foi copiado; as tabelas antigas não são tocadas
-- Pré-requisito: prisma/sql/2027-06-28_formularios_modelo_unico.sql (tabelas novas), já aplicado.
-- O código funciona antes e depois: sem a cópia, tudo lê e grava como hoje; com ela, o formulário configurável
-- passa a ser lido do modelo novo (lib/formularios/modelo-novo.ts) e cada gravação é espelhada nele.
--
-- O CAMINHO DE VOLTA. Também só com o OK do Edione. Apaga só o que veio da cópia (e o espelho que o código gravou
-- depois dela); as tabelas antigas não são tocadas e continuam completas, porque o código segue gravando nelas.
-- Depois de rodar, o app volta a ler as tabelas antigas sozinho (sem vínculo no modelo novo, a cópia conta como
-- não feita). Para refazer a cópia, basta rodar o 2-copia.sql de novo.

BEGIN;
DELETE FROM "formulario_preenchimentos" WHERE "origem_legado" IS NOT NULL;   -- as respostas saem em cascata
DELETE FROM "formulario_vinculos";                                            -- só a cópia e o espelho gravam aqui
DELETE FROM "formulario_templates" WHERE "origem_legado" IS NOT NULL;        -- perguntas e condições em cascata
COMMIT;

-- Conferência do desfazer (todas as colunas têm de ser 0)
SELECT
  (SELECT count(*) FROM "formulario_templates" WHERE "origem_legado" IS NOT NULL) AS "formularios_copiados",
  (SELECT count(*) FROM "formulario_campos" WHERE "origem_legado" IS NOT NULL) AS "perguntas_copiadas",
  (SELECT count(*) FROM "formulario_vinculos") AS "vinculos",
  (SELECT count(*) FROM "formulario_preenchimentos" WHERE "origem_legado" IS NOT NULL) AS "preenchimentos_copiados",
  (SELECT count(*) FROM "formulario_respostas" WHERE "origem_legado" IS NOT NULL) AS "respostas_copiadas";
