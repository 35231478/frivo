/**
 * AS CONTAS DA PLANILHA (velocidade, 24/12): o que o Exportar de Contas a receber e o de Contas a pagar leem de cada
 * conta, numa consulta por tabela em vez de dez por lote de duas mil linhas. Os ids já vêm do filtro da tela, na ordem
 * da tela; aqui só se leem as colunas, sempre só da empresa. O formato é o do `include` que a planilha usava (há teste
 * que compara: tests/unit/planilha-contas-pg.test.ts).
 */
import { Prisma, type FormaPagamento, type Periodicidade, type StatusContaPagar, type StatusContaReceber } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { colunas, dosIds, naOrdem, reais } from "@/lib/leitura-direta";

export interface RateioDaPlanilha {
  categoriaId: string; valor: number; percentual: number; categoria: { nome: string };
  centros: { centroCustoId: string; valor: number; percentual: number; centroCusto: { nome: string } }[];
}

/** O rateio com os nomes, por conta: as linhas pela ordem gravada e os centros pelo id */
async function rateiosDaPlanilha(empresaId: string, lista: "receber" | "pagar", ids: readonly string[]): Promise<Map<string, RateioDaPlanilha[]>> {
  const [rateios, centros, conta] = lista === "receber"
    ? [Prisma.sql`conta_receber_rateios`, Prisma.sql`conta_receber_rateio_centros`, Prisma.sql`r.conta_receber_id`]
    : [Prisma.sql`conta_pagar_rateios`, Prisma.sql`conta_pagar_rateio_centros`, Prisma.sql`r.conta_pagar_id`];
  const linhas = await prisma.$queryRaw<{
    conta: string; id: string; categoriaId: string; categoria: string; valor: number; percentual: number;
    centroCustoId: string | null; centro: string | null; centroValor: number | null; centroPercentual: number | null;
  }[]>`
    SELECT ${conta} AS conta, r.id, r.categoria_id AS "categoriaId", g.nome AS categoria, r.valor::float8 AS valor, r.percentual::float8 AS percentual,
           x.centro_custo_id AS "centroCustoId", cc.nome AS centro, x.valor::float8 AS "centroValor", x.percentual::float8 AS "centroPercentual"
      FROM ${rateios} r JOIN categorias_financeiras g ON g.id = r.categoria_id
      LEFT JOIN ${centros} x ON x.rateio_id = r.id LEFT JOIN centros_custo cc ON cc.id = x.centro_custo_id
     WHERE r.empresa_id = ${empresaId} AND ${dosIds(conta, ids)}
     ORDER BY r.ordem, r.id, x.id`;
  const porConta = new Map<string, RateioDaPlanilha[]>();
  let atual: string | null = null, linha: RateioDaPlanilha | null = null;
  for (const l of linhas) {
    if (l.id !== atual) {
      atual = l.id;
      linha = { categoriaId: l.categoriaId, valor: l.valor, percentual: l.percentual, categoria: { nome: l.categoria }, centros: [] };
      const daConta = porConta.get(l.conta);
      if (daConta) daConta.push(linha); else porConta.set(l.conta, [linha]);
    }
    if (l.centroCustoId) linha!.centros.push({ centroCustoId: l.centroCustoId, valor: l.centroValor!, percentual: l.centroPercentual!, centroCusto: { nome: l.centro! } });
  }
  return porConta;
}

// ── Contas a receber ─────────────────────────────────────────────────────────

/** Os documentos de origem da conta (na parcela, os do lançamento) */
interface DocumentosLidos {
  medicaoId: string | null; orcamentoId: string | null; contratoId: string | null; projetoId: string | null; projetoMedicaoId: string | null; projetoRetencao: boolean;
  medicaoNumero: string | null; medicaoAvulsa: boolean | null; orcamentoCodigo: string | null; contratoNumero: string | null; projetoNumero: string | null; projetoMedicaoNumero: number | null;
  /** Outras contas foram renegociadas para dentro desta */
  temRenegociadas: boolean;
}
const COLUNAS_DOCUMENTOS = colunas({
  medicaoId: "c.medicao_id", orcamentoId: "c.orcamento_id", contratoId: "c.contrato_id", projetoId: "c.projeto_id", projetoMedicaoId: "c.projeto_medicao_id", projetoRetencao: "c.projeto_retencao",
  medicaoNumero: "m.numero", medicaoAvulsa: "m.avulsa", orcamentoCodigo: "o.codigo", contratoNumero: "ct.numero", projetoNumero: "pj.numero", projetoMedicaoNumero: "pm.numero",
  temRenegociadas: "(c.id IN (SELECT n.renegociada_em_id FROM contas_receber n WHERE n.empresa_id = c.empresa_id AND n.renegociada_em_id IS NOT NULL))",
});
const JUNTAR_DOCUMENTOS = Prisma.raw([
  ["medicoes m", "m.id = c.medicao_id"], ["orcamentos o", "o.id = c.orcamento_id"], ["contratos ct", "ct.id = c.contrato_id"],
  ["projetos pj", "pj.id = c.projeto_id"], ["projeto_medicoes pm", "pm.id = c.projeto_medicao_id"],
].map(([tabela, chave]) => `LEFT JOIN ${tabela} ON ${chave}`).join(" "));

export interface ReceberDaPlanilha extends DocumentosLidos {
  id: string; numero: string; descricao: string; status: StatusContaReceber; valor: number; valorRecebido: number; valorPerda: number | null; clienteCnpj: string | null;
  categoriaId: string | null; categoria: string | null; banco: string | null; nsu: string | null; codigoReferencia: string | null; formaPagamento: FormaPagamento | null;
  dataVencimento: Date | null; previsaoRecebimento: Date | null; dataRecebimento: Date | null; dataCompetencia: Date | null; criadoEm: Date;
  parcelaNumero: number | null; parcelaTotal: number | null; recorrenciaId: string | null; recorrenciaNumero: number | null; refAno: number | null; refMes: number | null;
  cliente: { nome: string; nomeFantasia: string | null; cpfCnpj: string | null } | null;
  recorrencia: { ocorrencias: number } | null; contrato: { dataInicio: Date; dataFim: Date | null; periodicidade: Periodicidade; intervaloMeses: number | null } | null;
  contaBancaria: { nome: string } | null; centroCusto: { nome: string } | null;
  lancamento: DocumentosLidos | null; rateios: RateioDaPlanilha[];
}

const COLUNAS_RECEBER = colunas({
  id: "c.id", numero: "c.numero", descricao: "c.descricao", status: "c.status::text", valor: reais("c.valor"), valorRecebido: reais("c.valor_recebido"), valorPerda: reais("c.valor_perda"),
  clienteCnpj: "c.cliente_cnpj", categoriaId: "c.categoria_id", categoria: "c.categoria", banco: "c.banco", nsu: "c.nsu", codigoReferencia: "c.codigo_referencia", formaPagamento: "c.forma_pagamento::text",
  dataVencimento: "c.data_vencimento", previsaoRecebimento: "c.previsao_recebimento", dataRecebimento: "c.data_recebimento", dataCompetencia: "c.data_competencia", criadoEm: "c.criado_em",
  parcelaNumero: "c.parcela_numero", parcelaTotal: "c.parcela_total", recorrenciaId: "c.recorrencia_id", recorrenciaNumero: "c.recorrencia_numero", refAno: "c.ref_ano", refMes: "c.ref_mes",
  lancamentoId: "c.lancamento_id", clienteNome: "k.nome", clienteFantasia: "k.nome_fantasia", clienteDocumento: "k.cpf_cnpj", ocorrencias: "rc.ocorrencias",
  contratoInicio: "ct.data_inicio", contratoFim: "ct.data_fim", contratoPeriodicidade: "ct.periodicidade::text", contratoIntervalo: "ct.intervalo_meses", contaNome: "cb.nome", centroNome: "cc.nome",
});
type LinhaReceber = Omit<ReceberDaPlanilha, "cliente" | "recorrencia" | "contrato" | "contaBancaria" | "centroCusto" | "lancamento" | "rateios"> & {
  lancamentoId: string | null; clienteNome: string | null; clienteFantasia: string | null; clienteDocumento: string | null; ocorrencias: number | null;
  contratoInicio: Date | null; contratoFim: Date | null; contratoPeriodicidade: Periodicidade | null; contratoIntervalo: number | null; contaNome: string | null; centroNome: string | null;
};

export async function receberDaPlanilha(empresaId: string, ids: readonly string[]): Promise<ReceberDaPlanilha[]> {
  if (!ids.length) return [];
  const [linhas, rateios] = await Promise.all([
    prisma.$queryRaw<LinhaReceber[]>`
      SELECT ${COLUNAS_RECEBER}, ${COLUNAS_DOCUMENTOS}
        FROM contas_receber c ${JUNTAR_DOCUMENTOS}
        LEFT JOIN clientes k ON k.id = c.cliente_id
        LEFT JOIN contas_receber_recorrencias rc ON rc.id = c.recorrencia_id
        LEFT JOIN contas_bancarias cb ON cb.id = c.conta_bancaria_id
        LEFT JOIN centros_custo cc ON cc.id = c.centro_custo_id
       WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`,
    rateiosDaPlanilha(empresaId, "receber", ids),
  ]);
  // A parcela não tem documento próprio: a origem é a do lançamento, que pode estar fora do filtro
  const pais = [...new Set(linhas.flatMap((l) => l.lancamentoId ?? []))];
  const lancamentos = new Map(pais.length
    ? (await prisma.$queryRaw<(DocumentosLidos & { id: string })[]>`
        SELECT c.id, ${COLUNAS_DOCUMENTOS} FROM contas_receber c ${JUNTAR_DOCUMENTOS}
         WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, pais)}`).map(({ id, ...d }) => [id, d] as const)
    : []);
  return naOrdem(ids, linhas.map(({
    lancamentoId, clienteNome, clienteFantasia, clienteDocumento, ocorrencias, contratoInicio, contratoFim, contratoPeriodicidade, contratoIntervalo, contaNome, centroNome, ...c
  }) => ({
    ...c,
    cliente: clienteNome === null ? null : { nome: clienteNome, nomeFantasia: clienteFantasia, cpfCnpj: clienteDocumento },
    recorrencia: ocorrencias === null ? null : { ocorrencias },
    contrato: contratoInicio ? { dataInicio: contratoInicio, dataFim: contratoFim, periodicidade: contratoPeriodicidade!, intervaloMeses: contratoIntervalo } : null,
    contaBancaria: contaNome === null ? null : { nome: contaNome },
    centroCusto: centroNome === null ? null : { nome: centroNome },
    lancamento: (lancamentoId && lancamentos.get(lancamentoId)) || null,
    rateios: rateios.get(c.id) ?? [],
  })));
}

// ── Contas a pagar ───────────────────────────────────────────────────────────

export interface PagarDaPlanilha {
  id: string; numero: string; descricao: string; status: StatusContaPagar; valorTotal: number; valorPago: number; saldoRestante: number;
  fornecedorId: string | null; fornecedor: string; fornecedorCnpj: string | null; tecnicoId: string | null; categoriaId: string | null; codigoReferencia: string | null; formaPagamento: FormaPagamento | null;
  dataVencimento: Date | null; previsaoPagamento: Date | null; dataPagamento: Date | null; dataCompetencia: Date | null; agendadoEm: Date | null; criadoEm: Date;
  parcelaNumero: number | null; parcelaTotal: number | null; recorrenciaId: string | null; notaCompraId: string | null; pedidoCompraId: string | null; recebimentoCompraId: string | null; reembolsoTipo: string | null;
  fornecedorCadastro: { id: string; nome: string; documento: string | null; ativo: boolean } | null;
  contaBancaria: { nome: string } | null; centroCusto: { nome: string } | null; notaCompra: { numero: string } | null; pedidoCompra: { numero: string } | null;
  /** Despesa de campo: a conta dela (paga pela empresa) ou a do reembolso */
  deDespesa: boolean;
  /** Linha de um fechamento de comissão */
  deFechamento: boolean;
  rateios: RateioDaPlanilha[];
}

const COLUNAS_PAGAR = colunas({
  id: "c.id", numero: "c.numero", descricao: "c.descricao", status: "c.status::text", valorTotal: reais("c.valor_total"), valorPago: reais("c.valor_pago"), saldoRestante: reais("c.saldo_restante"),
  fornecedorId: "c.fornecedor_id", fornecedor: "c.fornecedor", fornecedorCnpj: "c.fornecedor_cnpj", tecnicoId: "c.tecnico_id", categoriaId: "c.categoria_id", codigoReferencia: "c.codigo_referencia",
  formaPagamento: "c.forma_pagamento::text", dataVencimento: "c.data_vencimento", previsaoPagamento: "c.previsao_pagamento", dataPagamento: "c.data_pagamento", dataCompetencia: "c.data_competencia",
  agendadoEm: "c.agendado_em", criadoEm: "c.criado_em", parcelaNumero: "c.parcela_numero", parcelaTotal: "c.parcela_total", recorrenciaId: "c.recorrencia_id", notaCompraId: "c.nota_compra_id",
  pedidoCompraId: "c.pedido_compra_id", recebimentoCompraId: "c.recebimento_compra_id", reembolsoTipo: "c.reembolso_tipo",
  cadastroNome: "f.nome", cadastroDocumento: "f.documento", cadastroAtivo: "f.ativo", contaNome: "cb.nome", centroNome: "cc.nome", notaNumero: "nc.numero", pedidoNumero: "pc.numero",
  deDespesa: "EXISTS (SELECT 1 FROM despesas_campo d WHERE d.conta_pagar_id = c.id) OR EXISTS (SELECT 1 FROM despesas_campo d WHERE d.reembolso_conta_id = c.id)",
  deFechamento: "EXISTS (SELECT 1 FROM desempenho_fechamento_linhas l WHERE l.conta_pagar_id = c.id)",
});
type LinhaPagar = Omit<PagarDaPlanilha, "fornecedorCadastro" | "contaBancaria" | "centroCusto" | "notaCompra" | "pedidoCompra" | "rateios"> & {
  cadastroNome: string | null; cadastroDocumento: string | null; cadastroAtivo: boolean | null; contaNome: string | null; centroNome: string | null; notaNumero: string | null; pedidoNumero: string | null;
};

export async function pagarDaPlanilha(empresaId: string, ids: readonly string[]): Promise<PagarDaPlanilha[]> {
  if (!ids.length) return [];
  const [linhas, rateios] = await Promise.all([
    prisma.$queryRaw<LinhaPagar[]>`
      SELECT ${COLUNAS_PAGAR}
        FROM contas_pagar c
        LEFT JOIN fornecedores f ON f.id = c.fornecedor_id
        LEFT JOIN contas_bancarias cb ON cb.id = c.conta_bancaria_id
        LEFT JOIN centros_custo cc ON cc.id = c.centro_custo_id
        LEFT JOIN notas_compra nc ON nc.id = c.nota_compra_id
        LEFT JOIN pedidos_compra_interno pc ON pc.id = c.pedido_compra_id
       WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`,
    rateiosDaPlanilha(empresaId, "pagar", ids),
  ]);
  return naOrdem(ids, linhas.map(({ cadastroNome, cadastroDocumento, cadastroAtivo, contaNome, centroNome, notaNumero, pedidoNumero, ...c }) => ({
    ...c,
    fornecedorCadastro: c.fornecedorId && cadastroNome !== null ? { id: c.fornecedorId, nome: cadastroNome, documento: cadastroDocumento, ativo: !!cadastroAtivo } : null,
    contaBancaria: contaNome === null ? null : { nome: contaNome },
    centroCusto: centroNome === null ? null : { nome: centroNome },
    notaCompra: notaNumero === null ? null : { numero: notaNumero },
    pedidoCompra: pedidoNumero === null ? null : { numero: pedidoNumero },
    rateios: rateios.get(c.id) ?? [],
  })));
}
