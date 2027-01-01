/**
 * A operação de uma empresa com 2 anos de uso, gravada por fórmula para medir tempo e contar consultas: 10 mil OS com três
 * visitas cada (30 mil atividades), 3 mil equipamentos, 800 clientes, 40 colaboradores em 12 equipes e 160 mil fotos
 * (só o registro: o arquivo não existe). Junto vai o que pesa em volta da visita: dupla, pausa, checklist, material,
 * histórico, aceite, comentário, despesa, contrato, PMOC com cronograma, ocorrência, cobrança e aviso.
 *
 * O cliente 1 é o grande: um décimo dos equipamentos e das OS, em 40 locais, com um PMOC de 200 equipamentos e uma
 * preventiva de 20 visitas com 60 equipamentos cada (`o-os-grande`), onde a consulta por linha aparece.
 * São cerca de 55 visitas por dia útil, de 2 anos atrás a 2 meses para a frente, com atrasadas, em andamento e sem técnico.
 * As outras bases de volume (empresa-5-anos e empresa-cliente-grande) têm uma visita por OS e servem ao financeiro.
 *
 * Só em banco local de teste. Os ids levam o prefixo `o-`.
 */
export const QTD_OPERACAO = { clientes: 800, locais: 1100, equipamentos: 3000, tecnicos: 40, equipes: 12, os: 10_000, contratos: 250, planos: 120 } as const;
export type QuantidadesOperacao = Record<keyof typeof QTD_OPERACAO, number>;
/** Visitas por OS */
export const VISITAS_POR_OS = 3;
const DIAS_ATRAS = 730, DIAS_FRENTE = 60;

type Banco = { $executeRawUnsafe: (sql: string) => Promise<unknown> };

/** Grava a operação na empresa `empresaId`. `hoje` é o dia civil (AAAA-MM-DD); a hora de agora é 09:40 em Brasília */
export async function semearOperacao(db: Banco, p: { empresaId: string; usuarioId: string; hoje: string }, qtd: Partial<QuantidadesOperacao> = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.hoje) || /'/.test(p.empresaId + p.usuarioId)) throw new Error("parâmetro inválido");
  const Q: QuantidadesOperacao = { ...QTD_OPERACAO, ...qtd };
  const E = `'${p.empresaId}'`, U = `'${p.usuarioId}'`, H = `date '${p.hoje}'`, AGORA = `(${H} + time '12:40')`;
  const sql = (s: string) => db.$executeRawUnsafe(s);
  const serie = (n: number, i = "i") => `generate_series(1, ${n}) ${i}`;
  const extras = Math.max(0, Q.locais - Q.clientes), doGrande = Math.min(39, extras);

  // ── Pessoas ──
  await sql(`INSERT INTO tecnicos (id, empresa_id, nome, cpf, email, telefone, tipo, tipo_equipe, jornada_entrada, jornada_saida, jornada_dias, salario, data_admissao, ativo, atualizado_em)
    SELECT 'o-tec-'||i, ${E}, (ARRAY['Adriano','Bruna','Célio','Dalva','Edson','Flávia','Gilson','Heloísa','Ivan','Joana'])[1 + i % 10]||' '||(ARRAY['Lima','Rocha','Prado','Nunes'])[1 + (i / 10) % 4]||' '||lpad(i::text, 2, '0'),
      'O'||i, 'operacao.'||i||'@volume.exemplo', '62900000000', 'TECNICO_CAMPO', 'CAMPO', '08:00', '17:00', ARRAY['SEG','TER','QUA','QUI','SEX'], 2600 + i * 20, ${H} - 800, true, now() FROM ${serie(Q.tecnicos)}`);
  await sql(`INSERT INTO "_ColaboradorCompetencias" ("A", "B") SELECT t.id, o.id FROM tecnicos t, tipos_os o WHERE t.empresa_id = ${E} AND t.id LIKE 'o-tec-%' AND o.empresa_id = ${E}`);
  await sql(`INSERT INTO equipes (id, empresa_id, nome, cor, lider_id, atualizado_em) SELECT 'o-eqp-'||i, ${E}, 'Equipe '||lpad(i::text, 2, '0'), '#0E7490', 'o-tec-'||i, now() FROM ${serie(Math.min(Q.equipes, Q.tecnicos))}`);
  await sql(`INSERT INTO "_EquipeMembros" ("A", "B") SELECT 'o-eqp-'||(1 + (i - 1) % ${Q.equipes}), 'o-tec-'||i FROM ${serie(Q.tecnicos)}`);
  await sql(`INSERT INTO veiculos (id, empresa_id, placa, modelo, quilometragem_atual, responsavel_id, equipe_id, atualizado_em) SELECT 'o-vei-'||i, ${E}, 'OPE'||lpad(i::text, 4, '0'), 'Fiorino', 40000 + i, 'o-tec-'||i, 'o-eqp-'||i, now() FROM ${serie(Math.min(Q.equipes, Q.tecnicos))}`);

  // ── Clientes, locais e equipamentos ──
  await sql(`INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, cidade, estado, ativo, criado_em, atualizado_em)
    SELECT 'o-cli-'||i, ${E}, (ARRAY['Condomínio','Hospital','Escola','Supermercado','Clínica','Hotel','Farmácia','Padaria'])[1 + i % 8]||' '||(ARRAY['São João','Goiânia','Boa Esperança','Conceição','Água Clara','Ipês','Araújo'])[1 + i % 7]||' '||lpad(i::text, 4, '0'),
      'O'||i, 'Goiânia', 'GO', true, ${H} - ${DIAS_ATRAS} + (i * 700 / ${Q.clientes}), now() FROM ${serie(Q.clientes)}`);
  await sql(`INSERT INTO contatos_cliente (id, empresa_id, cliente_id, nome, telefone, principal, atualizado_em) SELECT 'o-cto-'||i, ${E}, 'o-cli-'||i, 'Responsável '||i, '62900000000', true, now() FROM ${serie(Q.clientes)}`);
  await sql(`INSERT INTO unidades (id, empresa_id, cliente_id, nome, principal, logradouro, numero, bairro, cidade, estado, ativo, latitude, longitude, atualizado_em)
    SELECT 'o-uni-'||i, ${E}, 'o-cli-'||(CASE WHEN i <= ${Q.clientes} THEN i WHEN i <= ${Q.clientes + doGrande} THEN 1 ELSE 1 + (i * 7) % ${Q.clientes} END), CASE WHEN i <= ${Q.clientes} THEN 'Sede' ELSE 'Filial '||i END, i <= ${Q.clientes},
      'Rua '||(i % 90), i::text, 'Setor '||(i % 30), 'Goiânia', 'GO', true, -16.6 - (i % 100) / 1000.0, -49.2 - (i % 77) / 1000.0, now() FROM ${serie(Q.locais)}`);
  // Um equipamento em cada dez é do cliente 1: os 200 primeiros na sede dele (o plano grande) e o resto nas filiais
  await sql(`INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, tipo_equipamento_id, marca, modelo, nome, patrimonio, capacidade, ativo, criado_em, atualizado_em)
    SELECT 'o-equ-'||i, ${E}, 'o-uni-'||(CASE WHEN i % 10 = 0 AND i <= 2000 THEN 1 WHEN i % 10 = 0 AND ${doGrande} > 0 THEN ${Q.clientes} + 1 + (i / 10) % ${Math.max(1, doGrande)} ELSE 1 + (i * 7) % ${Q.locais} END), 'AR_CONDICIONADO_SPLIT', t.id,
      'Marca '||(i % 12), 'Modelo '||(i % 60), 'Split '||lpad(i::text, 4, '0'), 'OPE-'||i, '12000', true, ${H} - ${DIAS_ATRAS} + (i * 700 / ${Q.equipamentos}), now()
    FROM ${serie(Q.equipamentos)}, (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = ${E} ORDER BY criado_em, id LIMIT 1) t`);
  await sql(`INSERT INTO qrcodes (id, empresa_id, codigo, equipamento_id, token_publico, atualizado_em) SELECT 'o-qr-'||i, ${E}, 'O-QR-'||i, 'o-equ-'||i, 'o-qr-tk-'||i, now() FROM ${serie(Q.equipamentos)}`);
  await sql(`INSERT INTO equipamento_alteracoes (id, empresa_id, equipamento_id, acao, usuario_nome, criado_em) SELECT 'o-ea-'||k||'-'||i, ${E}, 'o-equ-'||i, 'Alterado', 'Marina', ${H} - 30 * k FROM ${serie(Q.equipamentos)}, generate_series(1, 2) k`);

  // ── Contratos ──
  await sql(`INSERT INTO contratos (id, empresa_id, cliente_id, numero, tipo, status, periodicidade, valor_mensal, data_inicio, data_fim, dia_faturamento, dia_vencimento, equipe_preventiva_id, recorrencia, criado_em, atualizado_em)
    SELECT 'o-con-'||i, ${E}, 'o-cli-'||i, 'CT-'||(20000 + i), 'MANUTENCAO_PREVENTIVA', 'ATIVO', 'MENSAL', 300 + i % 900, ${H} - ${DIAS_ATRAS}, ${H} + 30 + i % 300, 5, 10, 'o-eqp-'||(1 + i % ${Math.min(Q.equipes, Q.tecnicos)}), false, ${H} - ${DIAS_ATRAS}, now() FROM ${serie(Math.min(Q.contratos, Q.clientes))}`);
  await sql(`INSERT INTO contratos_unidades (id, contrato_id, unidade_id) SELECT 'o-cu-'||u.id, 'o-con-'||substr(u.cliente_id, 7), u.id FROM unidades u WHERE u.empresa_id = ${E} AND u.id LIKE 'o-uni-%' AND substr(u.cliente_id, 7)::int <= ${Math.min(Q.contratos, Q.clientes)}`);

  // ── OS: a i-ésima começa num dia útil; as três visitas são dela e de 7 e 14 dias depois ──
  await sql(`INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, unidade_id, equipamento_id, contrato_id, criado_por_id, tipo_os_id, prioridade, status, descricao, prazo_execucao, criado_em, atualizado_em)
    SELECT 'o-os-'||i, ${E}, 'OS-'||(200000 + i), u.cliente_id, u.id, e.id, CASE WHEN i % 2 = 0 AND substr(u.cliente_id, 7)::int <= ${Math.min(Q.contratos, Q.clientes)} THEN 'o-con-'||substr(u.cliente_id, 7) END, ${U}, t.id,
      (ARRAY['NORMAL','NORMAL','NORMAL','ALTA','URGENTE'])[1 + i % 5]::"Prioridade", (CASE WHEN i % 33 = 0 THEN 'CANCELADA' ELSE 'AGENDADA' END)::"StatusOS",
      (ARRAY['Manutenção preventiva','Ar não gela','Vazamento de água','Instalação de split','Troca de compressor'])[1 + i % 5]||' '||i, dia + 20, least(dia - 3 + time '13:00', ${AGORA}), now()
    FROM (SELECT i, date_trunc('week', ${H} - ${DIAS_ATRAS})::date + (u / 5) * 7 + u % 5 dia FROM (SELECT i, ((i - 1)::bigint * ${Math.round(((DIAS_ATRAS + DIAS_FRENTE - 14) * 5) / 7)} / ${Q.os})::int u FROM ${serie(Q.os)}) y) x
      JOIN equipamentos e ON e.id = 'o-equ-'||(1 + (x.i * 13) % ${Q.equipamentos}) JOIN unidades u ON u.id = e.unidade_id
      JOIN (SELECT id, row_number() OVER (ORDER BY id) k, count(*) OVER () n FROM tipos_os WHERE empresa_id = ${E}) t ON t.k = 1 + x.i % t.n`);
  await sql(`INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, tipo_os_id, titulo, tecnico_id, equipe_id, veiculo_id, status, data_agendada, duracao_min, iniciada_em, concluida_em, relatorio_conclusao, criado_em, atualizado_em)
    SELECT id, ${E}, os, tipo, titulo, tec, 'o-eqp-'||(1 + (substr(coalesce(tec, 'o-tec-1'), 7)::int - 1) % ${Q.equipes}), NULL, st::"StatusAtividade", quando, 90,
      CASE WHEN st IN ('CONCLUIDA','EM_ANDAMENTO') THEN quando + (n % 20) * interval '1 minute' END, CASE st WHEN 'CONCLUIDA' THEN quando + (60 + n % 60) * interval '1 minute' END, CASE st WHEN 'CONCLUIDA' THEN 'Serviço executado e testado' END, least(criado, ${AGORA}), now()
    FROM (SELECT *, CASE WHEN n % 97 = 0 AND quando > ${AGORA} THEN NULL ELSE 'o-tec-'||(1 + (vez / 2 + (dia - date '2020-01-01') * 7) % ${Q.tecnicos}) END tec,
        CASE WHEN cancelada THEN 'CANCELADA' WHEN quando::date < ${H} THEN CASE WHEN n % 67 = 0 AND quando > ${H} - 120 THEN 'AGENDADA' ELSE 'CONCLUIDA' END WHEN quando::date > ${H} THEN 'AGENDADA'
          WHEN quando + interval '70 minutes' <= ${AGORA} THEN 'CONCLUIDA' WHEN quando <= ${AGORA} THEN 'EM_ANDAMENTO' ELSE 'AGENDADA' END st
      FROM (SELECT *, dia + time '11:00' + ((vez % 2) * 2 + (vez / 2) % 2) * interval '150 minutes' + ((vez / 4) % 4) * interval '20 minutes' quando
        FROM (SELECT *, row_number() OVER (PARTITION BY dia ORDER BY n) - 1 vez
          FROM (SELECT 'o-atv-'||o.i||'-'||k id, 'o-os-'||o.i os, o.tipo, o.titulo, o.cancelada, o.criado, (o.i - 1) * ${VISITAS_POR_OS} + k n, dia
            FROM (SELECT substr(id, 6)::int i, tipo_os_id tipo, split_part(descricao, ' ', 1) titulo, status::text = 'CANCELADA' cancelada, criado_em criado, prazo_execucao::date - 20 inicio FROM ordens_servico WHERE empresa_id = ${E} AND id LIKE 'o-os-%') o,
              generate_series(1, ${VISITAS_POR_OS}) k, LATERAL (SELECT o.inicio + (k - 1) * 7 dia) z) a) b) c) d`);
  await sql(`UPDATE ordens_servico o SET status = (CASE WHEN x.abertas = 0 THEN 'CONCLUIDA' WHEN x.andando > 0 THEN 'EM_ANDAMENTO' ELSE 'AGENDADA' END)::"StatusOS", data_conclusao = CASE WHEN x.abertas = 0 THEN x.fim END, data_inicio = x.comeco
    FROM (SELECT ordem_servico_id, count(*) FILTER (WHERE status::text IN ('AGENDADA','EM_ANDAMENTO')) abertas, count(*) FILTER (WHERE status::text = 'EM_ANDAMENTO') andando, max(concluida_em) fim, min(iniciada_em) comeco FROM atividades_os WHERE empresa_id = ${E} AND id LIKE 'o-atv-%' GROUP BY 1) x
    WHERE o.id = x.ordem_servico_id AND o.status::text <> 'CANCELADA'`);
  await sql(`INSERT INTO atividade_tecnicos (atividade_id, tecnico_id) SELECT id, tecnico_id FROM atividades_os WHERE empresa_id = ${E} AND id LIKE 'o-atv-%' AND tecnico_id IS NOT NULL
    UNION SELECT id, 'o-tec-'||(1 + (substr(tecnico_id, 7)::int + 11) % ${Q.tecnicos}) FROM atividades_os WHERE empresa_id = ${E} AND id LIKE 'o-atv-%-2' AND tecnico_id IS NOT NULL`);

  // ── A preventiva grande do cliente 1: 20 visitas de 60 equipamentos cada, uma por semana; a 11ª é hoje, em andamento ──
  await sql(`INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, unidade_id, contrato_id, criado_por_id, tipo_os_id, status, descricao, prazo_execucao, data_inicio, criado_em, atualizado_em)
    SELECT 'o-os-grande', ${E}, 'OS-299999', 'o-cli-1', 'o-uni-1', 'o-con-1', ${U}, min(id), 'EM_ANDAMENTO', 'Preventiva do condomínio inteiro', ${H} + 70, ${H} - 70, ${H} - 75, now() FROM tipos_os WHERE empresa_id = ${E}`);
  await sql(`INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, tipo_os_id, titulo, tecnico_id, equipe_id, status, data_agendada, duracao_min, iniciada_em, concluida_em, criado_em, atualizado_em)
    SELECT 'o-atv-grande-'||k, ${E}, o.id, o.tipo_os_id, 'Preventiva', 'o-tec-1', 'o-eqp-1', (CASE WHEN k < 11 THEN 'CONCLUIDA' WHEN k = 11 THEN 'EM_ANDAMENTO' ELSE 'AGENDADA' END)::"StatusAtividade", q, 480, CASE WHEN k <= 11 THEN q END, CASE WHEN k < 11 THEN q + interval '8 hours' END, o.criado_em, now()
    FROM ordens_servico o, generate_series(1, 20) k, LATERAL (SELECT ${H} + (k - 11) * 7 + time '11:10' q) d WHERE o.id = 'o-os-grande'`);
  await sql(`INSERT INTO atividade_tecnicos (atividade_id, tecnico_id) SELECT 'o-atv-grande-'||k, 'o-tec-'||t FROM generate_series(1, 20) k, generate_series(1, ${Math.min(4, Q.tecnicos)}) t`);

  // ── A execução de cada visita ──
  await sql(`INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito, feito_em)
    SELECT 'o-ae-'||a.id||'-'||e.id, a.id, e.id, a.status::text = 'CONCLUIDA', a.concluida_em FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id
      JOIN LATERAL (SELECT id FROM equipamentos x WHERE x.unidade_id = o.unidade_id ORDER BY (x.id = o.equipamento_id) DESC, hashtext(x.id||o.id) LIMIT 1 + abs(hashtext(o.id)) % 3) e ON true WHERE a.empresa_id = ${E} AND a.id LIKE 'o-atv-%' AND a.ordem_servico_id <> 'o-os-grande'
    UNION ALL SELECT 'o-ae-'||a.id||'-'||e.id, a.id, e.id, a.status::text = 'CONCLUIDA' OR (a.status::text = 'EM_ANDAMENTO' AND e.n <= 10), coalesce(a.concluida_em, CASE WHEN a.status::text = 'EM_ANDAMENTO' AND e.n <= 10 THEN a.iniciada_em + interval '30 minutes' END)
      FROM atividades_os a, (SELECT id, row_number() OVER (ORDER BY id) n FROM equipamentos WHERE empresa_id = ${E} AND unidade_id = 'o-uni-1') e WHERE a.empresa_id = ${E} AND a.ordem_servico_id = 'o-os-grande' AND e.n <= 60`);
  await sql(`INSERT INTO checklist_respostas (id, empresa_id, atividade_id, equipamento_id, item_id, status, texto_item, respondido_em, atualizado_em)
    SELECT 'o-ck-'||ae.id||'-'||c.k, ${E}, ae.atividade_id, ae.equipamento_id, c.id, (CASE WHEN abs(hashtext(ae.id||c.k)) % 50 = 0 THEN 'ATENCAO' ELSE 'OK' END)::"RespostaChecklist", c.texto, ae.feito_em, now()
    FROM atividade_equipamentos ae, (SELECT i.id, i.texto, row_number() OVER (ORDER BY i.ordem, i.id) k FROM checklist_tipo_itens i WHERE i.tipo_equipamento_id = (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = ${E} ORDER BY criado_em, id LIMIT 1) AND i.tipo_resposta = 'OK_ATENCAO_NA') c
    WHERE ae.id LIKE 'o-ae-%' AND ae.feito AND c.k <= 6`);
  await sql(`INSERT INTO fotos_atendimento (id, empresa_id, atividade_id, equipamento_id, url, momento, chave_arquivo, chave_miniatura, tamanho, criado_em)
    SELECT 'o-fo-'||k||ae.id, ${E}, ae.atividade_id, ae.equipamento_id, '', (ARRAY['ANTES','DEPOIS'])[1 + k % 2]::"MomentoFoto", 'volume/'||k||ae.id, 'volume/m'||k||ae.id, 180000, ae.feito_em FROM atividade_equipamentos ae, generate_series(1, 3) k WHERE ae.id LIKE 'o-ae-%' AND ae.feito`);
  await sql(`INSERT INTO atividade_pausas (id, empresa_id, atividade_id, motivo, impedimento, inicio, fim, client_id)
    SELECT 'o-pa-'||id, ${E}, id, 'Almoço', false, iniciada_em + interval '20 minutes', CASE WHEN concluida_em IS NOT NULL THEN iniciada_em + interval '35 minutes' END, 'o-pa-'||id FROM atividades_os WHERE empresa_id = ${E} AND id LIKE 'o-atv-%' AND iniciada_em IS NOT NULL AND abs(hashtext(id)) % 6 = 0 AND (concluida_em IS NOT NULL OR iniciada_em + interval '20 minutes' <= ${AGORA})`);
  await sql(`INSERT INTO atividade_materiais (id, empresa_id, ordem_servico_id, atividade_id, descricao, quantidade, client_id, criado_em, atualizado_em) SELECT 'o-ma-'||id, ${E}, ordem_servico_id, id, 'Capacitor 35 µF', 1, 'o-ma-'||id, concluida_em, now() FROM atividades_os WHERE empresa_id = ${E} AND id LIKE 'o-atv-%-1' AND status::text = 'CONCLUIDA'`);
  await sql(`INSERT INTO os_historico (id, ordem_servico_id, usuario_id, acao, criado_em) SELECT 'o-hi-'||k||o.id, o.id, ${U}, (ARRAY['OS criada','Visita agendada','Visita iniciada','Visita concluída','OS alterada'])[k], o.criado_em + k * interval '1 hour' FROM ordens_servico o, generate_series(1, 5) k WHERE o.empresa_id = ${E} AND o.id LIKE 'o-os-%'`);
  await sql(`INSERT INTO os_comentarios (id, empresa_id, ordem_servico_id, usuario_id, autor_nome, origem, texto, criado_em, lida_em) SELECT 'o-co-'||k||o.id, ${E}, o.id, ${U}, 'Marina', 'ESCRITORIO', 'Combinar horário com o cliente', o.criado_em + k * interval '1 hour', o.criado_em + interval '1 day' FROM ordens_servico o, generate_series(1, 2) k WHERE o.empresa_id = ${E} AND o.id LIKE 'o-os-%'`);
  await sql(`INSERT INTO os_aceites (id, empresa_id, ordem_servico_id, token, situacao, metodo, nome, avaliacao, confirmado_em, criado_em, atualizado_em) SELECT 'o-ac-'||id, ${E}, id, 'o-tk-'||id, 'CONFIRMADO', 'LOCAL', 'Responsável', 3 + length(id) % 3, data_conclusao, data_conclusao, now() FROM ordens_servico WHERE empresa_id = ${E} AND id LIKE 'o-os-%' AND status::text = 'CONCLUIDA'`);
  await sql(`INSERT INTO despesas_campo (id, empresa_id, tecnico_id, usuario_id, ordem_servico_id, categoria, valor, data, descricao, pagamento, status, client_id, atualizado_em)
    SELECT 'o-dc-'||a.id, ${E}, a.tecnico_id, ${U}, a.ordem_servico_id, 'Combustível', 40, a.data_agendada::date, 'Abastecimento', 'EMPRESA', CASE WHEN a.data_agendada > ${H} - 5 THEN 'PENDENTE' ELSE 'APROVADA' END, 'o-dc-'||a.id, now() FROM atividades_os a WHERE a.empresa_id = ${E} AND a.id LIKE 'o-atv-%0-3' AND a.status::text = 'CONCLUIDA'`);

  // ── PMOC: 24 meses feitos e 12 previstos; a execução passada aponta para uma OS concluída do equipamento ──
  const planos = Math.min(Q.planos, Q.contratos, Q.clientes);
  await sql(`INSERT INTO pmocs (id, empresa_id, cliente_id, unidade_id, nome, data_inicio, data_expiracao, status, contrato_id, criado_em, atualizado_em) SELECT 'o-pm-'||i, ${E}, 'o-cli-'||i, 'o-uni-'||i, 'PMOC '||i, ${H} - ${DIAS_ATRAS}, ${H} + 365, 'PUBLICADO', 'o-con-'||i, ${H} - ${DIAS_ATRAS}, now() FROM ${serie(planos)}`);
  await sql(`INSERT INTO pmoc_equipamentos (id, pmoc_id, equipamento_id) SELECT 'o-pe-'||e.id, 'o-pm-'||substr(e.unidade_id, 7), e.id FROM equipamentos e WHERE e.empresa_id = ${E} AND e.id LIKE 'o-equ-%' AND substr(e.unidade_id, 7)::int <= ${planos}`);
  await sql(`INSERT INTO pmoc_cronogramas (id, pmoc_id, tipo_equipamento_id, tipo_os_id, data_inicio, intervalo_meses, dia_execucao, tecnico_id, atualizado_em)
    SELECT 'o-pc-'||i||'-'||k, 'o-pm-'||i, (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = ${E} ORDER BY criado_em, id LIMIT 1), (SELECT min(id) FROM tipos_os WHERE empresa_id = ${E}), ${H} - ${DIAS_ATRAS}, (ARRAY[1, 3, 12])[k], 1 + i % 28, 'o-tec-'||(1 + i % ${Q.tecnicos}), now() FROM ${serie(planos)}, generate_series(1, 3) k`);
  await sql(`INSERT INTO pmoc_execucoes (id, pmoc_id, cronograma_id, equipamento_id, periodo, data_prevista, ordem_servico_id)
    SELECT 'o-px-'||c.id||'-'||(k + 24)||'-'||pe.equipamento_id, pe.pmoc_id, c.id, pe.equipamento_id, to_char(m, 'YYYY-MM'), m + (c.dia_execucao - 1) * interval '1 day' + interval '12 hours', CASE WHEN k < 0 THEN o.id END
    FROM pmoc_equipamentos pe JOIN pmoc_cronogramas c ON c.pmoc_id = pe.pmoc_id LEFT JOIN (SELECT ae.equipamento_id, min(a.ordem_servico_id) id FROM atividade_equipamentos ae JOIN atividades_os a ON a.id = ae.atividade_id WHERE a.empresa_id = ${E} AND a.id LIKE 'o-atv-%' AND a.status::text = 'CONCLUIDA' GROUP BY 1) o ON o.equipamento_id = pe.equipamento_id,
      generate_series(-24, 11) k, LATERAL (SELECT date_trunc('month', ${H}) + k * interval '1 month' m) d WHERE pe.id LIKE 'o-pe-%' AND (k + 24) % c.intervalo_meses = 0`);
  await sql(`INSERT INTO pmoc_ocorrencias (id, empresa_id, pmoc_id, equipamento_id, cliente_id, unidade_id, data, descricao, gravidade, situacao, resolvida_em, resolucao, atualizado_em)
    SELECT 'o-po-'||i, ${E}, 'o-pm-'||(1 + i % ${planos}), NULL, 'o-cli-'||(1 + i % ${planos}), 'o-uni-'||(1 + i % ${planos}), ${H} - i % 700, 'Isolamento ressecado '||i, (ARRAY['BAIXA','MEDIA','ALTA'])[1 + i % 3], CASE WHEN i % 10 = 0 THEN 'ABERTA' ELSE 'RESOLVIDA' END, CASE WHEN i % 10 <> 0 THEN ${H} - i % 700 + 5 END, CASE WHEN i % 10 <> 0 THEN 'Trocado' END, now() FROM ${serie(Math.ceil(Q.os / 8))}`);

  // ── Em volta: retorno, cobrança, orçamento e aviso ──
  await sql(`INSERT INTO retornos_programados (id, empresa_id, cliente_id, unidade_id, data_prevista, criado_por_nome, atualizado_em) SELECT 'o-ret-'||i, ${E}, 'o-cli-'||i, 'o-uni-'||i, ${H} - 30 + i % 200, 'Marina', now() FROM ${serie(Q.clientes)}`);
  await sql(`INSERT INTO orcamentos (id, empresa_id, codigo, nome, cliente_id, criado_por_id, status, total_geral, token_publico, validade_em, criado_em, atualizado_em)
    SELECT 'o-orc-'||i, ${E}, 'ORC-'||(200000 + i), 'Orçamento '||i, 'o-cli-'||(CASE WHEN i % 10 = 0 THEN 1 ELSE 1 + i % ${Q.clientes} END), ${U}, (ARRAY['ENVIADO','APROVADO','REPROVADO','RASCUNHO'])[1 + i % 4]::"StatusOrcamento", 500 + i % 800, 'o-orc-tk-'||i, d + 30, d, now() FROM (SELECT i, ${H} - (i * 700 / ${Math.ceil(Q.os / 4)}) d FROM ${serie(Math.ceil(Q.os / 4))}) x`);
  await sql(`INSERT INTO contas_receber (id, empresa_id, cliente_id, numero, descricao, valor, valor_recebido, status, data_vencimento, data_recebimento, data_competencia, criado_em, atualizado_em)
    SELECT 'o-cr-'||i, ${E}, 'o-cli-'||(CASE WHEN i % 10 = 0 THEN 1 ELSE 1 + i % ${Q.clientes} END), 'CR-'||(200000 + i), 'Serviço '||i, 300 + i % 900, CASE WHEN d < ${H} AND i % 20 <> 0 THEN 300 + i % 900 ELSE 0 END, (CASE WHEN d >= ${H} THEN 'A_RECEBER' WHEN i % 20 = 0 THEN 'ATRASADO' ELSE 'RECEBIDO' END)::"StatusContaReceber",
      d, CASE WHEN d < ${H} AND i % 20 <> 0 THEN d END, d, d - 20, now() FROM (SELECT i, ${H} + 40 - (i * 760 / ${Q.os}) d FROM ${serie(Q.os)}) x`);
  await sql(`INSERT INTO push_envios (id, empresa_id, usuario_id, tipo, chave, titulo, url, corpo, lido_em, criado_em) SELECT 'o-pus-'||i, ${E}, ${U}, 'os-concluida', 'o-pus-'||i, 'OS concluída '||i, '/ordens/o-os-'||(1 + i % ${Q.os}), 'Serviço concluído', CASE WHEN i > 100 THEN ${AGORA} END, ${AGORA} - i * interval '40 minutes' FROM ${serie(Q.os * 2)}`);
  await sql(`INSERT INTO tecnico_posicoes (id, empresa_id, tecnico_id, latitude, longitude, registrado_em, motivo) SELECT 'o-tp-'||i, ${E}, 'o-tec-'||i, -16.6 - i / 500.0, -49.2 - i / 700.0, ${AGORA}, 'TRABALHO' FROM ${serie(Q.tecnicos)}`);
  await sql("ANALYZE");
}
