/**
 * O tamanho de uma cliente grande em 5 anos: 60 mil contas, 20 mil OS com fotos e checklists, 1.500 clientes, 6 mil
 * equipamentos, 300 contratos com PMOC e 40 colaboradores. As contas e as baixas são as de `empresa-5-anos.ts` (o
 * esperado continua o de lá); aqui entram os vínculos e o que pesa em volta: fatura, contrato, visita, resposta, foto,
 * frota, folha, mensagens e históricos. Um cliente (o 1) concentra um décimo dos equipamentos e das OS, em 61 locais.
 *
 * Só em banco local de teste.
 */
import { DIAS_ATRAS, semear5Anos } from "./empresa-5-anos";

export const QTD_GRANDE = { clientes: 1500, equipamentos: 6000, os: 20_000, faturas: 12_000, orcamentos: 8000, produtos: 2000, movimentacoes: 40_000, tecnicos: 40, fornecedores: 400 } as const;
export const CONTRATOS = 300, LOCAIS = 2400, VEICULOS = 25;

type Banco = { $executeRawUnsafe: (sql: string) => Promise<unknown> };

export async function semearClienteGrande(db: Banco, p: { empresaId: string; usuarioId: string; hoje: string }) {
  const Q = QTD_GRANDE;
  await semear5Anos(db, p, Q);
  const E = `'${p.empresaId}'`, U = `'${p.usuarioId}'`, H = `date '${p.hoje}'`;
  const sql = (s: string) => db.$executeRawUnsafe(s);
  const serie = (n: number) => `generate_series(1, ${n}) i`;
  const n = (coluna: string, prefixo: string) => `substr(${coluna}, ${prefixo.length + 1})::int`;

  // Nomes que se repetem, com acento: é o que a pesquisa encontra numa empresa de verdade
  await sql(`UPDATE clientes SET nome = (ARRAY['Condomínio','Hospital','Escola','Supermercado','Clínica','Hotel','Farmácia','Padaria','Indústria','Associação'])[1 + ${n("id", "v-cli-")} % 10]
    ||' '||(ARRAY['São João','Goiânia','Boa Esperança','Conceição','Três Irmãos','Água Clara','Ipês','Araújo','Gonçalves','Horizonte','Santa Mônica'])[1 + ${n("id", "v-cli-")} % 11]||' '||lpad(substr(id, 7), 4, '0')
    WHERE empresa_id = ${E} AND id LIKE 'v-cli-%'`);
  await sql(`UPDATE tecnicos SET salario = 2400 + (${n("id", "v-tec-")} % 9) * 250, data_admissao = ${H} - ${DIAS_ATRAS} WHERE empresa_id = ${E} AND id LIKE 'v-tec-%'`);

  // Locais além da sede; os 60 primeiros são do cliente 1, que fica com um equipamento em cada dez
  await sql(`INSERT INTO unidades (id, empresa_id, cliente_id, nome, principal, cidade, estado, ativo, latitude, longitude, atualizado_em)
    SELECT 'v-uni-'||i, ${E}, 'v-cli-'||(CASE WHEN i <= ${Q.clientes + 60} THEN 1 ELSE 1 + (i * 7) % ${Q.clientes} END), 'Filial '||i, false, 'Goiânia', 'GO', true, -16.6 - (i % 100) / 1000.0, -49.2 - (i % 77) / 1000.0, now()
    FROM generate_series(${Q.clientes + 1}, ${LOCAIS}) i`);
  await sql(`UPDATE equipamentos SET unidade_id = 'v-uni-'||(CASE WHEN ${n("id", "v-equ-")} % 10 = 0 THEN ${Q.clientes + 1} + (${n("id", "v-equ-")} / 10) % 60 ELSE 1 + (${n("id", "v-equ-")} * 7) % ${LOCAIS} END),
    tipo_equipamento_id = (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = ${E} ORDER BY criado_em, id LIMIT 1) WHERE empresa_id = ${E} AND id LIKE 'v-equ-%'`);
  await sql(`INSERT INTO qrcodes (id, empresa_id, codigo, equipamento_id, token_publico, atualizado_em) SELECT 'v-qr-'||i, ${E}, 'V-QR-'||i, 'v-equ-'||i, 'v-qr-tk-'||i, now() FROM ${serie(Q.equipamentos)}`);

  await sql(`INSERT INTO contratos (id, empresa_id, cliente_id, numero, tipo, status, periodicidade, valor_mensal, data_inicio, data_fim, dia_faturamento, dia_vencimento, dia_fixo_mes, tipo_vencimento, recorrencia, forma_pagamento, categoria_id, conta_bancaria_id, criado_em, atualizado_em)
    SELECT 'v-con-'||i, ${E}, 'v-cli-'||i, 'CT-'||(10000 + i), 'MANUTENCAO_PREVENTIVA', 'ATIVO', 'MENSAL', 300 + i % 2500, ${H} - 30 * (6 + i % 48), ${H} + 30 * (i % 24) + 5, 5, 10, 10, 'DIA_FIXO_MES', false, 'PIX', 'v-cat-r-1', 'v-ban-1', ${H} - 900, now() FROM ${serie(CONTRATOS)}`);
  await sql(`INSERT INTO contrato_itens (id, contrato_id, descricao, quantidade, valor_unitario) SELECT 'v-ci-'||i, 'v-con-'||i, 'Manutenção preventiva', 1, 300 + i % 2500 FROM ${serie(CONTRATOS)}`);
  await sql(`INSERT INTO contratos_unidades (id, contrato_id, unidade_id) SELECT 'v-cu-'||u.id, 'v-con-'||${n("u.cliente_id", "v-cli-")}, u.id FROM unidades u WHERE u.empresa_id = ${E} AND u.id LIKE 'v-uni-%' AND ${n("u.cliente_id", "v-cli-")} <= ${CONTRATOS}`);

  // A OS é do equipamento dela; a de cliente com contrato, uma sim e uma não, é do contrato
  await sql(`UPDATE ordens_servico o SET equipamento_id = e.id, unidade_id = u.id, cliente_id = u.cliente_id, tipo_os_id = t.id,
      descricao = (ARRAY['Manutenção preventiva','Ar não gela','Vazamento de água','Instalação de split','Troca de compressor'])[1 + ${n("o.id", "v-os-")} % 5]||' '||${n("o.id", "v-os-")},
      contrato_id = CASE WHEN ${n("o.id", "v-os-")} % 2 = 0 AND ${n("u.cliente_id", "v-cli-")} <= ${CONTRATOS} THEN 'v-con-'||${n("u.cliente_id", "v-cli-")} END
    FROM equipamentos e, unidades u, (SELECT id, row_number() OVER (ORDER BY id) k FROM tipos_os WHERE empresa_id = ${E}) t
    WHERE o.empresa_id = ${E} AND o.id LIKE 'v-os-%' AND e.id = 'v-equ-'||(1 + ${n("o.id", "v-os-")} * 13 % ${Q.equipamentos}) AND u.id = e.unidade_id AND t.k = 1 + ${n("o.id", "v-os-")} % 5`);
  await sql(`UPDATE atividades_os a SET tipo_os_id = o.tipo_os_id, titulo = split_part(o.descricao, ' ', 1) FROM ordens_servico o WHERE o.id = a.ordem_servico_id AND a.empresa_id = ${E} AND a.id LIKE 'v-atv-%'`);
  // Os abertos têm visita marcada nas próximas semanas: é a Agenda da empresa
  await sql(`UPDATE atividades_os a SET data_agendada = ${H} + (${n("a.id", "v-atv-")} % 30 - 3) + time '11:00' + (${n("a.id", "v-atv-")} % 8) * interval '1 hour' FROM ordens_servico o
    WHERE o.id = a.ordem_servico_id AND a.empresa_id = ${E} AND a.id LIKE 'v-atv-%' AND o.status::text IN ('ABERTA','AGENDADA','PAUSADA')`);
  // De 1 a 4 equipamentos por visita: o da OS e os vizinhos do mesmo local
  await sql(`DELETE FROM atividade_equipamentos WHERE id LIKE 'v-ae-%'`);
  await sql(`INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito, feito_em)
    SELECT 'v-ae-'||a.id||'-'||e.id, a.id, e.id, a.status::text = 'CONCLUIDA', a.concluida_em
    FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id
      JOIN LATERAL (SELECT id FROM equipamentos x WHERE x.unidade_id = o.unidade_id ORDER BY (x.id = o.equipamento_id) DESC, x.id LIMIT 1 + ${n("a.id", "v-atv-")} % 4) e ON true
    WHERE a.empresa_id = ${E} AND a.id LIKE 'v-atv-%'`);
  await sql(`INSERT INTO checklist_respostas (id, empresa_id, atividade_id, equipamento_id, item_id, status, texto_item, respondido_em, atualizado_em)
    SELECT 'v-ck-'||ae.id||'-'||c.k, ${E}, ae.atividade_id, ae.equipamento_id, c.id, (CASE WHEN abs(hashtext(ae.id||c.k)) % 40 = 0 THEN 'ATENCAO' ELSE 'OK' END)::"RespostaChecklist", c.texto, ae.feito_em, now()
    FROM atividade_equipamentos ae, (SELECT i.id, i.texto, row_number() OVER (ORDER BY i.ordem, i.id) k FROM checklist_tipo_itens i
      WHERE i.tipo_equipamento_id = (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = ${E} ORDER BY criado_em, id LIMIT 1) AND i.tipo_resposta = 'OK_ATENCAO_NA') c
    WHERE ae.id LIKE 'v-ae-%' AND ae.feito AND c.k <= 8`);
  await sql(`INSERT INTO fotos_atendimento (id, empresa_id, atividade_id, equipamento_id, url, momento, chave_arquivo, chave_miniatura, tamanho, criado_em)
    SELECT 'v-fo-'||k||ae.id, ${E}, ae.atividade_id, ae.equipamento_id, '', (ARRAY['ANTES','DEPOIS'])[k]::"MomentoFoto", 'volume/'||k||ae.id, 'volume/m'||k||ae.id, 180000, ae.feito_em
    FROM atividade_equipamentos ae, generate_series(1, 2) k WHERE ae.id LIKE 'v-ae-%' AND ae.feito`);
  await sql(`INSERT INTO os_historico (id, ordem_servico_id, usuario_id, acao, criado_em)
    SELECT 'v-hi-'||k||o.id, o.id, ${U}, (ARRAY['OS criada','Visita agendada','OS concluída'])[k], o.criado_em + k * interval '1 day' FROM ordens_servico o, generate_series(1, 3) k WHERE o.empresa_id = ${E} AND o.id LIKE 'v-os-%' AND (k < 3 OR o.status::text = 'CONCLUIDA')`);
  await sql(`INSERT INTO os_aceites (id, empresa_id, ordem_servico_id, token, situacao, metodo, nome, avaliacao, confirmado_em, criado_em, atualizado_em)
    SELECT 'v-ac-'||o.id, ${E}, o.id, 'v-tk-'||o.id, 'CONFIRMADO', 'LOCAL', 'Responsável', 3 + ${n("o.id", "v-os-")} % 3, o.data_conclusao, o.data_conclusao, now() FROM ordens_servico o WHERE o.empresa_id = ${E} AND o.id LIKE 'v-os-%' AND o.status::text = 'CONCLUIDA'`);
  await sql(`INSERT INTO atividade_materiais (id, empresa_id, ordem_servico_id, atividade_id, produto_id, descricao, quantidade, client_id, baixado, atualizado_em)
    SELECT 'v-ma-'||a.id, ${E}, a.ordem_servico_id, a.id, 'v-pro-'||(1 + ${n("a.id", "v-atv-")} % ${Q.produtos}), 'Material', 1, 'v-ma-'||a.id, 1, now() FROM atividades_os a WHERE a.empresa_id = ${E} AND a.id LIKE 'v-atv-%' AND a.status::text = 'CONCLUIDA' AND ${n("a.id", "v-atv-")} % 2 = 0`);
  await sql(`INSERT INTO os_comentarios (id, empresa_id, ordem_servico_id, usuario_id, autor_nome, origem, texto, criado_em, lida_em)
    SELECT 'v-co-'||i, ${E}, 'v-os-'||i, ${U}, 'Marina', 'ESCRITORIO', 'Combinar horário com o cliente', o.criado_em, o.criado_em FROM ${serie(Q.os)} JOIN ordens_servico o ON o.id = 'v-os-'||i`);
  await sql(`UPDATE movimentacoes_estoque SET data = criado_em, custo_unitario = 10 + ${n("id", "v-mov-")} % 90 WHERE empresa_id = ${E} AND id LIKE 'v-mov-%'`);
  await sql(`UPDATE produtos SET valor_padrao = 10 + ${n("id", "v-pro-")} % 900, estoque_minimo = ${n("id", "v-pro-")} % 25, sku = 'SKU'||substr(id, 7),
    nome = (ARRAY['Capacitor','Compressor','Gás R410A','Filtro de ar','Tubulação de cobre','Válvula de expansão','Isolamento térmico'])[1 + ${n("id", "v-pro-")} % 7]||' '||lpad(substr(id, 7), 4, '0') WHERE empresa_id = ${E} AND id LIKE 'v-pro-%'`);

  // A fatura i cobra a OS 5i/3 (concluída e fora de contrato) ou a mensalidade; a conta 5i/2 é a cobrança dela, com o mesmo valor
  await sql(`UPDATE medicoes m SET cliente_id = coalesce(o.cliente_id, 'v-cli-'||(1 + ${n("m.id", "v-med-")} % ${CONTRATOS})), contrato_id = CASE WHEN o.id IS NULL THEN 'v-con-'||(1 + ${n("m.id", "v-med-")} % ${CONTRATOS}) END,
      tipo = (CASE WHEN o.id IS NULL THEN 'MENSAL_FIXO' ELSE 'ADICIONAL' END)::"TipoMedicao", valor_total = c.valor, valor_liquido = c.valor, data_vencimento = c.data_vencimento, criado_em = c.criado_em,
      mes = extract(month FROM c.data_vencimento)::int, ano = extract(year FROM c.data_vencimento)::int,
      status = (CASE WHEN c.status::text = 'CANCELADO' THEN 'CANCELADA' WHEN c.status::text = 'RECEBIDO' THEN 'PAGO' ELSE 'APROVADA' END)::"StatusMedicaoFin"
    FROM medicoes m2 JOIN contas_receber c ON c.id = 'v-cr-'||(${n("m2.id", "v-med-")} * 5 / 2) LEFT JOIN ordens_servico o ON o.id = 'v-os-'||(${n("m2.id", "v-med-")} * 5 / 3) AND o.contrato_id IS NULL AND o.status::text = 'CONCLUIDA'
    WHERE m2.id = m.id AND m.empresa_id = ${E} AND m.id LIKE 'v-med-%'`);
  await sql(`UPDATE contas_receber c SET medicao_id = m.id, cliente_id = m.cliente_id, contrato_id = m.contrato_id, ref_mes = m.mes, ref_ano = m.ano FROM medicoes m WHERE c.empresa_id = ${E} AND m.id LIKE 'v-med-%' AND c.id = 'v-cr-'||(${n("m.id", "v-med-")} * 5 / 2)`);
  await sql(`UPDATE medicao_itens x SET valor_unitario = m.valor_total, valor_total = m.valor_total, ordem_servico_id = CASE WHEN m.contrato_id IS NULL THEN 'v-os-'||(${n("m.id", "v-med-")} * 5 / 3) END FROM medicoes m WHERE m.id = x.medicao_id AND m.id LIKE 'v-med-%' AND m.empresa_id = ${E}`);
  await sql(`INSERT INTO notas_fiscais (id, empresa_id, medicao_id, cliente_id, origem, ambiente, status, grupo, valor_servicos, discriminacao, tomador_cpf_cnpj, tomador_nome, numero, autorizada_em, criado_em, atualizado_em)
    SELECT 'v-nf-'||m.id, ${E}, m.id, m.cliente_id, 'MEDICAO', 'PRODUCAO', 'CONCLUIDO', m.id, m.valor_total, 'Serviço de manutenção', '00000000000', 'Cliente', substr(m.id, 7), m.criado_em, m.criado_em, now() FROM medicoes m WHERE m.empresa_id = ${E} AND m.id LIKE 'v-med-%' AND m.status::text <> 'CANCELADA' AND ${n("m.id", "v-med-")} % 2 = 0`);

  // Centros de custo e o rateio de um terço das contas, dos dois lados
  await sql(`INSERT INTO centros_custo (id, empresa_id, nome, atualizado_em) SELECT 'v-cc-'||i, ${E}, 'Centro de operação '||i, now() FROM ${serie(12)}`);
  for (const [lado, tabela, cat, valor, prefixo] of [["receber", "contas_receber", "r", "valor", "v-cr-"], ["pagar", "contas_pagar", "d", "valor_total", "v-cp-"]] as const) {
    await sql(`INSERT INTO conta_${lado}_rateios (id, empresa_id, conta_${lado}_id, categoria_id, valor, percentual, ordem)
      SELECT 'v-ra-'||k||c.id, ${E}, c.id, 'v-cat-${cat}-'||(1 + (${n("c.id", prefixo)} + k) % 4), CASE k WHEN 0 THEN trunc(c.${valor} / 3, 2) ELSE c.${valor} - trunc(c.${valor} / 3, 2) END, CASE k WHEN 0 THEN 33.33 ELSE 66.67 END, k
      FROM ${tabela} c, generate_series(0, 1) k WHERE c.empresa_id = ${E} AND c.id LIKE '${prefixo}%' AND ${n("c.id", prefixo)} % 3 = 0`);
    await sql(`INSERT INTO conta_${lado}_rateio_centros (id, empresa_id, rateio_id, centro_custo_id, valor, percentual) SELECT 'v-rc-'||r.id, ${E}, r.id, 'v-cc-'||(1 + abs(hashtext(r.id)) % 12), r.valor, 100 FROM conta_${lado}_rateios r WHERE r.empresa_id = ${E} AND r.id LIKE 'v-ra-%'`);
    await sql(`INSERT INTO conta_${lado}_eventos (id, empresa_id, conta_${lado}_id, tipo, usuario_id, criado_em) SELECT 'v-ev-'||c.id, ${E}, c.id, 'CRIADA', ${U}, c.criado_em FROM ${tabela} c WHERE c.empresa_id = ${E} AND c.id LIKE '${prefixo}%'`);
  }
  await sql(`INSERT INTO transferencias_contas (id, empresa_id, conta_origem_id, conta_destino_id, data, valor, descricao, atualizado_em)
    SELECT 'v-tr-'||i, ${E}, 'v-ban-'||(1 + i % 3), 'v-ban-'||(1 + (i + 1) % 3), ${H} - i * 3, 500 + i, 'Transferência '||i, now() FROM ${serie(600)}`);
  await sql(`INSERT INTO extrato_importacoes (id, empresa_id, conta_bancaria_id, arquivo_nome, periodo_inicio, periodo_fim, itens_novos) SELECT 'v-imp-'||i, ${E}, 'v-ban-'||i, 'extrato.ofx', ${H} - ${DIAS_ATRAS}, ${H}, 18000 FROM ${serie(3)}`);
  await sql(`INSERT INTO extrato_itens (id, empresa_id, conta_bancaria_id, importacao_id, data, valor, descricao, id_banco, situacao)
    SELECT 'v-ext-'||i, ${E}, 'v-ban-'||(1 + i % 3), 'v-imp-'||(1 + i % 3), ${H} - (i * ${DIAS_ATRAS} / 54000), CASE WHEN i % 2 = 0 THEN 100 + i % 700 ELSE -(50 + i % 500) END, CASE WHEN i % 2 = 0 THEN 'PIX RECEBIDO ' ELSE 'PAGAMENTO ' END||i, 'v-fit-'||i, CASE WHEN i <= 900 THEN 'PENDENTE' ELSE 'ARQUIVADO' END FROM ${serie(54000)}`);

  // Um PMOC por contrato: os equipamentos da sede do cliente, visita mensal, dois anos feitos e um previsto
  await sql(`INSERT INTO pmocs (id, empresa_id, cliente_id, unidade_id, nome, data_inicio, data_expiracao, status, contrato_id, criado_em, atualizado_em)
    SELECT 'v-pm-'||i, ${E}, 'v-cli-'||i, 'v-uni-'||i, 'PMOC '||i, ${H} - 720, ${H} + 360, 'PUBLICADO', 'v-con-'||i, ${H} - 720, now() FROM ${serie(CONTRATOS)}`);
  await sql(`INSERT INTO pmoc_equipamentos (id, pmoc_id, equipamento_id) SELECT 'v-pe-'||e.id, 'v-pm-'||${n("e.unidade_id", "v-uni-")}, e.id FROM equipamentos e WHERE e.empresa_id = ${E} AND e.unidade_id LIKE 'v-uni-%' AND ${n("e.unidade_id", "v-uni-")} <= ${CONTRATOS}`);
  await sql(`INSERT INTO pmoc_cronogramas (id, pmoc_id, tipo_equipamento_id, tipo_os_id, data_inicio, intervalo_meses, dia_execucao, tecnico_id, atualizado_em)
    SELECT 'v-pc-'||i, 'v-pm-'||i, (SELECT id FROM tipos_equipamento_custom WHERE empresa_id = ${E} ORDER BY criado_em, id LIMIT 1), (SELECT min(id) FROM tipos_os WHERE empresa_id = ${E}), ${H} - 720, 1, 1 + i % 28, 'v-tec-'||(1 + i % ${Q.tecnicos}), now() FROM ${serie(CONTRATOS)}`);
  await sql(`INSERT INTO pmoc_execucoes (id, pmoc_id, cronograma_id, equipamento_id, periodo, data_prevista)
    SELECT 'v-px-'||k||pe.id, pe.pmoc_id, 'v-pc-'||substr(pe.pmoc_id, 6), pe.equipamento_id, to_char(m, 'YYYY-MM'), m + (${n("pe.pmoc_id", "v-pm-")} % 28) * interval '1 day' + interval '12 hours'
    FROM pmoc_equipamentos pe, generate_series(-24, 11) k, LATERAL (SELECT date_trunc('month', ${H}) + k * interval '1 month' m) d WHERE pe.id LIKE 'v-pe-%'`);
  // A execução passada aponta para uma OS concluída do mesmo equipamento, quando há
  await sql(`UPDATE pmoc_execucoes x SET ordem_servico_id = o.id FROM (SELECT equipamento_id, max(id) id FROM ordens_servico WHERE empresa_id = ${E} AND id LIKE 'v-os-%' AND status::text = 'CONCLUIDA' GROUP BY 1) o WHERE x.id LIKE 'v-px-%' AND x.data_prevista < ${H} AND o.equipamento_id = x.equipamento_id`);
  await sql(`INSERT INTO pmoc_ocorrencias (id, empresa_id, pmoc_id, equipamento_id, cliente_id, unidade_id, data, descricao, gravidade, situacao, resolvida_em, resolucao, atualizado_em)
    SELECT 'v-po-'||i, ${E}, 'v-pm-'||(1 + i % ${CONTRATOS}), null, 'v-cli-'||(1 + i % ${CONTRATOS}), 'v-uni-'||(1 + i % ${CONTRATOS}), ${H} - i % 700, 'Isolamento ressecado '||i, (ARRAY['BAIXA','MEDIA','ALTA'])[1 + i % 3], CASE WHEN i % 10 = 0 THEN 'ABERTA' ELSE 'RESOLVIDA' END, CASE WHEN i % 10 <> 0 THEN ${H} - i % 700 + 5 END, CASE WHEN i % 10 <> 0 THEN 'Trocado' END, now() FROM ${serie(3000)}`);
  await sql(`INSERT INTO arts (id, empresa_id, cliente_id, numero, inicio, termino, criado_em, atualizado_em) SELECT 'v-art-'||i, ${E}, 'v-cli-'||i, 'ART-'||i, ${H} - 330 - i % 30, ${H} + 35 - i % 60, ${H} - 330, now() FROM ${serie(CONTRATOS)}`);
  await sql(`INSERT INTO retornos_programados (id, empresa_id, cliente_id, unidade_id, data_prevista, criado_por_nome, atualizado_em) SELECT 'v-ret-'||i, ${E}, 'v-cli-'||(1 + i % ${Q.clientes}), 'v-uni-'||(1 + i % ${Q.clientes}), ${H} - 60 + i % 240, 'Marina', now() FROM ${serie(2000)}`);

  // Vendas: item, data e comissão
  await sql(`INSERT INTO orcamento_servicos (id, orcamento_id, descricao, valor_unitario, valor_total) SELECT 'v-osv-'||i, 'v-orc-'||i, 'Instalação de split', 500 + i % 800, 500 + i % 800 FROM ${serie(Q.orcamentos)}`);
  await sql(`UPDATE orcamentos SET data_orcamento = criado_em::date, data_venda = CASE WHEN status = 'APROVADO' THEN criado_em::date + 3 END, total_servicos = total_geral, vendedor_id = ${U} WHERE id LIKE 'v-orc-%' AND empresa_id = ${E}`);
  await sql(`INSERT INTO comissoes (id, empresa_id, orcamento_id, usuario_id, beneficiario_nome, item_tipo, item_id, descricao, quantidade, regra_descricao, base, base_valor, taxa, valor, quando, criado_em)
    SELECT 'v-cm-'||o.id, ${E}, o.id, ${U}, 'Marina', 'SERVICO', 'v-osv-'||substr(o.id, 7), 'Instalação de split', 1, '3% da venda', 'VENDA', o.total_geral, 3, round(o.total_geral * 0.03, 2), 'APROVACAO', o.criado_em FROM orcamentos o WHERE o.empresa_id = ${E} AND o.id LIKE 'v-orc-%' AND o.status = 'APROVADO'`);
  await sql(`INSERT INTO comissao_lancamentos (id, empresa_id, comissao_id, usuario_id, tipo, valor, data, motivo, criado_em) SELECT 'v-cl-'||c.id, ${E}, c.id, ${U}, 'LIBERACAO', c.valor, c.criado_em, 'Venda aprovada', c.criado_em FROM comissoes c WHERE c.empresa_id = ${E} AND c.id LIKE 'v-cm-%'`);

  // Frota, despesas de campo, folha e obras
  await sql(`INSERT INTO veiculos (id, empresa_id, placa, modelo, quilometragem_atual, responsavel_id, seguro_vencimento, atualizado_em) SELECT 'v-ve-'||i, ${E}, 'VOL'||(1000 + i), 'Fiorino', 90000 + i, 'v-tec-'||i, ${H} + i, now() FROM ${serie(VEICULOS)}`);
  await sql(`INSERT INTO checklist_templates (id, empresa_id, nome) VALUES ('v-ct', ${E}, 'Vistoria diária')`);
  await sql(`INSERT INTO checklist_preenchidos (id, empresa_id, veiculo_id, template_id, colaborador_id, status, criado_em) SELECT 'v-cp-'||v||'-'||d, ${E}, 'v-ve-'||v, 'v-ct', 'v-tec-'||v, 'CONCLUIDO', ${H} - d + time '10:30' FROM generate_series(1, ${VEICULOS}) v, generate_series(0, ${DIAS_ATRAS - 1}) d WHERE extract(isodow FROM ${H} - d) < 6`);
  await sql(`INSERT INTO veiculo_hodometros (id, empresa_id, veiculo_id, tecnico_id, checklist_id, dia, quilometragem, lido_em) SELECT 'v-ho-'||c.id, ${E}, c.veiculo_id, c.colaborador_id, c.id, c.criado_em::date, 90000 - (${H} - c.criado_em::date) * 45, c.criado_em FROM checklist_preenchidos c WHERE c.empresa_id = ${E} AND c.id LIKE 'v-cp-%'`);
  await sql(`INSERT INTO despesas_campo (id, empresa_id, tecnico_id, usuario_id, ordem_servico_id, categoria, valor, data, descricao, pagamento, status, decidido_em, client_id, atualizado_em)
    SELECT 'v-dc-'||i, ${E}, 'v-tec-'||(1 + i % ${Q.tecnicos}), ${U}, 'v-os-'||(2 * i), 'Combustível', 20 + i % 180, o.criado_em::date + 1, 'Abastecimento', 'EMPRESA', CASE WHEN i > 9900 THEN 'PENDENTE' ELSE 'APROVADA' END, CASE WHEN i <= 9900 THEN o.criado_em + interval '2 days' END, 'v-dc-'||i, now() FROM ${serie(10_000)} JOIN ordens_servico o ON o.id = 'v-os-'||(2 * i)`);
  await sql(`INSERT INTO colaborador_folha (id, empresa_id, colaborador_id, vale_transporte, vale_alimentacao, atualizado_em) SELECT 'v-cf-'||i, ${E}, 'v-tec-'||i, 200, 500, now() FROM ${serie(Q.tecnicos)}`);
  await sql(`INSERT INTO folha_snapshots (id, empresa_id, competencia, colaborador_id, nome, regime, base, adicionais, encargos, beneficios, descontos, custo_total, horas_mes, custo_hora, criado_em)
    SELECT 'v-fs-'||i||'-'||k, ${E}, to_char(${H} - k * interval '1 month', 'YYYY-MM'), t.id, t.nome, 'CLT', t.salario, 0, round(t.salario * 0.35, 2), 700, 0, t.salario + round(t.salario * 0.35, 2) + 700, 220, round((t.salario + round(t.salario * 0.35, 2) + 700) / 220, 2), ${H} - k * interval '1 month'
    FROM ${serie(Q.tecnicos)} JOIN tecnicos t ON t.id = 'v-tec-'||i, generate_series(1, 58) k`);
  await sql(`INSERT INTO projetos (id, empresa_id, numero, titulo, cliente_id, unidade_id, data_inicio, data_fim, valor_fechado, criado_em, atualizado_em) SELECT 'v-prj-'||i, ${E}, 'OB-'||(1000 + i), 'Obra '||i, 'v-cli-'||i, 'v-uni-'||i, ${H} - i * 9, ${H} - i * 9 + 120, 50000 + i * 100, ${H} - i * 9, now() FROM ${serie(200)}`);
  await sql(`UPDATE contas_pagar SET projeto_id = 'v-prj-'||(1 + ${n("id", "v-cp-")} % 200) WHERE empresa_id = ${E} AND id LIKE 'v-cp-%' AND ${n("id", "v-cp-")} % 20 = 0`);
  await sql(`INSERT INTO tecnico_posicoes (id, empresa_id, tecnico_id, latitude, longitude, registrado_em, motivo) SELECT 'v-tp-'||i, ${E}, 'v-tec-'||i, -16.6 - i / 500.0, -49.2 - i / 700.0, now(), 'TRABALHO' FROM ${serie(Q.tecnicos)}`);

  // Registros que só crescem
  await sql(`INSERT INTO push_envios (id, empresa_id, usuario_id, tipo, chave, titulo, url, corpo, lido_em, criado_em)
    SELECT 'v-pus-'||i, ${E}, ${U}, (ARRAY['os-concluida','conta-vencida','orcamento-aprovado','nova-os'])[1 + i % 4], 'v-ch-'||i, 'OS concluída '||i, '/ordens/v-os-'||(1 + i % ${Q.os}), 'Serviço concluído', CASE WHEN i > 200 THEN now() END, now() - i * interval '40 minutes' FROM ${serie(40_000)}`);
  await sql(`INSERT INTO email_logs (id, empresa_id, para, assunto, referencia_id, referencia_tipo, status, enviado_em) SELECT 'v-em-'||i, ${E}, 'cliente@exemplo.invalid', 'Fatura', 'v-med-'||(1 + i % ${Q.faturas}), 'medicao', 'ENVIADO', ${H} - i * ${DIAS_ATRAS} / 30000 FROM ${serie(30_000)}`);
  await sql(`INSERT INTO interacoes_cliente (id, empresa_id, cliente_id, usuario_id, tipo, descricao, criado_em) SELECT 'v-in-'||i, ${E}, 'v-cli-'||(1 + i % ${Q.clientes}), ${U}, 'LIGACAO', 'Contato', ${H} - i % ${DIAS_ATRAS} FROM ${serie(10_000)}`);
  await sql("ANALYZE");
}
