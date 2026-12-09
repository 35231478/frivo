-- DIAGNÓSTICO (só leitura) — QA-59: a comissão do técnico JÁ CALCULADA que mudaria com a divisão em equipe.
-- Decisão do Edione: sozinho, 100% dele; em equipe, todos os participantes registrados na atividade dividem pela regra
-- configurada (com ou sem login); quem tem regra zero não leva parte e a parte dele vai para os outros.
-- Na conta de antes, a parte de quem não tinha login (ou não tinha regra) ficava SEM DONO: ninguém recebia.
-- O PR não refaz nada do passado (o serviço feito antes da data de corte fica como está). Esta consulta só CONTA, por
-- empresa, para o dono decidir o que fazer com o que já foi calculado. Não muda dado nenhum.
--
-- Colunas:
--   unidades_com_parte_sem_dono  equipamento atendido × linha da OS em que a soma das partes ficou abaixo de 100%
--   os_afetadas                  quantas OS
--   com_colega_sem_login         dessas unidades, as que tinham na atividade alguém sem login ativo
--   so_regra_zero_ou_sem_regra   as demais (todos com login; alguém sem regra ou com regra zero)
--   ja_liberadas_ou_pagas        dessas unidades, as que já tiveram liberação (o dinheiro pode já ter sido pago)
--   valor_sem_dono_estimado      a soma do que ficou sem dono (R$), pela regra de quem recebeu
--   pessoas_sem_login_afetadas   colaboradores sem login que participaram dessas unidades
--
--   psql "$DATABASE_URL" -f prisma/sql/diagnostico/qa59-comissao-equipe.sql
WITH participantes AS (
  -- quem conta na atividade: os presentes informados pelo app; sem a informação, o responsável e a equipe
  SELECT a.id AS atividade_id, a.ordem_servico_id, p.tecnico_id
    FROM atividades_os a JOIN atividade_presentes p ON p.atividade_id = a.id
   WHERE a.presentes_em IS NOT NULL AND a.status <> 'CANCELADA'
  UNION
  SELECT a.id, a.ordem_servico_id, a.tecnico_id
    FROM atividades_os a
   WHERE a.presentes_em IS NULL AND a.tecnico_id IS NOT NULL AND a.status <> 'CANCELADA'
  UNION
  SELECT a.id, a.ordem_servico_id, t.tecnico_id
    FROM atividades_os a JOIN atividade_tecnicos t ON t.atividade_id = a.id
   WHERE a.presentes_em IS NULL AND a.status <> 'CANCELADA'
),
sem_login AS (
  -- o mesmo vínculo da comissão: o login é o usuário ativo com o e-mail da ficha do colaborador
  SELECT p.atividade_id, p.ordem_servico_id, p.tecnico_id
    FROM participantes p JOIN tecnicos t ON t.id = p.tecnico_id
   WHERE NOT EXISTS (
     SELECT 1 FROM usuarios u
      WHERE u.empresa_id = t.empresa_id AND u.ativo AND t.email IS NOT NULL AND lower(trim(u.email)) = lower(trim(t.email)))
),
unidades AS (
  SELECT c.empresa_id, c.ordem_servico_id, c.atividade_id, c.equipamento_id, c.item_id,
         sum(c.parte)                                   AS soma_partes,
         max(c.valor / NULLIF(c.parte, 0))              AS cheio,
         bool_or(EXISTS (SELECT 1 FROM comissao_lancamentos l WHERE l.comissao_id = c.id AND l.valor > 0)) AS liberada
    FROM comissoes c
   WHERE c.papel = 'EXECUTOR' AND c.ordem_servico_id IS NOT NULL
   GROUP BY c.empresa_id, c.ordem_servico_id, c.atividade_id, c.equipamento_id, c.item_id
),
sem_dono AS (
  SELECT u.*,
         EXISTS (SELECT 1 FROM sem_login s
                  WHERE s.ordem_servico_id = u.ordem_servico_id AND (u.atividade_id IS NULL OR s.atividade_id = u.atividade_id)) AS tem_sem_login
    FROM unidades u
   WHERE u.soma_partes < 0.9999
)
SELECT e.nome                                                              AS empresa,
       count(*)                                                            AS unidades_com_parte_sem_dono,
       count(DISTINCT d.ordem_servico_id)                                  AS os_afetadas,
       count(*) FILTER (WHERE d.tem_sem_login)                             AS com_colega_sem_login,
       count(*) FILTER (WHERE NOT d.tem_sem_login)                         AS so_regra_zero_ou_sem_regra,
       count(*) FILTER (WHERE d.liberada)                                  AS ja_liberadas_ou_pagas,
       round(sum(d.cheio * (1 - d.soma_partes)), 2)                        AS valor_sem_dono_estimado,
       (SELECT count(DISTINCT s.tecnico_id) FROM sem_login s
         WHERE EXISTS (SELECT 1 FROM sem_dono x
                        WHERE x.empresa_id = d.empresa_id AND x.ordem_servico_id = s.ordem_servico_id
                          AND (x.atividade_id IS NULL OR x.atividade_id = s.atividade_id)))  AS pessoas_sem_login_afetadas
  FROM sem_dono d JOIN empresas e ON e.id = d.empresa_id
 GROUP BY e.nome, d.empresa_id
 ORDER BY e.nome;
