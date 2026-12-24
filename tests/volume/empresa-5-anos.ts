/**
 * Empresa com 5 anos de movimento, gravada por fórmula (generate_series) para conferir totais e medir tempo:
 * 3.000 clientes, 8.000 equipamentos, 10.000 OS (uma atividade cada), 30.000 contas a receber e 30.000 a pagar com as
 * baixas, 3.000 faturas, 4.000 orçamentos, 2.000 produtos e 20.000 movimentações de estoque.
 *
 * O esperado (`esperado`) é calculado aqui em centavos, num laço à parte do SQL: quem compara não usa o código do sistema.
 * Só em banco local de teste.
 */
export const QTD = { clientes: 3000, equipamentos: 8000, os: 10_000, lancamentos: 30_000, faturas: 3000, orcamentos: 4000, produtos: 2000, movimentacoes: 20_000, tecnicos: 30, fornecedores: 400 } as const;
export type Quantidades = Record<keyof typeof QTD, number>;
/** Dias para trás do primeiro lançamento e o alcance total em dias (os últimos 60 vencem depois de hoje) */
export const DIAS_ATRAS = 1825;
export const ALCANCE = 1886;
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
export async function semear5Anos(db: Banco, p: { empresaId: string; usuarioId: string; hoje: string }, qtd: Partial<Omit<Quantidades, "lancamentos">> = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.hoje) || /'/.test(p.empresaId + p.usuarioId)) throw new Error("parâmetro inválido");
  const Q: Quantidades = { ...QTD, ...qtd };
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
    SELECT 'v-for-'||i, ${E}, 'Fornecedor Volume '||lpad(i::text, 4, '0'), now() FROM ${serie(Q.fornecedores)}`);
  await sql(`INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, ativo, atualizado_em)
    SELECT 'v-tec-'||i, ${E}, 'Colaborador Volume '||lpad(i::text, 2, '0'), 'V'||i, '62900000000', true, now() FROM ${serie(Q.tecnicos)}`);
  await sql(`INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, cidade, estado, ativo, criado_em, atualizado_em)
    SELECT 'v-cli-'||i, ${E}, 'Cliente Volume '||lpad(i::text, 4, '0'), 'V'||i, (ARRAY['Goiânia','Anápolis','Brasília'])[1 + i % 3], 'GO', true,
      ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${Q.clientes}), now() FROM ${serie(Q.clientes)}`);
  await sql(`INSERT INTO unidades (id, empresa_id, cliente_id, nome, principal, cidade, estado, ativo, latitude, longitude, atualizado_em)
    SELECT 'v-uni-'||i, ${E}, 'v-cli-'||i, 'Sede', true, 'Goiânia', 'GO', true, -16.6 - (i % 100) / 1000.0, -49.2 - (i % 77) / 1000.0, now() FROM ${serie(Q.clientes)}`);
  await sql(`INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, nome, patrimonio, ativo, criado_em, atualizado_em)
    SELECT 'v-equ-'||i, ${E}, 'v-uni-'||(1 + i % ${Q.clientes}), 'AR_CONDICIONADO_SPLIT', 'Marca '||(i % 12), 'Modelo '||(i % 60), 'Split '||lpad(i::text, 4, '0'), 'VOL-'||i, true,
      ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${Q.equipamentos}), now() FROM ${serie(Q.equipamentos)}`);

  await sql(`INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, unidade_id, criado_por_id, equipamento_id, status, descricao, prazo_execucao, data_conclusao, criado_em, atualizado_em)
    SELECT 'v-os-'||i, ${E}, 'OS-'||(100000 + i), 'v-cli-'||(1 + i % ${Q.clientes}), 'v-uni-'||(1 + i % ${Q.clientes}), ${U}, 'v-equ-'||(CASE WHEN i % ${Q.clientes} = 0 THEN ${Q.clientes} ELSE i % ${Q.clientes} END),
      (CASE WHEN i % 30 = 0 THEN 'CANCELADA' WHEN i > ${Q.os - 400} THEN (ARRAY['ABERTA','AGENDADA','EM_ANDAMENTO','PAUSADA'])[1 + i % 4] ELSE 'CONCLUIDA' END)::"StatusOS",
      'Manutenção de volume '||i, d + 10, CASE WHEN i % 30 <> 0 AND i <= ${Q.os - 400} THEN d + 3 + time '15:00' END, d + time '12:00', now()
    FROM (SELECT i, ${H} - ${DIAS_ATRAS} + ((i - 1) * ${DIAS_ATRAS + 1} / ${Q.os}) d FROM ${serie(Q.os)}) x`);
  await sql(`INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, titulo, tecnico_id, status, data_agendada, iniciada_em, concluida_em, duracao_min, criado_em, atualizado_em)
    SELECT 'v-atv-'||substr(o.id, 6), ${E}, o.id, 'Manutenção', 'v-tec-'||(1 + substr(o.id, 6)::int % ${Q.tecnicos}),
      (CASE o.status::text WHEN 'CONCLUIDA' THEN 'CONCLUIDA' WHEN 'CANCELADA' THEN 'CANCELADA' WHEN 'EM_ANDAMENTO' THEN 'EM_ANDAMENTO' ELSE 'AGENDADA' END)::"StatusAtividade",
      o.criado_em + interval '1 day', CASE WHEN o.status::text IN ('CONCLUIDA','EM_ANDAMENTO') THEN o.criado_em + interval '1 day' END,
      CASE WHEN o.status::text = 'CONCLUIDA' THEN o.criado_em + interval '1 day 2 hours' END, 120, o.criado_em, now()
    FROM ordens_servico o WHERE o.id LIKE 'v-os-%' AND o.empresa_id = ${E}`);
  await sql(`INSERT INTO atividade_tecnicos (atividade_id, tecnico_id) SELECT id, tecnico_id FROM atividades_os WHERE id LIKE 'v-atv-%' AND empresa_id = ${E}`);
  await sql(`INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id)
    SELECT 'v-ae-'||a.id, a.id, o.equipamento_id FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id WHERE a.id LIKE 'v-atv-%' AND a.empresa_id = ${E}`);

  const base = (cent: string) => `(SELECT i, dia, cent, s, CASE s WHEN 'paga' THEN cent WHEN 'parcial' THEN cent / 2 ELSE 0 END pago FROM (
    SELECT i, ${H} + q dia, ${cent} cent, CASE WHEN i % 50 = 7 THEN 'cancelada' WHEN q >= 0 THEN 'aVencer' WHEN i % 25 = 0 THEN 'vencida' WHEN i % 40 = 1 THEN 'parcial' ELSE 'paga' END s
    FROM (SELECT i, ((i - 1) * ${ALCANCE} / ${Q.lancamentos}) - ${DIAS_ATRAS} q FROM ${serie(Q.lancamentos)}) a) b) c`;
  const receber = base("(10000 + (i % 700) * 100 + i % 97)"), pagar = base("(5000 + (i % 500) * 100 + i % 89)");
  await sql(`INSERT INTO contas_receber (id, empresa_id, cliente_id, numero, descricao, valor, valor_recebido, status, data_vencimento, data_recebimento, data_competencia, forma_pagamento, categoria_id, conta_bancaria_id, criado_em, atualizado_em)
    SELECT 'v-cr-'||i, ${E}, 'v-cli-'||(1 + i % ${Q.clientes}), 'CR-'||(100000 + i), 'Receita de volume '||i, cent / 100.0, pago / 100.0,
      (CASE s WHEN 'cancelada' THEN 'CANCELADO' WHEN 'aVencer' THEN 'A_RECEBER' WHEN 'paga' THEN 'RECEBIDO' ELSE 'ATRASADO' END)::"StatusContaReceber",
      dia, CASE WHEN s = 'paga' THEN dia END, dia, 'PIX', 'v-cat-r-'||(1 + i % 4), 'v-ban-'||(1 + i % 3), dia - 20, now() FROM ${receber}`);
  await sql(`INSERT INTO conta_receber_recebimentos (id, empresa_id, conta_receber_id, valor, data, forma_pagamento, conta_bancaria_id, criado_em)
    SELECT 'v-rec-'||i, ${E}, 'v-cr-'||i, pago / 100.0, dia, 'PIX', 'v-ban-'||(1 + i % 3), dia FROM ${receber} WHERE pago > 0`);
  await sql(`INSERT INTO contas_pagar (id, empresa_id, numero, fornecedor_id, fornecedor, descricao, valor_total, valor_pago, saldo_restante, status, data_vencimento, data_pagamento, data_competencia, forma_pagamento, categoria_id, conta_bancaria_id, criado_em, atualizado_em)
    SELECT 'v-cp-'||i, ${E}, 'CP-'||(100000 + i), 'v-for-'||(1 + i % ${Q.fornecedores}), 'Fornecedor Volume '||lpad((1 + i % ${Q.fornecedores})::text, 4, '0'), 'Despesa de volume '||i, cent / 100.0, pago / 100.0, (cent - pago) / 100.0,
      (CASE s WHEN 'cancelada' THEN 'CANCELADO' WHEN 'aVencer' THEN 'PENDENTE' WHEN 'paga' THEN 'PAGO_TOTAL' WHEN 'parcial' THEN 'PAGO_PARCIAL' ELSE 'VENCIDO' END)::"StatusContaPagar",
      dia, CASE WHEN s = 'paga' THEN dia END, dia, 'PIX', 'v-cat-d-'||(1 + i % 4), 'v-ban-'||(1 + i % 3), dia - 20, now() FROM ${pagar}`);
  await sql(`INSERT INTO pagamentos_conta_pagar (id, conta_pagar_id, valor, data_pagamento, forma_pagamento, conta_bancaria_id, criado_em)
    SELECT 'v-pag-'||i, 'v-cp-'||i, pago / 100.0, dia, 'PIX', 'v-ban-'||(1 + i % 3), dia FROM ${pagar} WHERE pago > 0`);

  await sql(`INSERT INTO medicoes (id, empresa_id, cliente_id, numero, token_publico, tipo, mes, ano, status, valor_total, valor_liquido, data_vencimento, criado_em, atualizado_em)
    SELECT 'v-med-'||i, ${E}, 'v-cli-'||(1 + i % ${Q.clientes}), 'MED-'||(100000 + i), 'v-tok-med-'||i, 'ADICIONAL', extract(month FROM d)::int, extract(year FROM d)::int, 'APROVADA', 200 + i % 90, 200 + i % 90, d + 20, d, now()
    FROM (SELECT i, ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${Q.faturas}) d FROM ${serie(Q.faturas)}) x`);
  await sql(`INSERT INTO medicao_itens (id, medicao_id, descricao, valor_unitario, valor_total) SELECT 'v-mi-'||i, 'v-med-'||i, 'Serviço', 200 + i % 90, 200 + i % 90 FROM ${serie(Q.faturas)}`);
  await sql(`INSERT INTO orcamentos (id, empresa_id, codigo, nome, cliente_id, criado_por_id, status, total_geral, token_publico, validade_em, criado_em, atualizado_em)
    SELECT 'v-orc-'||i, ${E}, 'ORC-'||(100000 + i), 'Orçamento de volume '||i, 'v-cli-'||(1 + i % ${Q.clientes}), ${U}, (ARRAY['ENVIADO','APROVADO','REPROVADO','RASCUNHO'])[1 + i % 4]::"StatusOrcamento", 500 + i % 800, 'v-tok-orc-'||i, d + 30, d, now()
    FROM (SELECT i, ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${Q.orcamentos}) d FROM ${serie(Q.orcamentos)}) x`);
  await sql(`INSERT INTO produtos (id, empresa_id, nome, saldo) SELECT 'v-pro-'||i, ${E}, 'Produto Volume '||lpad(i::text, 4, '0'), ${Q.movimentacoes / Q.produtos} FROM ${serie(Q.produtos)}`);
  await sql(`INSERT INTO movimentacoes_estoque (id, empresa_id, produto_id, tipo, origem, quantidade, saldo_apos, criado_em)
    SELECT 'v-mov-'||i, ${E}, 'v-pro-'||(1 + i % ${Q.produtos}), 'ENTRADA', 'ENTRADA_MANUAL', 1, 1 + (i - 1) / ${Q.produtos}, ${H} - ${DIAS_ATRAS} + (i * ${DIAS_ATRAS} / ${Q.movimentacoes}) FROM ${serie(Q.movimentacoes)}`);
  await sql("ANALYZE");
}
