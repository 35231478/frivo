-- Formulários, modelo único: prova da leitura depois da cópia. SÓ LEITURA (nenhum INSERT/UPDATE/DELETE).
-- Para cada item e cada resposta das tabelas de hoje, reconstrói o que o leitor do modelo novo devolve
-- (lib/formularios/checklist-novo.ts, veiculo-novo.ts, modelo-novo.ts), campo a campo, e compara.
-- faltando: está nas tabelas de hoje e o leitor novo não acha; diferente: acha, com algum campo diferente;
-- sobrando: o leitor novo devolve e as tabelas de hoje não têm. Tudo 0 = o app lê igual antes e depois da cópia.
WITH
fl AS (SELECT id, empresa_id, origem_legado FROM formulario_templates),
-- checklist de equipamento: itens
ci AS (
  SELECT i.id, i.empresa_id, c.id IS NOT NULL AS achou,
    c.id IS NOT NULL AND NOT (
      c.origem_legado = 'checklist_item:' || i.id
      AND c.formulario_id = 'fl' || substr(md5(CASE WHEN i.modelo_id IS NULL THEN 'checklist_geral:' || i.tipo_equipamento_id ELSE 'checklist_modelo:' || i.modelo_id END), 1, 23)
      AND f.empresa_id = i.empresa_id
      AND c.label = i.texto
      AND c.config->>'tipoEquipamentoId' = i.tipo_equipamento_id
      AND (c.config->>'modeloId') IS NOT DISTINCT FROM i.modelo_id
      AND coalesce(c.config->>'tipoResposta', 'OK_ATENCAO_NA') = i.tipo_resposta::text
      AND (c.config->>'formatoResposta') IS NOT DISTINCT FROM i.formato_resposta
      AND coalesce(c.config->>'pedirFoto' = 'true', false) = i.pedir_foto
      AND coalesce(c.config->>'pedirObservacao' = 'true', false) = i.pedir_observacao
      AND (c.config->>'unidade') IS NOT DISTINCT FROM i.unidade
      AND (c.config->>'grandeza') IS NOT DISTINCT FROM i.grandeza
      AND nullif(c.config->>'valorMin', '')::numeric IS NOT DISTINCT FROM i.valor_min
      AND nullif(c.config->>'valorMax', '')::numeric IS NOT DISTINCT FROM i.valor_max
      AND c.ordem = i.ordem AND c.ativo = i.ativo
      AND date_trunc('milliseconds', (c.config->>'criadoEm')::timestamp) = date_trunc('milliseconds', i.criado_em)
    ) AS diferente
  FROM checklist_tipo_itens i
  LEFT JOIN formulario_campos c ON c.id = 'fc' || substr(md5('checklist_item:' || i.id), 1, 23)
  LEFT JOIN fl f ON f.id = c.formulario_id
),
-- checklist de equipamento: respostas
cr AS (
  SELECT r.id, r.empresa_id, n.id IS NOT NULL AS achou,
    n.id IS NOT NULL AND NOT (
      n.origem_legado = 'checklist_resposta:' || r.id
      AND p.empresa_id = r.empresa_id AND p.atividade_id = r.atividade_id AND p.equipamento_id = r.equipamento_id
      AND n.campo_id = 'fc' || substr(md5('checklist_item:' || r.item_id), 1, 23)
      AND (CASE WHEN n.valor IN ('OK', 'ATENCAO', 'NAO_SE_APLICA') THEN n.valor END) IS NOT DISTINCT FROM r.status::text
      AND n.observacao IS NOT DISTINCT FROM r.observacao
      AND coalesce(n.texto_pergunta, c.label) = r.texto_item
      AND n.valor_numero IS NOT DISTINCT FROM r.valor
      AND n.unidade IS NOT DISTINCT FROM r.unidade
      AND n.faixa_min IS NOT DISTINCT FROM r.faixa_min AND n.faixa_max IS NOT DISTINCT FROM r.faixa_max
      AND n.fora_da_faixa = r.fora_da_faixa
      AND (SELECT a->>'audioUrl' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(n.arquivos) = 'array' THEN n.arquivos ELSE '[]' END) a
           WHERE jsonb_typeof(a->'audioUrl') = 'string' LIMIT 1) IS NOT DISTINCT FROM r.audio_url
      AND n.respondido_por_id IS NOT DISTINCT FROM r.respondido_por_id
      AND date_trunc('milliseconds', coalesce(n.respondido_em, 'epoch')) = date_trunc('milliseconds', r.respondido_em)
    ) AS diferente
  FROM checklist_respostas r
  LEFT JOIN formulario_respostas n ON n.id = 'fr' || substr(md5('checklist_resposta:' || r.id), 1, 23)
  LEFT JOIN formulario_preenchimentos p ON p.id = n.preenchimento_id
  LEFT JOIN formulario_campos c ON c.id = n.campo_id
),
cr_sobra AS (
  SELECT p.empresa_id FROM formulario_respostas n JOIN formulario_preenchimentos p ON p.id = n.preenchimento_id
  WHERE n.origem_legado LIKE 'checklist_resposta:%'
    AND NOT EXISTS (SELECT 1 FROM checklist_respostas r WHERE r.id = substr(n.origem_legado, 20))
),
-- checklist de veículo: itens do modelo
vi AS (
  SELECT i.id, t.empresa_id, c.id IS NOT NULL AS achou,
    c.id IS NOT NULL AND NOT (
      c.origem_legado = 'checklist_veiculo_item:' || i.id
      AND c.formulario_id = 'fl' || substr(md5('checklist_veiculo:' || i.template_id), 1, 23)
      AND f.empresa_id = t.empresa_id
      AND c.label = i.descricao AND coalesce(c.config->>'categoria', '') = i.categoria
      AND coalesce(c.config->>'tipoItem', 'OK_NOK') = i.tipo::text
      AND coalesce(ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(c.config->'opcoesOriginais') = 'array' THEN c.config->'opcoesOriginais' ELSE '[]' END)), '{}') = coalesce(i.opcoes, '{}')
      AND c.obrigatorio = i.obrigatorio AND c.ordem = i.ordem AND c.ativo = i.ativo
    ) AS diferente
  FROM checklist_item_templates i JOIN checklist_templates t ON t.id = i.template_id
  LEFT JOIN formulario_campos c ON c.id = 'fc' || substr(md5('checklist_veiculo_item:' || i.id), 1, 23)
  LEFT JOIN fl f ON f.id = c.formulario_id
),
-- checklist de veículo: respostas (o leitor usa o modelo novo só para o checklist copiado)
vr AS (
  SELECT ip.id, cp.empresa_id, n.id IS NOT NULL AS achou, p.id IS NOT NULL AS copiado,
    n.id IS NOT NULL AND NOT (
      n.origem_legado = 'checklist_item_preenchido:' || ip.id
      AND p.id = 'fp' || substr(md5('checklist_preenchido:' || cp.id), 1, 23) AND p.empresa_id = cp.empresa_id
      AND n.campo_id = 'fc' || substr(md5('checklist_veiculo_item:' || ip.item_template_id), 1, 23)
      AND n.valor IS NOT DISTINCT FROM ip.valor
      AND n.fora_da_faixa = ip.alerta
      AND (SELECT a->>'url' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(n.arquivos) = 'array' THEN n.arquivos ELSE '[]' END) a
           WHERE jsonb_typeof(a->'url') = 'string' LIMIT 1) IS NOT DISTINCT FROM ip.foto
    ) AS diferente
  FROM checklist_item_preenchidos ip JOIN checklist_preenchidos cp ON cp.id = ip.checklist_id
  LEFT JOIN formulario_preenchimentos p ON p.id = 'fp' || substr(md5('checklist_preenchido:' || cp.id), 1, 23)
  LEFT JOIN formulario_respostas n ON n.id = 'fr' || substr(md5('checklist_item_preenchido:' || ip.id), 1, 23) AND n.preenchimento_id = p.id
),
-- formulário configurável: vínculos (tipo de OS × tipo de equipamento)
vin_hoje AS (SELECT empresa_id, tipo_os_id, tipo_equipamento_id, formulario_template_id AS formulario_id, obrigatorio_concluir, obrigatorio_impedimento AS obrigatorio_impedir FROM form_type_mappings),
vin_novo AS (
  SELECT v.empresa_id, v.tipo_os_id, v.tipo_equipamento_id, v.formulario_id, v.obrigatorio_concluir, v.obrigatorio_impedir
  FROM formulario_vinculos v JOIN fl f ON f.id = v.formulario_id AND f.empresa_id = v.empresa_id
  WHERE v.alvo = 'TIPO_EQUIPAMENTO' AND (f.origem_legado IS NULL OR f.origem_legado NOT LIKE 'checklist_%')
),
-- formulário configurável: respostas por equipamento
fr_hoje AS (SELECT empresa_id, atividade_id, equipamento_id, formulario_id, campo_id, resposta, "arquivoUrl" AS arquivo FROM respostas_formulario_equipamento),
fr_novo AS (
  SELECT p.empresa_id, p.atividade_id, p.equipamento_id, p.formulario_id, n.campo_id, n.valor AS resposta,
    CASE WHEN jsonb_typeof(n.arquivos) = 'array' AND jsonb_typeof(n.arquivos->0->'url') = 'string' THEN n.arquivos->0->>'url' END AS arquivo
  FROM formulario_respostas n JOIN formulario_preenchimentos p ON p.id = n.preenchimento_id JOIN fl f ON f.id = p.formulario_id
  WHERE p.equipamento_id IS NOT NULL AND (f.origem_legado IS NULL OR f.origem_legado NOT LIKE 'checklist_%')
),
res AS (
  SELECT 'checklist equip.: itens' AS parte, empresa_id, count(*) AS hoje, count(*) FILTER (WHERE NOT achou) AS faltando, count(*) FILTER (WHERE diferente) AS diferente, 0::bigint AS sobrando FROM ci GROUP BY empresa_id
  UNION ALL SELECT 'checklist equip.: respostas', empresa_id, count(*), count(*) FILTER (WHERE NOT achou), count(*) FILTER (WHERE diferente), 0 FROM cr GROUP BY empresa_id
  UNION ALL SELECT 'checklist equip.: respostas', empresa_id, 0, 0, 0, count(*) FROM cr_sobra GROUP BY empresa_id
  UNION ALL SELECT 'veículo: itens do modelo', empresa_id, count(*), count(*) FILTER (WHERE NOT achou), count(*) FILTER (WHERE diferente), 0 FROM vi GROUP BY empresa_id
  UNION ALL SELECT 'veículo: respostas (copiados)', empresa_id, count(*) FILTER (WHERE copiado), count(*) FILTER (WHERE copiado AND NOT achou), count(*) FILTER (WHERE diferente), 0 FROM vr GROUP BY empresa_id
  UNION ALL SELECT 'veículo: respostas (não copiados, leem o de hoje)', empresa_id, count(*) FILTER (WHERE NOT copiado), 0, 0, 0 FROM vr GROUP BY empresa_id
  UNION ALL SELECT 'formulário: vínculos', empresa_id, count(*), 0, 0, 0 FROM vin_hoje GROUP BY empresa_id
  UNION ALL SELECT 'formulário: vínculos', empresa_id, 0, count(*), 0, 0 FROM (SELECT * FROM vin_hoje EXCEPT ALL SELECT * FROM vin_novo) x GROUP BY empresa_id
  UNION ALL SELECT 'formulário: vínculos', empresa_id, 0, 0, 0, count(*) FROM (SELECT * FROM vin_novo EXCEPT ALL SELECT * FROM vin_hoje) x GROUP BY empresa_id
  UNION ALL SELECT 'formulário: respostas', empresa_id, count(*), 0, 0, 0 FROM fr_hoje GROUP BY empresa_id
  UNION ALL SELECT 'formulário: respostas', empresa_id, 0, count(*), 0, 0 FROM (SELECT * FROM fr_hoje EXCEPT ALL SELECT * FROM fr_novo) x GROUP BY empresa_id
  UNION ALL SELECT 'formulário: respostas', empresa_id, 0, 0, 0, count(*) FROM (SELECT * FROM fr_novo EXCEPT ALL SELECT * FROM fr_hoje) x GROUP BY empresa_id
)
SELECT parte, e.nome AS empresa, sum(hoje) AS hoje, sum(faltando) AS faltando, sum(diferente) AS diferente, sum(sobrando) AS sobrando
FROM res JOIN empresas e ON e.id = res.empresa_id GROUP BY parte, e.nome ORDER BY e.nome, parte;
