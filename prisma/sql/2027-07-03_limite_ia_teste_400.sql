-- Frivo IA no teste grátis: 400 pedidos (decisão do Edione, 22/12).
--
-- O limite conta só os pedidos feitos pela pessoa; o resumo automático da OS e os outros usos que a IA faz sozinha
-- não contam (lib/assinatura/regras.ts, IA_AUTOMATICA_NO_TESTE). O valor continua editável no painel do dono do Frivo
-- (Admin › Assinaturas › Planos).
--
-- Só preenche o limite do plano Completo enquanto ele estiver vazio (ilimitado, como o SQL da assinatura deixou).
-- Um valor que o dono já tenha salvo no painel não é trocado. Não cria, apaga nem renomeia nada; pode rodar de novo.
-- Depende de prisma/sql/2027-07-01_assinatura_frivo_asaas.sql (a tabela planos_frivo); sem ela, não faz nada.

BEGIN;

DO $$
BEGIN
  IF to_regclass('planos_frivo') IS NOT NULL THEN
    UPDATE "planos_frivo"
       SET "limite_ia_teste" = 400, "atualizado_em" = CURRENT_TIMESTAMP
     WHERE "id" = 'plano_frivo_completo' AND "limite_ia_teste" IS NULL;
  END IF;
END $$;

COMMIT;
