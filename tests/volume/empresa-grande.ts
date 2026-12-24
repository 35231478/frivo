/**
 * Empresa com 5 anos de movimento, gravada por fórmula (generate_series) para conferir totais e medir tempo:
 * 3.000 clientes, 8.000 equipamentos, 10.000 OS (uma atividade cada), 30.000 contas a receber e 30.000 a pagar com as
 * baixas, 3.000 faturas, 4.000 orçamentos, 2.000 produtos e 20.000 movimentações de estoque.
 *
 * O esperado (`esperado`) é calculado aqui em centavos, num laço à parte do SQL: quem compara não usa o código do sistema.
 * Só em banco local de teste.
 */
export const QTD = { clientes: 5000, equipamentos: 12_000, os: 30_000, lancamentos: 30_000, faturas: 6000, orcamentos: 9000, produtos: 8000, movimentacoes: 40_000, tecnicos: 40, fornecedores: 1000 } as const;
/** Dias para trás do primeiro lançamento e o alcance total em dias (os últimos 60 vencem depois de hoje) */
export const DIAS_ATRAS = 1095;
export const ALCANCE = 1156;
/** Vencimento do lançamento `i` (1 a 30.000), em dias a partir de hoje */
export const diaDoLancamento = (i: number) => Math.floor(((i - 1) * ALCANCE) / QTD.lancamentos) - DIAS_ATRAS;

export type Lado = "receber" | "pagar";
export type Situacao = "cancelada" | "aVencer" | "vencida" | "parcial" | "paga";
export const centavos = (lado: Lado, i: number) => (lado === "receber" ? 10_000 + (i % 700) * 100 + (i % 97) : 5_000 + (i % 500) * 100 + (i % 89));
export function situacao(i: number): Situacao {
  if (i % 50 === 7) return "cancelada";
  if (diaDoLancamento(i) >= 0) return "aVencer";
  if (i % 25 === 0) return "vencida";
  if (i % 40 === 1) return "parcial";
  return "paga";
}
/** O que já entrou (ou saiu) do lançamento, em centavos: a parcial leva a metade, sem a fração */
export const baixado = (lado: Lado, i: number) => { const s = situacao(i); return s === "paga" ? centavos(lado, i) : s === "parcial" ? Math.floor(centavos(lado, i) / 2) : 0; };

export type Soma = { quantidade: number; valor: number; baixado: number; aberto: number };
/** Soma em reais dos lançamentos que passam no filtro (sem as canceladas) */
export function esperado(lado: Lado, filtro: (i: number, dia: number, s: Situacao) => boolean = () => true): Soma {
  let quantidade = 0, valor = 0, pago = 0;
  for (let i = 1; i <= QTD.lancamentos; i++) {
    const s = situacao(i);
    if (s === "cancelada" || !filtro(i, diaDoLancamento(i), s)) continue;
    quantidade++; valor += centavos(lado, i); pago += baixado(lado, i);
  }
  return { quantidade, valor: valor / 100, baixado: pago / 100, aberto: (valor - pago) / 100 };
}

type Banco = { $executeRawUnsafe: (sql: string) => Promise<unknown> };

/** Grava os 5 anos na empresa `empresaId`. `hoje` é o dia civil (AAAA-MM-DD). Os ids levam o prefixo `v-`. */
export async function semearGrande(db: Banco, p: { empresaId: string; usuarioId: string; hoje: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.hoje) || /'/.test(p.empresaId + p.usuarioId)) throw new Error("parâmetro inválido");
  const E = `'${p.empresaId}'`, U = `'${p.usuarioId}'`, H = `date '${p.hoje}'`;
  const sql = (s: string) => db.$executeRawUnsafe(s);
  const serie = (n: number) => `generate_series(1, ${n}) i`;

  await sql(`INSERT INTO contas_bancarias (id, empresa_id, nome, saldo_inicial, saldo_inicial_em, atualizado_em)
    SELECT 'v-ban-'||i, ${E}, 'Banco Volume '||i, 1000, ${H} - ${DIAS_ATRAS + 5}, now() FROM ${serie(3)}`);
  await sql(`INSERT INTO categorias_financeiras (id, empresa_id, nome, tipo)
    SELECT 'v-cat-r-'||i, ${E}, 'Receita Volume '||i, 'RECEITA' FROM ${serie(4)}`);
  await sql(`INSERT INTO categorias_financeiras (id, empresa_id, nome, tipo)
    SELECT 'v-cat-d-'||i, ${E}, 'Despesa Volume '||i, 'DESPESA' FROM ${serie(4)}`);
  await sql(`INSERT INTO fornecedores (id, empresa_id, nome, atualizado_em)
    SELECT 'v-for-'||i, ${E}, 'Refrigeração '||lpad(i::text, 4, '0'), now() FROM ${serie(QTD.fornecedores)}`);
  await sql(`INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, ativo, atualizado_em)
    SELECT 'v-tec-'||i, ${E}, 'Colaborador Volume '||lpad(i::text, 2, '0'), 'V'||i, '62900000000', true, now() FROM ${serie(QTD.tecnicos)}`);
  await sql(`INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, cidade, estado, ativo, criado_em, atualizado_em)
    SELECT 'v-cli-'||i, ${E}, (ARRAY['Condomínio','Hospital','Escola','Supermercado','Clínica','Hotel','Farmácia','Padaria','Indústria','Associação'])[1 + i % 10]||' '||(ARRAY['São João','Goiânia','Boa Esperança','Conceição','Três Irmãos','Água Clara','Ipês','Araújo','Gonçalves','Horizonte','Santa Mônica'])[1 + i % 11]||' '||lpad(i::text, 4, '0'), 'V'||i, (ARRAY['Goiânia','Anápolis','Brasília'])[1 + i % 3], 'GO', true,
      ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${QTD.clientes}), now() FROM ${serie(QTD.clientes)}`);
  await sql(`INSERT INTO unidades (id, empresa_id, cliente_id, nome, principal, cidade, estado, ativo, latitude, longitude, atualizado_em)
    SELECT 'v-uni-'||i, ${E}, 'v-cli-'||i, 'Sede', true, 'Goiânia', 'GO', true, -16.6 - (i % 100) / 1000.0, -49.2 - (i % 77) / 1000.0, now() FROM ${serie(QTD.clientes)}`);
  await sql(`INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, nome, patrimonio, ativo, criado_em, atualizado_em)
    SELECT 'v-equ-'||i, ${E}, 'v-uni-'||(1 + i % ${QTD.clientes}), 'AR_CONDICIONADO_SPLIT', 'Marca '||(i % 12), 'Modelo '||(i % 60), 'Split '||lpad(i::text, 4, '0'), 'VOL-'||i, true,
      ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${QTD.equipamentos}), now() FROM ${serie(QTD.equipamentos)}`);

  await sql(`INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, unidade_id, criado_por_id, equipamento_id, status, descricao, prazo_execucao, data_conclusao, criado_em, atualizado_em)
    SELECT 'v-os-'||i, ${E}, 'OS-'||(100000 + i), 'v-cli-'||(1 + i % ${QTD.clientes}), 'v-uni-'||(1 + i % ${QTD.clientes}), ${U}, 'v-equ-'||(CASE WHEN i % ${QTD.clientes} = 0 THEN ${QTD.clientes} ELSE i % ${QTD.clientes} END),
      (CASE WHEN i % 30 = 0 THEN 'CANCELADA' WHEN i > 29400 THEN (ARRAY['ABERTA','AGENDADA','EM_ANDAMENTO','PAUSADA'])[1 + i % 4] ELSE 'CONCLUIDA' END)::"StatusOS",
      (ARRAY['Manutenção preventiva','Ar não gela','Vazamento de água','Instalação de split','Troca de compressor'])[1 + i % 5]||' '||i, d + 10, CASE WHEN i % 30 <> 0 AND i <= 29400 THEN d + 3 + time '15:00' END, d + time '12:00', now()
    FROM (SELECT i, ${H} - ${DIAS_ATRAS} + ((i - 1) * ${DIAS_ATRAS + 1} / ${QTD.os}) d FROM ${serie(QTD.os)}) x`);
  await sql(`INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, titulo, tecnico_id, status, data_agendada, iniciada_em, concluida_em, duracao_min, criado_em, atualizado_em)
    SELECT 'v-atv-'||substr(o.id, 6), ${E}, o.id, 'Manutenção', 'v-tec-'||(1 + substr(o.id, 6)::int % ${QTD.tecnicos}),
      (CASE o.status::text WHEN 'CONCLUIDA' THEN 'CONCLUIDA' WHEN 'CANCELADA' THEN 'CANCELADA' WHEN 'EM_ANDAMENTO' THEN 'EM_ANDAMENTO' ELSE 'AGENDADA' END)::"StatusAtividade",
      o.criado_em + interval '1 day', CASE WHEN o.status::text IN ('CONCLUIDA','EM_ANDAMENTO') THEN o.criado_em + interval '1 day' END,
      CASE WHEN o.status::text = 'CONCLUIDA' THEN o.criado_em + interval '1 day 2 hours' END, 120, o.criado_em, now()
    FROM ordens_servico o WHERE o.id LIKE 'v-os-%' AND o.empresa_id = ${E}`);
  await sql(`INSERT INTO atividade_tecnicos (atividade_id, tecnico_id) SELECT id, tecnico_id FROM atividades_os WHERE id LIKE 'v-atv-%' AND empresa_id = ${E}`);
  await sql(`INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id)
    SELECT 'v-ae-'||a.id, a.id, o.equipamento_id FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id WHERE a.id LIKE 'v-atv-%' AND a.empresa_id = ${E}`);

  const base = (cent: string) => `(SELECT i, dia, cent, s, CASE s WHEN 'paga' THEN cent WHEN 'parcial' THEN cent / 2 ELSE 0 END pago FROM (
    SELECT i, ${H} + q dia, ${cent} cent, CASE WHEN i % 50 = 7 THEN 'cancelada' WHEN q >= 0 THEN 'aVencer' WHEN i % 25 = 0 THEN 'vencida' WHEN i % 40 = 1 THEN 'parcial' ELSE 'paga' END s
    FROM (SELECT i, ((i - 1) * ${ALCANCE} / ${QTD.lancamentos}) - ${DIAS_ATRAS} q FROM ${serie(QTD.lancamentos)}) a) b) c`;
  const receber = base("(10000 + (i % 700) * 100 + i % 97)"), pagar = base("(5000 + (i % 500) * 100 + i % 89)");
  await sql(`INSERT INTO contas_receber (id, empresa_id, cliente_id, numero, descricao, valor, valor_recebido, status, data_vencimento, data_recebimento, data_competencia, forma_pagamento, categoria_id, conta_bancaria_id, criado_em, atualizado_em)
    SELECT 'v-cr-'||i, ${E}, 'v-cli-'||(1 + i % ${QTD.clientes}), 'CR-'||(100000 + i), (ARRAY['Manutenção preventiva','Instalação de split','Serviço de limpeza química','Peças e materiais','Locação de chiller'])[1 + i % 5]||' '||i, cent / 100.0, pago / 100.0,
      (CASE s WHEN 'cancelada' THEN 'CANCELADO' WHEN 'aVencer' THEN 'A_RECEBER' WHEN 'paga' THEN 'RECEBIDO' ELSE 'ATRASADO' END)::"StatusContaReceber",
      dia, CASE WHEN s = 'paga' THEN dia END, dia, 'PIX', 'v-cat-r-'||(1 + i % 4), 'v-ban-'||(1 + i % 3), dia - 20, now() FROM ${receber}`);
  await sql(`INSERT INTO conta_receber_recebimentos (id, empresa_id, conta_receber_id, valor, data, forma_pagamento, conta_bancaria_id, criado_em)
    SELECT 'v-rec-'||i, ${E}, 'v-cr-'||i, pago / 100.0, dia, 'PIX', 'v-ban-'||(1 + i % 3), dia FROM ${receber} WHERE pago > 0`);
  await sql(`INSERT INTO contas_pagar (id, empresa_id, numero, fornecedor_id, fornecedor, descricao, valor_total, valor_pago, saldo_restante, status, data_vencimento, data_pagamento, data_competencia, forma_pagamento, categoria_id, conta_bancaria_id, criado_em, atualizado_em)
    SELECT 'v-cp-'||i, ${E}, 'CP-'||(100000 + i), 'v-for-'||(1 + i % ${QTD.fornecedores}), 'Refrigeração '||lpad((1 + i % ${QTD.fornecedores})::text, 4, '0'), (ARRAY['Compra de gás','Combustível','Aluguel do galpão','Material de instalação','Energia elétrica'])[1 + i % 5]||' '||i, cent / 100.0, pago / 100.0, (cent - pago) / 100.0,
      (CASE s WHEN 'cancelada' THEN 'CANCELADO' WHEN 'aVencer' THEN 'PENDENTE' WHEN 'paga' THEN 'PAGO_TOTAL' WHEN 'parcial' THEN 'PAGO_PARCIAL' ELSE 'VENCIDO' END)::"StatusContaPagar",
      dia, CASE WHEN s = 'paga' THEN dia END, dia, 'PIX', 'v-cat-d-'||(1 + i % 4), 'v-ban-'||(1 + i % 3), dia - 20, now() FROM ${pagar}`);
  await sql(`INSERT INTO pagamentos_conta_pagar (id, conta_pagar_id, valor, data_pagamento, forma_pagamento, conta_bancaria_id, criado_em)
    SELECT 'v-pag-'||i, 'v-cp-'||i, pago / 100.0, dia, 'PIX', 'v-ban-'||(1 + i % 3), dia FROM ${pagar} WHERE pago > 0`);

  await sql(`INSERT INTO medicoes (id, empresa_id, cliente_id, numero, token_publico, tipo, mes, ano, status, valor_total, valor_liquido, data_vencimento, criado_em, atualizado_em)
    SELECT 'v-med-'||i, ${E}, 'v-cli-'||(1 + i % ${QTD.clientes}), 'MED-'||(100000 + i), 'v-tok-med-'||i, 'ADICIONAL', extract(month FROM d)::int, extract(year FROM d)::int, 'APROVADA', 200 + i % 90, 200 + i % 90, d + 20, d, now()
    FROM (SELECT i, ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${QTD.faturas}) d FROM ${serie(QTD.faturas)}) x`);
  await sql(`INSERT INTO medicao_itens (id, medicao_id, descricao, valor_unitario, valor_total) SELECT 'v-mi-'||i, 'v-med-'||i, 'Serviço', 200 + i % 90, 200 + i % 90 FROM ${serie(QTD.faturas)}`);
  await sql(`INSERT INTO orcamentos (id, empresa_id, codigo, nome, cliente_id, criado_por_id, status, total_geral, token_publico, validade_em, criado_em, atualizado_em)
    SELECT 'v-orc-'||i, ${E}, 'ORC-'||(100000 + i), 'Orçamento de volume '||i, 'v-cli-'||(1 + i % ${QTD.clientes}), ${U}, (ARRAY['ENVIADO','APROVADO','REPROVADO','RASCUNHO'])[1 + i % 4]::"StatusOrcamento", 500 + i % 800, 'v-tok-orc-'||i, d + 30, d, now()
    FROM (SELECT i, ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${QTD.orcamentos}) d FROM ${serie(QTD.orcamentos)}) x`);
  await sql(`INSERT INTO produtos (id, empresa_id, nome, codigo, sku, valor_padrao, estoque_minimo, saldo) SELECT 'v-pro-'||i, ${E}, (ARRAY['Capacitor','Compressor','Gás R410A','Filtro de ar','Tubulação de cobre','Válvula de expansão','Isolamento térmico'])[1 + i % 7]||' '||lpad(i::text, 4, '0'), 100000 + i, 'SKU'||i, 10 + i % 900, i % 9, ${QTD.movimentacoes / QTD.produtos} FROM ${serie(QTD.produtos)}`);
  await sql(`INSERT INTO movimentacoes_estoque (id, empresa_id, produto_id, tipo, origem, quantidade, saldo_apos, criado_em)
    SELECT 'v-mov-'||i, ${E}, 'v-pro-'||(1 + i % ${QTD.produtos}), 'ENTRADA', 'ENTRADA_MANUAL', 1, 1 + (i - 1) / ${QTD.produtos}, ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${QTD.movimentacoes}) FROM ${serie(QTD.movimentacoes)}`);
  // Centros de custo, rateio de um terço das contas a receber e contratos com as faturas do ano
  await sql(`INSERT INTO centros_custo (id, empresa_id, nome, atualizado_em) SELECT 'v-cc-'||i, ${E}, 'Centro de operação '||i, now() FROM ${serie(12)}`);
  await sql(`INSERT INTO conta_receber_rateios (id, empresa_id, conta_receber_id, categoria_id, valor, percentual, ordem)
    SELECT 'v-rat-'||k||'-'||i, ${E}, 'v-cr-'||i, 'v-cat-r-'||(1 + (i + k) % 4), CASE k WHEN 0 THEN trunc(c.valor / 2, 2) ELSE c.valor - trunc(c.valor / 2, 2) END, 50, k
    FROM generate_series(3, ${QTD.lancamentos}, 3) i JOIN contas_receber c ON c.id = 'v-cr-'||i, generate_series(0, 1) k`);
  await sql(`INSERT INTO conta_receber_rateio_centros (id, empresa_id, rateio_id, centro_custo_id, valor, percentual)
    SELECT 'v-rc-'||r.id, ${E}, r.id, 'v-cc-'||(1 + abs(hashtext(r.id)) % 12), r.valor, 100 FROM conta_receber_rateios r WHERE r.id LIKE 'v-rat-%'`);
  await sql(`INSERT INTO contratos (id, empresa_id, cliente_id, numero, tipo, status, periodicidade, valor_mensal, data_inicio, data_fim, dia_faturamento, dia_vencimento, dia_fixo_mes, tipo_vencimento, recorrencia, forma_pagamento, categoria_id, conta_bancaria_id, criado_em, atualizado_em)
    SELECT 'v-con-'||i, ${E}, 'v-cli-'||i, 'CT-'||(10000 + i), 'MANUTENCAO_PREVENTIVA', (CASE WHEN i % 10 = 0 THEN 'ENCERRADO' ELSE 'ATIVO' END)::"StatusContrato", 'MENSAL', 300 + i % 2500,
      ${H} - 30 * (6 + i % 28), ${H} + 30 * (i % 24) - 60, 5, 10, 10, 'DIA_FIXO_MES', true, 'PIX', 'v-cat-r-1', 'v-ban-1', ${H} - 900, now() FROM ${serie(1000)}`);
  await sql(`INSERT INTO contrato_itens (id, contrato_id, descricao, quantidade, valor_unitario) SELECT 'v-ci-'||i, 'v-con-'||i, 'Manutenção preventiva', 1, 300 + i % 2500 FROM ${serie(1000)}`);
  await sql(`UPDATE medicoes SET contrato_id = 'v-con-'||(1 + substr(id, 7)::int % 1000), cliente_id = 'v-cli-'||(1 + substr(id, 7)::int % 1000), tipo = 'MENSAL_FIXO' WHERE id LIKE 'v-med-%' AND substr(id, 7)::int % 2 = 0 AND empresa_id = ${E}`);
  await sql(`UPDATE ordens_servico SET contrato_id = 'v-con-'||(1 + substr(id, 6)::int % 1000), cliente_id = 'v-cli-'||(1 + substr(id, 6)::int % 1000), unidade_id = 'v-uni-'||(1 + substr(id, 6)::int % 1000) WHERE id LIKE 'v-os-%' AND substr(id, 6)::int % 3 = 0 AND empresa_id = ${E}`);
  // Itens dos orçamentos, e a data da venda nos aprovados
  await sql(`INSERT INTO orcamento_servicos (id, orcamento_id, descricao, valor_unitario, valor_total) SELECT 'v-os1-'||i, 'v-orc-'||i, 'Instalação de split', 500 + i % 800, 500 + i % 800 FROM ${serie(QTD.orcamentos)}`);
  await sql(`UPDATE orcamentos SET data_orcamento = criado_em::date, data_venda = CASE WHEN status = 'APROVADO' THEN criado_em::date + 3 END, total_servicos = total_geral WHERE id LIKE 'v-orc-%' AND empresa_id = ${E}`);
  // Extrato do banco: um ano, 3 contas, 12 mil linhas, 1.500 por conciliar (as dos últimos 60 dias)
  await sql(`INSERT INTO extrato_importacoes (id, empresa_id, conta_bancaria_id, arquivo_nome, periodo_inicio, periodo_fim, itens_novos) SELECT 'v-imp-'||i, ${E}, 'v-ban-'||i, 'extrato.ofx', ${H} - 365, ${H}, 4000 FROM ${serie(3)}`);
  await sql(`INSERT INTO extrato_itens (id, empresa_id, conta_bancaria_id, importacao_id, data, valor, descricao, id_banco, situacao)
    SELECT 'v-ext-'||i, ${E}, 'v-ban-'||(1 + i % 3), 'v-imp-'||(1 + i % 3), ${H} - (i * 365 / 12000), CASE WHEN i % 2 = 0 THEN (10000 + (i % 700) * 100 + i % 97) / 100.0 ELSE -(5000 + (i % 500) * 100 + i % 89) / 100.0 END,
      CASE WHEN i % 2 = 0 THEN 'PIX RECEBIDO ' ELSE 'PAGAMENTO ' END||i, 'v-fit-'||i, CASE WHEN i <= 1500 THEN 'PENDENTE' ELSE 'ARQUIVADO' END FROM ${serie(12000)}`);
  await sql(`INSERT INTO push_envios (id, empresa_id, usuario_id, tipo, chave, titulo, url, corpo, lido_em, criado_em)
    SELECT 'v-pus-'||i, ${E}, ${U}, (ARRAY['os-concluida','conta-vencida','orcamento-aprovado','nova-os'])[1 + i % 4], 'v-ch-'||i, 'OS concluída '||i, '/ordens/v-os-'||i, 'Serviço concluído', CASE WHEN i > 200 THEN now() END, now() - i * interval '40 minutes' FROM ${serie(10000)}`);
  await sql("ANALYZE");
}
