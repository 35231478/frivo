/**
 * LEITURA DIRETA das listas grandes do financeiro (velocidade, 24/12). Uma empresa com anos de uso tem perto de dez mil
 * recebimentos e dez mil pagamentos por ano, e montar cada um com as relações pelo Prisma levava até 0,8 s por lista,
 * contra menos de 0,1 s no banco. Aqui o filtro continua o do Prisma (quem chama busca só os ids, com o `where` de
 * sempre) e as colunas desses ids vêm numa consulta só, no mesmo formato que o `select` devolvia.
 *
 * Toda leitura é só da empresa. Os valores em reais voltam como número (as colunas têm no máximo 4 casas) e as datas
 * como Date. A igualdade com o `select` do Prisma é provada em tests/unit/leitura-direta-pg.test.ts.
 */
import { Prisma } from "@prisma/client";
import { colunas, dosIds, naOrdem, reais } from "@/lib/leitura-direta";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import type { VigenciaContrato } from "@/lib/contratos/parcela";
import type { Db } from "@/lib/financeiro/movimentos-server";

// ── Contas a receber ─────────────────────────────────────────────────────────

/** A conta a receber com o que o extrato, o fluxo e a DRE mostram: cliente, classificação e série (parcela, repetição, contrato) */
export interface ReceberLida {
  id: string; numero: string; descricao: string; valor: number; valorRecebido: number; status: string;
  dataVencimento: Date | null; previsaoRecebimento: Date | null; excluidaEm: Date | null; contaBancariaId: string | null;
  categoriaId: string | null; categoria: string | null; centroCustoId: string | null;
  parcelaNumero: number | null; parcelaTotal: number | null; recorrenciaNumero: number | null; recorrencia: { ocorrencias: number } | null;
  contratoId: string | null; refAno: number | null; refMes: number | null; contrato: VigenciaContrato | null;
  cliente: { nome: string; nomeFantasia: string | null } | null;
}

type ColunasReceber = Omit<ReceberLida, "recorrencia" | "contrato" | "cliente"> & {
  ocorrencias: number | null; contratoInicio: Date | null; contratoFim: Date | null; contratoPeriodicidade: string | null; contratoIntervalo: number | null; clienteNome: string | null; clienteFantasia: string | null;
};

const COLUNAS_RECEBER = colunas({
  id: "c.id", numero: "c.numero", descricao: "c.descricao", valor: reais("c.valor"), valorRecebido: reais("c.valor_recebido"),
  status: "c.status::text", dataVencimento: "c.data_vencimento", previsaoRecebimento: "c.previsao_recebimento", excluidaEm: "c.excluida_em",
  contaBancariaId: "c.conta_bancaria_id", categoriaId: "c.categoria_id", categoria: "c.categoria", centroCustoId: "c.centro_custo_id",
  parcelaNumero: "c.parcela_numero", parcelaTotal: "c.parcela_total", recorrenciaNumero: "c.recorrencia_numero", ocorrencias: "rc.ocorrencias",
  contratoId: "c.contrato_id", refAno: "c.ref_ano", refMes: "c.ref_mes", contratoInicio: "ct.data_inicio", contratoFim: "ct.data_fim",
  contratoPeriodicidade: "ct.periodicidade::text", contratoIntervalo: "ct.intervalo_meses", clienteNome: "k.nome", clienteFantasia: "k.nome_fantasia",
});

const JUNTAR_RECEBER = Prisma.sql`
  LEFT JOIN contas_receber_recorrencias rc ON rc.id = c.recorrencia_id
  LEFT JOIN contratos ct ON ct.id = c.contrato_id
  LEFT JOIN clientes k ON k.id = c.cliente_id`;

const receberLida = ({ ocorrencias, contratoInicio, contratoFim, contratoPeriodicidade, contratoIntervalo, clienteNome, clienteFantasia, ...c }: ColunasReceber): ReceberLida => ({
  ...c,
  recorrencia: ocorrencias === null ? null : { ocorrencias },
  contrato: contratoInicio ? { dataInicio: contratoInicio, dataFim: contratoFim, periodicidade: contratoPeriodicidade, intervaloMeses: contratoIntervalo } as VigenciaContrato : null,
  cliente: clienteNome === null ? null : { nome: clienteNome, nomeFantasia: clienteFantasia },
});

export async function lerContasReceber(empresaId: string, ids: readonly string[], db: Db): Promise<ReceberLida[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<ColunasReceber[]>`
    SELECT ${COLUNAS_RECEBER} FROM contas_receber c ${JUNTAR_RECEBER}
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`;
  return naOrdem(ids, linhas.map(receberLida));
}

export interface RecebimentoLido {
  id: string; valor: number; jurosMulta: number; desconto: number; tarifa: number; data: Date; estornadoEm: Date | null; contaBancariaId: string | null;
  contaReceber: ReceberLida;
}

const COLUNAS_RECEBIMENTO = colunas({
  recId: "r.id", recValor: reais("r.valor"), recJuros: reais("r.juros_multa"), recDesconto: reais("r.desconto"), recTarifa: reais("r.tarifa"),
  recData: "r.data", recEstorno: "r.estornado_em", recConta: "r.conta_bancaria_id",
});

/** Os recebimentos com a conta de cada um */
export async function lerRecebimentos(empresaId: string, ids: readonly string[], db: Db): Promise<RecebimentoLido[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<(ColunasReceber & {
    recId: string; recValor: number; recJuros: number; recDesconto: number; recTarifa: number; recData: Date; recEstorno: Date | null; recConta: string | null;
  })[]>`
    SELECT ${COLUNAS_RECEBIMENTO}, ${COLUNAS_RECEBER}
      FROM conta_receber_recebimentos r JOIN contas_receber c ON c.id = r.conta_receber_id ${JUNTAR_RECEBER}
     WHERE r.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`r.id`, ids)}`;
  return naOrdem(ids, linhas.map(({ recId, recValor, recJuros, recDesconto, recTarifa, recData, recEstorno, recConta, ...c }) => ({
    id: recId, valor: recValor, jurosMulta: recJuros, desconto: recDesconto, tarifa: recTarifa, data: recData, estornadoEm: recEstorno, contaBancariaId: recConta,
    contaReceber: receberLida(c),
  })));
}

// ── Contas a pagar ───────────────────────────────────────────────────────────

/** A conta a pagar com o fornecedor (o ligado e o texto das antigas) e a classificação */
export interface PagarLida {
  id: string; numero: string; descricao: string; valorTotal: number; saldoRestante: number; status: string;
  dataVencimento: Date | null; previsaoPagamento: Date | null; contaBancariaId: string | null; categoriaId: string | null; centroCustoId: string | null;
  fornecedorId: string | null; fornecedor: string | null; fornecedorCnpj: string | null;
  fornecedorCadastro: { id: string; nome: string; documento: string | null; ativo: boolean } | null;
}

type ColunasPagar = Omit<PagarLida, "fornecedorCadastro"> & { cadastroNome: string | null; cadastroDocumento: string | null; cadastroAtivo: boolean | null };

const COLUNAS_PAGAR = colunas({
  id: "c.id", numero: "c.numero", descricao: "c.descricao", valorTotal: reais("c.valor_total"), saldoRestante: reais("c.saldo_restante"),
  status: "c.status::text", dataVencimento: "c.data_vencimento", previsaoPagamento: "c.previsao_pagamento", contaBancariaId: "c.conta_bancaria_id",
  categoriaId: "c.categoria_id", centroCustoId: "c.centro_custo_id", fornecedorId: "c.fornecedor_id", fornecedor: "c.fornecedor",
  fornecedorCnpj: "c.fornecedor_cnpj", cadastroNome: "f.nome", cadastroDocumento: "f.documento", cadastroAtivo: "f.ativo",
});

const JUNTAR_PAGAR = Prisma.sql`LEFT JOIN fornecedores f ON f.id = c.fornecedor_id`;

const pagarLida = ({ cadastroNome, cadastroDocumento, cadastroAtivo, ...c }: ColunasPagar): PagarLida => ({
  ...c, fornecedorCadastro: c.fornecedorId && cadastroNome !== null ? { id: c.fornecedorId, nome: cadastroNome, documento: cadastroDocumento, ativo: !!cadastroAtivo } : null,
});

export async function lerContasPagar(empresaId: string, ids: readonly string[], db: Db): Promise<PagarLida[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<ColunasPagar[]>`
    SELECT ${COLUNAS_PAGAR} FROM contas_pagar c ${JUNTAR_PAGAR}
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`;
  return naOrdem(ids, linhas.map(pagarLida));
}

export interface PagamentoLido { id: string; valor: number; dataPagamento: Date; estornadoEm: Date | null; contaBancariaId: string | null; contaPagar: PagarLida }

const COLUNAS_PAGAMENTO = colunas({
  pagId: "p.id", pagValor: reais("p.valor"), pagData: "p.data_pagamento", pagEstorno: "p.estornado_em", pagConta: "p.conta_bancaria_id",
});

/** Os pagamentos com a conta de cada um */
export async function lerPagamentos(empresaId: string, ids: readonly string[], db: Db): Promise<PagamentoLido[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<(ColunasPagar & { pagId: string; pagValor: number; pagData: Date; pagEstorno: Date | null; pagConta: string | null })[]>`
    SELECT ${COLUNAS_PAGAMENTO}, ${COLUNAS_PAGAR}
      FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id ${JUNTAR_PAGAR}
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`p.id`, ids)}`;
  return naOrdem(ids, linhas.map(({ pagId, pagValor, pagData, pagEstorno, pagConta, ...c }) => ({
    id: pagId, valor: pagValor, dataPagamento: pagData, estornadoEm: pagEstorno, contaBancariaId: pagConta, contaPagar: pagarLida(c),
  })));
}

// ── Competência ──────────────────────────────────────────────────────────────

/** A conta a receber da Visão de competência e da DRE: as datas, a classificação, o cliente e o documento de origem */
export interface ReceitaLida {
  id: string; numero: string; descricao: string; valor: number; status: string; dataCompetencia: Date | null; dataVencimento: Date | null; criadoEm: Date;
  parcelaTotal: number | null; medicaoId: string | null; orcamentoId: string | null; contratoId: string | null; projetoId: string | null; refAno: number | null; refMes: number | null;
  projetoMedicaoId: string | null; projetoRetencao: boolean; categoriaId: string | null; categoria: string | null; centroCustoId: string | null;
  cliente: { nome: string; nomeFantasia: string | null } | null;
  medicaoNumero: string | null; medicaoAvulsa: boolean | null; orcamentoCodigo: string | null; contratoNumero: string | null; projetoNumero: string | null; projetoMedicaoNumero: number | null;
}

const COLUNAS_RECEITA = colunas({
  id: "c.id", numero: "c.numero", descricao: "c.descricao", valor: reais("c.valor"), status: "c.status::text", dataCompetencia: "c.data_competencia",
  dataVencimento: "c.data_vencimento", criadoEm: "c.criado_em", parcelaTotal: "c.parcela_total", medicaoId: "c.medicao_id",
  orcamentoId: "c.orcamento_id", contratoId: "c.contrato_id", projetoId: "c.projeto_id", refAno: "c.ref_ano", refMes: "c.ref_mes",
  projetoMedicaoId: "c.projeto_medicao_id", projetoRetencao: "c.projeto_retencao", categoriaId: "c.categoria_id", categoria: "c.categoria",
  centroCustoId: "c.centro_custo_id", clienteNome: "k.nome", clienteFantasia: "k.nome_fantasia", medicaoNumero: "m.numero", medicaoAvulsa: "m.avulsa",
  orcamentoCodigo: "o.codigo", contratoNumero: "ct.numero", projetoNumero: "pj.numero", projetoMedicaoNumero: "pm.numero",
});

export async function lerReceitas(empresaId: string, ids: readonly string[], db: Db): Promise<ReceitaLida[]> {
  if (!ids.length) return [];
  const linhas = await db.$queryRaw<(Omit<ReceitaLida, "cliente"> & { clienteNome: string | null; clienteFantasia: string | null })[]>`
    SELECT ${COLUNAS_RECEITA}
      FROM contas_receber c
      LEFT JOIN clientes k ON k.id = c.cliente_id
      LEFT JOIN medicoes m ON m.id = c.medicao_id
      LEFT JOIN orcamentos o ON o.id = c.orcamento_id
      LEFT JOIN contratos ct ON ct.id = c.contrato_id
      LEFT JOIN projetos pj ON pj.id = c.projeto_id
      LEFT JOIN projeto_medicoes pm ON pm.id = c.projeto_medicao_id
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`;
  return naOrdem(ids, linhas.map(({ clienteNome, clienteFantasia, ...c }) => ({ ...c, cliente: clienteNome === null ? null : { nome: clienteNome, nomeFantasia: clienteFantasia } })));
}

/** O que os pagamentos que valem mudaram no total da conta */
export type BaixaDaDespesa = { jurosMulta: number | null; desconto: number };

/** A conta a pagar da Visão de competência e da DRE, com os encargos das baixas que valem */
export interface DespesaLida {
  id: string; numero: string; descricao: string; valorTotal: number; status: string; dataCompetencia: Date | null; dataVencimento: Date | null; criadoEm: Date;
  lancamentoId: string | null; parcelaNumero: number | null; parcelaTotal: number | null; recorrenciaId: string | null; refAno: number | null; refMes: number | null; notaCompraId: string | null; pedidoCompraId: string | null; recebimentoCompraId: string | null;
  categoriaId: string | null; centroCustoId: string | null;
  fornecedorId: string | null; fornecedor: string | null; fornecedorCnpj: string | null; fornecedorCadastro: PagarLida["fornecedorCadastro"];
  pagamentos: BaixaDaDespesa[];
}

const COLUNAS_DESPESA = colunas({
  id: "c.id", numero: "c.numero", descricao: "c.descricao", valorTotal: reais("c.valor_total"), status: "c.status::text",
  dataCompetencia: "c.data_competencia", dataVencimento: "c.data_vencimento", criadoEm: "c.criado_em", lancamentoId: "c.lancamento_id",
  parcelaNumero: "c.parcela_numero", parcelaTotal: "c.parcela_total", recorrenciaId: "c.recorrencia_id", refAno: "c.ref_ano", refMes: "c.ref_mes", notaCompraId: "c.nota_compra_id",
  pedidoCompraId: "c.pedido_compra_id", recebimentoCompraId: "c.recebimento_compra_id", categoriaId: "c.categoria_id", centroCustoId: "c.centro_custo_id", fornecedorId: "c.fornecedor_id",
  fornecedor: "c.fornecedor", fornecedorCnpj: "c.fornecedor_cnpj", cadastroNome: "f.nome", cadastroDocumento: "f.documento", cadastroAtivo: "f.ativo",
});

export async function lerDespesas(empresaId: string, ids: readonly string[], db: Db): Promise<DespesaLida[]> {
  if (!ids.length) return [];
  const [linhas, baixas] = await Promise.all([
    db.$queryRaw<(Omit<DespesaLida, "fornecedorCadastro" | "pagamentos"> & Pick<ColunasPagar, "cadastroNome" | "cadastroDocumento" | "cadastroAtivo">)[]>`
      SELECT ${COLUNAS_DESPESA}
        FROM contas_pagar c ${JUNTAR_PAGAR}
       WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`,
    baixasComEncargo(ids, db),
  ]);
  return naOrdem(ids, linhas.map(({ cadastroNome, cadastroDocumento, cadastroAtivo, ...c }) => ({
    ...c, pagamentos: baixas.get(c.id) ?? [],
    fornecedorCadastro: c.fornecedorId && cadastroNome !== null ? { id: c.fornecedorId, nome: cadastroNome, documento: cadastroDocumento, ativo: !!cadastroAtivo } : null,
  })));
}

/** Os pagamentos que valem e têm juros, multa ou desconto (os outros não mudam o valor do lançamento), por conta */
async function baixasComEncargo(contas: readonly string[], db: Db): Promise<Map<string, BaixaDaDespesa[]>> {
  const porConta = new Map<string, BaixaDaDespesa[]>();
  if (!contas.length) return porConta;
  const linhas = await db.$queryRaw<(BaixaDaDespesa & { conta: string })[]>`
    SELECT p.conta_pagar_id AS conta, p.juros_multa::float8 AS "jurosMulta", p.desconto::float8 AS desconto
      FROM pagamentos_conta_pagar p
     WHERE ${dosIds(Prisma.sql`p.conta_pagar_id`, contas)} AND p.estornado_em IS NULL AND (coalesce(p.juros_multa, 0) <> 0 OR p.desconto <> 0)`;
  for (const { conta, ...b } of linhas) { const da = porConta.get(conta); if (da) da.push(b); else porConta.set(conta, [b]); }
  return porConta;
}

/** As parcelas que valem (nem canceladas nem excluídas) de cada lançamento da lista: o valor de cada uma */
export async function lerParcelasReceber(empresaId: string, lancamentos: readonly string[], db: Db): Promise<Map<string, number[]>> {
  const porLancamento = new Map<string, number[]>();
  if (!lancamentos.length) return porLancamento;
  const linhas = await db.$queryRaw<{ lancamento: string; valor: number }[]>`
    SELECT c.lancamento_id AS lancamento, c.valor::float8 AS valor FROM contas_receber c
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.lancamento_id`, lancamentos)} AND c.excluida_em IS NULL AND c.status::text <> 'CANCELADO'`;
  for (const l of linhas) { const vs = porLancamento.get(l.lancamento); if (vs) vs.push(l.valor); else porLancamento.set(l.lancamento, [l.valor]); }
  return porLancamento;
}

/** As parcelas não canceladas de cada despesa parcelada da lista, com os encargos das baixas de cada uma */
export async function lerParcelasPagar(empresaId: string, lancamentos: readonly string[], db: Db): Promise<Map<string, { valorTotal: number; pagamentos: BaixaDaDespesa[] }[]>> {
  const porLancamento = new Map<string, { valorTotal: number; pagamentos: BaixaDaDespesa[] }[]>();
  if (!lancamentos.length) return porLancamento;
  const linhas = await db.$queryRaw<{ id: string; lancamento: string; valorTotal: number }[]>`
    SELECT c.id, c.lancamento_id AS lancamento, c.valor_total::float8 AS "valorTotal" FROM contas_pagar c
     WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.lancamento_id`, lancamentos)} AND c.status::text <> 'CANCELADO'`;
  const baixas = await baixasComEncargo(linhas.map((l) => l.id), db);
  for (const l of linhas) {
    const parcela = { valorTotal: l.valorTotal, pagamentos: baixas.get(l.id) ?? [] };
    const doLancamento = porLancamento.get(l.lancamento);
    if (doLancamento) doLancamento.push(parcela); else porLancamento.set(l.lancamento, [parcela]);
  }
  return porLancamento;
}

// ── Rateio ───────────────────────────────────────────────────────────────────

/** O rateio de cada conta da lista, na ordem da tela (ordem e id das linhas; id dos centros). Conta sem rateio não entra */
export async function lerRateios(empresaId: string, lista: "receber" | "pagar", ids: readonly string[], db: Db): Promise<Map<string, LinhaRateio[]>> {
  const porConta = new Map<string, LinhaRateio[]>();
  if (!ids.length) return porConta;
  const [rateios, centros, conta] = lista === "receber"
    ? [Prisma.sql`conta_receber_rateios`, Prisma.sql`conta_receber_rateio_centros`, Prisma.sql`r.conta_receber_id`]
    : [Prisma.sql`conta_pagar_rateios`, Prisma.sql`conta_pagar_rateio_centros`, Prisma.sql`r.conta_pagar_id`];
  const linhas = await db.$queryRaw<{
    conta: string; id: string; categoriaId: string; valor: number; percentual: number; centroCustoId: string | null; centroValor: number | null; centroPercentual: number | null;
  }[]>`
    SELECT ${conta} AS conta, r.id, r.categoria_id AS "categoriaId", r.valor::float8 AS valor, r.percentual::float8 AS percentual,
           x.centro_custo_id AS "centroCustoId", x.valor::float8 AS "centroValor", x.percentual::float8 AS "centroPercentual"
      FROM ${rateios} r LEFT JOIN ${centros} x ON x.rateio_id = r.id
     WHERE r.empresa_id = ${empresaId} AND ${dosIds(conta, ids)}
     ORDER BY r.ordem, r.id, x.id`;
  let atual: string | null = null, linha: LinhaRateio | null = null;
  for (const l of linhas) {
    if (l.id !== atual) {
      atual = l.id;
      linha = { categoriaId: l.categoriaId, valor: l.valor, percentual: l.percentual, centros: [] };
      const daConta = porConta.get(l.conta);
      if (daConta) daConta.push(linha); else porConta.set(l.conta, [linha]);
    }
    if (l.centroCustoId) linha!.centros.push({ centroCustoId: l.centroCustoId, valor: l.centroValor!, percentual: l.centroPercentual! });
  }
  return porConta;
}
