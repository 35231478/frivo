-- Cadastro único: quem está como Cliente mas parece só Fornecedor.
-- SÓ LEITURA (SELECT). Não altera nada. Não foi rodado em produção: quem roda é o Edione.
-- Troque :empresa pelo id da empresa (ou tire o filtro para ver todas).
--
-- "Parece só fornecedor": o cadastro tem a etiqueta Cliente, mas nunca teve OS, orçamento, contrato nem conta a
-- receber, e tem movimento de fornecedor (conta a pagar, compra, nota) no fornecedor ligado ou num fornecedor com o
-- mesmo CPF/CNPJ.

WITH cli AS (
  SELECT c.id, c.empresa_id, c.nome, c.cpf_cnpj,
         regexp_replace(coalesce(c.cpf_cnpj, ''), '\D', '', 'g') AS doc
    FROM clientes c
   WHERE c.ativo AND c.perfil_cliente
     AND c.empresa_id = :'empresa'
),
forn AS (
  -- o fornecedor ligado ao cliente, ou um fornecedor da mesma empresa com o mesmo documento
  SELECT cli.id AS cliente_id, f.id AS fornecedor_id, (f.cliente_id = cli.id) AS ligado
    FROM cli
    JOIN fornecedores f ON f.empresa_id = cli.empresa_id
     AND (f.cliente_id = cli.id
          OR (cli.doc <> '' AND regexp_replace(coalesce(f.documento, ''), '\D', '', 'g') = cli.doc))
),
lado_cliente AS (
  SELECT cli.id,
         (SELECT count(*) FROM ordens_servico o WHERE o.cliente_id = cli.id) AS os,
         (SELECT count(*) FROM orcamentos o WHERE o.cliente_id = cli.id) AS orcamentos,
         (SELECT count(*) FROM contratos k WHERE k.cliente_id = cli.id) AS contratos,
         (SELECT count(*) FROM contas_receber r WHERE r.cliente_id = cli.id) AS contas_receber
    FROM cli
),
lado_fornecedor AS (
  SELECT forn.cliente_id AS id,
         bool_or(forn.ligado) AS fornecedor_ligado,
         count(DISTINCT forn.fornecedor_id) AS fornecedores,
         (SELECT count(*) FROM contas_pagar p WHERE p.fornecedor_id = ANY (array_agg(forn.fornecedor_id))) AS contas_pagar,
         (SELECT count(*) FROM notas_compra n WHERE n.fornecedor_id = ANY (array_agg(forn.fornecedor_id))) AS notas_compra,
         (SELECT count(*) FROM pedidos_compra_interno pc WHERE pc.fornecedor_id = ANY (array_agg(forn.fornecedor_id))) AS pedidos_compra
    FROM forn
   GROUP BY forn.cliente_id
)
SELECT cli.empresa_id, cli.id AS cliente_id, cli.nome, cli.cpf_cnpj,
       lf.fornecedor_ligado, lf.fornecedores,
       lc.os, lc.orcamentos, lc.contratos, lc.contas_receber,
       lf.contas_pagar, lf.notas_compra, lf.pedidos_compra
  FROM cli
  JOIN lado_cliente lc ON lc.id = cli.id
  JOIN lado_fornecedor lf ON lf.id = cli.id
 WHERE lc.os = 0 AND lc.orcamentos = 0 AND lc.contratos = 0 AND lc.contas_receber = 0
   AND (lf.contas_pagar + lf.notas_compra + lf.pedidos_compra) > 0
 ORDER BY cli.empresa_id, cli.nome;
