-- Equipe da preventiva (30/12): cada contrato ativo com a equipe dos planos de PMOC dele, para o Edione aprovar.
-- Nada é preenchido sozinho nos contratos que já existem. Este arquivo é só de PRÉVIA (somente leitura): nenhum deploy o
-- executa. Precisa do prisma/sql/2027-07-22_contrato_equipe_preventiva.sql já aplicado.
--
-- "sugestao" só aparece quando todos os planos ativos do contrato têm a mesma equipe ou o mesmo colaborador. Com planos
-- diferentes, ou com algum plano em branco, a coluna "situacao" diz o que falta decidir.

-- 1) Contrato por contrato.
WITH planos AS (
  SELECT p.contrato_id, p.empresa_id, p.nome AS plano, COALESCE(t.nome, q.nome) AS quem,
         CASE WHEN t.id IS NOT NULL THEN 't:' || t.id WHEN q.id IS NOT NULL THEN 'e:' || q.id END AS chave,
         COALESCE(t.ativo, q.status::text = 'ATIVA') AS quem_ativo
  FROM pmocs p
  LEFT JOIN tecnicos t ON t.id = p.tecnico_padrao_id AND t.empresa_id = p.empresa_id
  LEFT JOIN equipes q ON q.id = p.equipe_padrao_id AND q.empresa_id = p.empresa_id AND p.tecnico_padrao_id IS NULL
  WHERE p.ativo = true AND p.contrato_id IS NOT NULL
), por_contrato AS (
  SELECT empresa_id, contrato_id, COUNT(*) AS planos, COUNT(chave) AS com_equipe, COUNT(DISTINCT chave) AS diferentes, MIN(quem) AS quem,
         BOOL_AND(quem_ativo) AS quem_ativo, STRING_AGG(plano || ': ' || COALESCE(quem, 'sem equipe'), ' | ' ORDER BY plano) AS equipe_dos_planos
  FROM planos GROUP BY empresa_id, contrato_id
)
SELECT e.nome AS empresa, c.numero AS contrato, COALESCE(NULLIF(cl.nome_fantasia, ''), cl.nome) AS cliente,
       COALESCE(ta.nome, qa.nome) AS equipe_do_contrato_hoje, x.equipe_dos_planos,
       CASE WHEN x.diferentes = 1 AND x.com_equipe = x.planos AND x.quem_ativo THEN x.quem END AS sugestao,
       CASE WHEN COALESCE(ta.id, qa.id) IS NOT NULL THEN 'Já tem equipe'
            WHEN x.contrato_id IS NULL THEN 'Sem plano ativo'
            WHEN x.com_equipe = 0 THEN 'Planos sem equipe'
            WHEN x.diferentes > 1 THEN 'Planos com equipes diferentes'
            WHEN NOT x.quem_ativo THEN 'Equipe do plano inativa'
            WHEN x.com_equipe < x.planos THEN 'Algum plano sem equipe'
            ELSE 'Pronto para aprovar' END AS situacao
FROM contratos c
JOIN empresas e ON e.id = c.empresa_id
JOIN clientes cl ON cl.id = c.cliente_id
LEFT JOIN equipes qa ON qa.id = c.equipe_preventiva_id
LEFT JOIN tecnicos ta ON ta.id = c.tecnico_preventiva_id
LEFT JOIN por_contrato x ON x.contrato_id = c.id AND x.empresa_id = c.empresa_id
WHERE c.status IN ('ATIVO', 'EM_RENOVACAO')
ORDER BY e.nome, situacao, cliente, c.numero;

-- 2) Resumo por empresa: contratos ativos, já com equipe e sem.
SELECT e.nome AS empresa, COUNT(*) AS contratos_ativos,
       COUNT(*) FILTER (WHERE c.equipe_preventiva_id IS NOT NULL OR c.tecnico_preventiva_id IS NOT NULL) AS com_equipe,
       COUNT(*) FILTER (WHERE c.equipe_preventiva_id IS NULL AND c.tecnico_preventiva_id IS NULL) AS sem_equipe
FROM contratos c JOIN empresas e ON e.id = c.empresa_id
WHERE c.status IN ('ATIVO', 'EM_RENOVACAO')
GROUP BY e.nome ORDER BY e.nome;
