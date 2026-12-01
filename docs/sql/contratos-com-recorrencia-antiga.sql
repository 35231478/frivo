-- SÓ LEITURA (não altera nada). Anotação do dono, 30/11: o contrato não gera mais OS periódica — ela vem do plano de
-- manutenção (PMOC). Esta consulta lista, por empresa, os contratos que tinham a recorrência de OS ligada (a do contrato
-- ou a de algum local), com quantas OS recorrentes futuras e ainda abertas eles já tinham gerado e se já existe plano
-- ligado. É a lista para criar os planos; nada foi migrado sozinho.

SELECT
  e."nome"                                                     AS empresa,
  c."numero"                                                   AS contrato,
  c."status"                                                   AS status,
  cl."nome"                                                    AS cliente,
  c."recorrencia"                                              AS recorrencia_do_contrato,
  c."frequencia_recorrencia"                                   AS frequencia,
  (SELECT count(*) FROM "contrato_recorrencia_local" r
     WHERE r."contrato_id" = c."id" AND r."ativa")             AS locais_com_recorrencia,
  (SELECT count(*) FROM "ordens_servico" o
     WHERE o."contrato_id" = c."id" AND o."origem" = 'RECORRENTE'
       AND o."status" NOT IN ('CONCLUIDA', 'CANCELADA')
       AND o."previsao_conclusao" >= now())                    AS os_futuras_abertas,
  (SELECT max(o."previsao_conclusao")::date FROM "ordens_servico" o
     WHERE o."contrato_id" = c."id" AND o."origem" = 'RECORRENTE') AS ultima_os_gerada_para,
  (SELECT count(*) FROM "pmocs" p
     WHERE p."contrato_id" = c."id" AND p."ativo")             AS planos_ligados
FROM "contratos" c
JOIN "empresas" e ON e."id" = c."empresa_id"
JOIN "clientes" cl ON cl."id" = c."cliente_id"
WHERE c."recorrencia" = true
   OR EXISTS (SELECT 1 FROM "contrato_recorrencia_local" r WHERE r."contrato_id" = c."id" AND r."ativa")
ORDER BY e."nome", (c."status" = 'ATIVO') DESC, c."numero";
