-- Decisões de 22/12 sobre os perfis prontos: QUEM MUDA nas empresas que já existem. SÓ LEITURA (nenhum dado é alterado).
-- Cada consulta é independente. Perfil inativo e login inativo ficam de fora. O administrador (role ADMIN) nunca muda.
--
-- Mudam só com o SQL opcional (docs/sql-opcional/perfis-supervisor-dados-pessoais.sql):  consulta 1
-- Mudam no deploy, porque a regra é do servidor e não do perfil:                          consultas 2 a 5
-- Não mudam (cancelar já era a única saída; nada é apagado):                              consulta 6

-- 1. Perfis de Supervisor que hoje veem CPF, RG e documentos do colaborador, e quantos logins cada um tem
SELECT e.nome AS empresa, p.id AS perfil_id, p.nome AS perfil,
       (SELECT count(*) FROM usuarios u WHERE u.perfil_acesso_id = p.id AND u.ativo) AS logins
  FROM perfis_acesso p JOIN empresas e ON e.id = p.empresa_id
 WHERE p.ativo AND p.tipo = 'SUPERVISOR'
   AND (p.permissoes::jsonb -> 'equipes' ->> 'gerenciar') = 'true'
   AND (p.permissoes::jsonb -> 'equipes' ->> 'ocultarDadosPessoais') IS DISTINCT FROM 'true'
 ORDER BY 1, 3;

-- 2. OS concluída: perfis que editam ou cancelam OS e NÃO têm "Reabrir OS" (deixam de mudar a situação da concluída)
SELECT e.nome AS empresa, p.nome AS perfil, p.tipo,
       (SELECT count(*) FROM usuarios u WHERE u.perfil_acesso_id = p.id AND u.ativo) AS logins
  FROM perfis_acesso p JOIN empresas e ON e.id = p.empresa_id
 WHERE p.ativo
   AND ((p.permissoes::jsonb -> 'ordens' ->> 'editar') = 'true' OR (p.permissoes::jsonb -> 'ordens' ->> 'excluir') = 'true')
   AND (p.permissoes::jsonb -> 'ordens' ->> 'reabrir') IS DISTINCT FROM 'true'
 ORDER BY 1, 2;

-- 3. Salário: perfis que veem o financeiro e NÃO têm "Custo de pessoal" (passam a ver a linha única "Folha de pagamento")
SELECT e.nome AS empresa, p.nome AS perfil, p.tipo,
       (SELECT count(*) FROM usuarios u WHERE u.perfil_acesso_id = p.id AND u.ativo) AS logins
  FROM perfis_acesso p JOIN empresas e ON e.id = p.empresa_id
 WHERE p.ativo
   AND (p.permissoes::jsonb -> 'financeiro' ->> 'visualizar') = 'true'
   AND (p.permissoes::jsonb -> 'financeiro' ->> 'folha') IS DISTINCT FROM 'true'
 ORDER BY 1, 2;

-- 4. Logins com o perfil Técnico e SEM colaborador com o mesmo e-mail (deixam de editar e concluir OS até haver o vínculo)
SELECT e.nome AS empresa, u.id AS usuario_id, u.nome AS login, p.nome AS perfil
  FROM usuarios u
  JOIN empresas e ON e.id = u.empresa_id
  JOIN perfis_acesso p ON p.id = u.perfil_acesso_id AND p.ativo AND p.tipo = 'TECNICO'
 WHERE u.ativo AND u.role NOT IN ('ADMIN', 'SUPER_ADMIN', 'TECNICO')
   AND NOT EXISTS (SELECT 1 FROM tecnicos t WHERE t.empresa_id = u.empresa_id AND t.ativo AND lower(trim(t.email)) = lower(trim(u.email)))
 ORDER BY 1, 3;

-- 5. Bloquear e reativar login: perfis que liberam acesso ao app sem ser administrador, e quantos logins da empresa têm
--    alguma permissão que eles não têm (nesses, bloquear e reativar passa a ser do administrador)
WITH ligadas AS (
  SELECT p.id, p.empresa_id, m.key || '.' || a.key AS permissao
    FROM perfis_acesso p
   CROSS JOIN LATERAL jsonb_each(p.permissoes::jsonb) m
   CROSS JOIN LATERAL jsonb_each_text(CASE WHEN jsonb_typeof(m.value) = 'object' THEN m.value ELSE '{}'::jsonb END) a
   WHERE p.ativo AND jsonb_typeof(p.permissoes::jsonb) = 'object' AND a.value = 'true'
     AND m.key <> 'dashboard' AND a.key NOT IN ('verSoProprios', 'ocultarDadosPessoais')
)
SELECT e.nome AS empresa, g.nome AS perfil_de_quem_gerencia,
       (SELECT count(*) FROM usuarios u
         WHERE u.empresa_id = g.empresa_id AND u.ativo
           AND (u.role IN ('ADMIN', 'SUPER_ADMIN') OR EXISTS (
             SELECT 1 FROM ligadas l WHERE l.id = u.perfil_acesso_id
                AND NOT EXISTS (SELECT 1 FROM ligadas m WHERE m.id = g.id AND m.permissao = l.permissao)))) AS logins_fora_do_alcance
  FROM perfis_acesso g JOIN empresas e ON e.id = g.empresa_id
 WHERE g.ativo AND (g.permissoes::jsonb -> 'configuracoes' ->> 'gerenciar') = 'true'
   AND EXISTS (SELECT 1 FROM usuarios u WHERE u.perfil_acesso_id = g.id AND u.ativo AND u.role NOT IN ('ADMIN', 'SUPER_ADMIN'))
 ORDER BY 1, 2;

-- 6. Para conferir: perfis prontos de Supervisor e Financeiro com "Excluir" em OS ou contratos (é a permissão de CANCELAR)
SELECT e.nome AS empresa, p.nome AS perfil, p.tipo,
       (p.permissoes::jsonb -> 'ordens' ->> 'excluir') = 'true' AS cancela_os,
       (p.permissoes::jsonb -> 'contratos' ->> 'excluir') = 'true' AS cancela_contrato
  FROM perfis_acesso p JOIN empresas e ON e.id = p.empresa_id
 WHERE p.ativo AND p.tipo IN ('SUPERVISOR', 'FINANCEIRO')
 ORDER BY 1, 2;
