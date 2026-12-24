/**
 * As contas da Relação de contas, da Análise de recebimentos e pagamentos e das análises por categoria e por centro,
 * lidas direto do banco (lib/leitura-direta): cada conta traz a pessoa, a origem, a série, o rateio e as baixas valendo.
 * Montadas pelo Prisma com as relações, as dez mil contas de um ano levavam mais de 1 s. Os mesmos campos e valores do
 * `select` antigo (os reais como número), só da empresa: tests/unit/relacao-leitura-pg.test.ts compara os dois.
 */
import { Prisma } from "@prisma/client";
import { colunas, dosIds, naOrdem, reais } from "@/lib/leitura-direta";
import { lerRateios } from "@/lib/financeiro/leitura-direta";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import type { VigenciaContrato } from "@/lib/contratos/parcela";
import type { Db } from "@/lib/financeiro/movimentos-server";

interface Documentos {
  medicaoId: string | null; orcamentoId: string | null; contratoId: string | null; projetoId: string | null;
  medicao: { avulsa: boolean } | null;
  /** 1 quando a conta é a nova de uma renegociação */
  _count: { renegociadas: number };
}
interface Comum {
  id: string; descricao: string; status: string; dataVencimento: Date | null; dataCompetencia: Date | null;
  categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null; parcelaNumero: number | null; parcelaTotal: number | null;
  recorrenciaId: string | null; rateios: LinhaRateio[];
}
export interface ReceberDaRelacao extends Comum, Documentos {
  valor: number; valorRecebido: number; valorPerda: number | null; categoria: string | null;
  recorrenciaNumero: number | null; recorrencia: { ocorrencias: number } | null; refAno: number | null; refMes: number | null; contrato: VigenciaContrato | null;
  clienteId: string | null; cliente: { nome: string; nomeFantasia: string | null } | null; lancamento: Documentos | null;
  recebimentos: { valor: number; jurosMulta: number; desconto: number; tarifa: number }[];
}
export interface PagarDaRelacao extends Comum {
  valorPago: number; saldoRestante: number; fornecedorId: string | null; fornecedor: string | null; fornecedorCnpj: string | null;
  fornecedorCadastro: { id: string; nome: string; documento: string | null; ativo: boolean } | null;
  notaCompraId: string | null; pedidoCompraId: string | null; recebimentoCompraId: string | null; reembolsoTipo: string | null;
  despesaCampo: { id: string } | null;
  /** 1 quando há despesa de campo reembolsada ou linha de fechamento de comissão na conta */
  _count: { despesasReembolso: number; fechamentoLinhas: number };
  pagamentos: { valor: number }[];
}

const COMUNS = {
  id: "c.id", descricao: "c.descricao", status: "c.status::text", dataVencimento: "c.data_vencimento", dataCompetencia: "c.data_competencia",
  categoriaId: "c.categoria_id", centroCustoId: "c.centro_custo_id", contaBancariaId: "c.conta_bancaria_id",
  parcelaNumero: "c.parcela_numero", parcelaTotal: "c.parcela_total", recorrenciaId: "c.recorrencia_id",
};
const RECEBER = colunas({
  ...COMUNS, valor: reais("c.valor"), valorRecebido: reais("c.valor_recebido"), valorPerda: reais("c.valor_perda"), categoria: "c.categoria",
  recorrenciaNumero: "c.recorrencia_numero", ocorrencias: "rc.ocorrencias", refAno: "c.ref_ano", refMes: "c.ref_mes",
  contratoInicio: "ct.data_inicio", contratoFim: "ct.data_fim", contratoPeriodicidade: "ct.periodicidade::text", contratoIntervalo: "ct.intervalo_meses",
  clienteId: "c.cliente_id", clienteNome: "k.nome", clienteFantasia: "k.nome_fantasia",
  medicaoId: "c.medicao_id", orcamentoId: "c.orcamento_id", contratoId: "c.contrato_id", projetoId: "c.projeto_id", avulsa: "m.avulsa",
  renegociou: "EXISTS (SELECT 1 FROM contas_receber x WHERE x.renegociada_em_id = c.id)",
  lancamentoId: "l.id", lMedicaoId: "l.medicao_id", lOrcamentoId: "l.orcamento_id", lContratoId: "l.contrato_id", lProjetoId: "l.projeto_id", lAvulsa: "lm.avulsa",
  lRenegociou: "EXISTS (SELECT 1 FROM contas_receber x WHERE x.renegociada_em_id = l.id)",
});
const PAGAR = colunas({
  ...COMUNS, valorPago: reais("c.valor_pago"), saldoRestante: reais("c.saldo_restante"),
  fornecedorId: "c.fornecedor_id", fornecedor: "c.fornecedor", fornecedorCnpj: "c.fornecedor_cnpj", cadastroNome: "f.nome", cadastroDocumento: "f.documento", cadastroAtivo: "f.ativo",
  notaCompraId: "c.nota_compra_id", pedidoCompraId: "c.pedido_compra_id", recebimentoCompraId: "c.recebimento_compra_id", reembolsoTipo: "c.reembolso_tipo",
  despesaId: "d.id",
  reembolsa: "EXISTS (SELECT 1 FROM despesas_campo x WHERE x.reembolso_conta_id = c.id)",
  comissao: "EXISTS (SELECT 1 FROM desempenho_fechamento_linhas x WHERE x.conta_pagar_id = c.id)",
});

type LinhaReceber = Omit<ReceberDaRelacao, "recorrencia" | "contrato" | "cliente" | "medicao" | "_count" | "lancamento" | "rateios" | "recebimentos"> & {
  ocorrencias: number | null; contratoInicio: Date | null; contratoFim: Date | null; contratoPeriodicidade: string | null; contratoIntervalo: number | null;
  clienteNome: string | null; clienteFantasia: string | null; avulsa: boolean | null; renegociou: boolean;
  lancamentoId: string | null; lMedicaoId: string | null; lOrcamentoId: string | null; lContratoId: string | null; lProjetoId: string | null; lAvulsa: boolean | null; lRenegociou: boolean;
};
type LinhaPagar = Omit<PagarDaRelacao, "fornecedorCadastro" | "despesaCampo" | "_count" | "rateios" | "pagamentos"> & {
  cadastroNome: string | null; cadastroDocumento: string | null; cadastroAtivo: boolean | null; despesaId: string | null; reembolsa: boolean; comissao: boolean;
};

/** As baixas de cada conta */
function porConta<T extends { conta: string }>(linhas: readonly T[]): Map<string, Omit<T, "conta">[]> {
  const out = new Map<string, Omit<T, "conta">[]>();
  for (const { conta, ...l } of linhas) { const da = out.get(conta); if (da) da.push(l); else out.set(conta, [l]); }
  return out;
}

export async function lerReceberDaRelacao(empresaId: string, ids: readonly string[], db: Db): Promise<ReceberDaRelacao[]> {
  if (!ids.length) return [];
  const [linhas, baixas, rateios] = await Promise.all([
    db.$queryRaw<LinhaReceber[]>`
      SELECT ${RECEBER} FROM contas_receber c
        LEFT JOIN contas_receber_recorrencias rc ON rc.id = c.recorrencia_id
        LEFT JOIN contratos ct ON ct.id = c.contrato_id
        LEFT JOIN clientes k ON k.id = c.cliente_id
        LEFT JOIN medicoes m ON m.id = c.medicao_id
        LEFT JOIN contas_receber l ON l.id = c.lancamento_id
        LEFT JOIN medicoes lm ON lm.id = l.medicao_id
       WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`,
    db.$queryRaw<{ conta: string; valor: number; jurosMulta: number; desconto: number; tarifa: number }[]>`
      SELECT r.conta_receber_id AS conta, r.valor::float8 AS valor, r.juros_multa::float8 AS "jurosMulta", r.desconto::float8 AS desconto, r.tarifa::float8 AS tarifa
        FROM conta_receber_recebimentos r
       WHERE r.empresa_id = ${empresaId} AND r.estornado_em IS NULL AND ${dosIds(Prisma.sql`r.conta_receber_id`, ids)}`,
    lerRateios(empresaId, "receber", ids, db),
  ]);
  const recebimentos = porConta(baixas);
  return naOrdem(ids, linhas.map(({
    ocorrencias, contratoInicio, contratoFim, contratoPeriodicidade, contratoIntervalo, clienteNome, clienteFantasia, avulsa, renegociou,
    lancamentoId, lMedicaoId, lOrcamentoId, lContratoId, lProjetoId, lAvulsa, lRenegociou, ...c
  }): ReceberDaRelacao => ({
    ...c,
    recorrencia: ocorrencias === null ? null : { ocorrencias },
    contrato: contratoInicio ? { dataInicio: contratoInicio, dataFim: contratoFim, periodicidade: contratoPeriodicidade, intervaloMeses: contratoIntervalo } as VigenciaContrato : null,
    cliente: clienteNome === null ? null : { nome: clienteNome, nomeFantasia: clienteFantasia },
    medicao: avulsa === null ? null : { avulsa }, _count: { renegociadas: renegociou ? 1 : 0 },
    lancamento: lancamentoId === null ? null : {
      medicaoId: lMedicaoId, orcamentoId: lOrcamentoId, contratoId: lContratoId, projetoId: lProjetoId,
      medicao: lAvulsa === null ? null : { avulsa: lAvulsa }, _count: { renegociadas: lRenegociou ? 1 : 0 },
    },
    recebimentos: recebimentos.get(c.id) ?? [], rateios: rateios.get(c.id) ?? [],
  })));
}

export async function lerPagarDaRelacao(empresaId: string, ids: readonly string[], db: Db): Promise<PagarDaRelacao[]> {
  if (!ids.length) return [];
  const [linhas, baixas, rateios] = await Promise.all([
    db.$queryRaw<LinhaPagar[]>`
      SELECT ${PAGAR} FROM contas_pagar c
        LEFT JOIN fornecedores f ON f.id = c.fornecedor_id
        LEFT JOIN despesas_campo d ON d.conta_pagar_id = c.id
       WHERE c.empresa_id = ${empresaId} AND ${dosIds(Prisma.sql`c.id`, ids)}`,
    // Só os pagamentos valendo (PAGAMENTO_VALENDO), das contas da empresa
    db.$queryRaw<{ conta: string; valor: number }[]>`
      SELECT p.conta_pagar_id AS conta, p.valor::float8 AS valor
        FROM pagamentos_conta_pagar p JOIN contas_pagar c ON c.id = p.conta_pagar_id
       WHERE c.empresa_id = ${empresaId} AND p.estornado_em IS NULL AND ${dosIds(Prisma.sql`p.conta_pagar_id`, ids)}`,
    lerRateios(empresaId, "pagar", ids, db),
  ]);
  const pagamentos = porConta(baixas);
  return naOrdem(ids, linhas.map(({ cadastroNome, cadastroDocumento, cadastroAtivo, despesaId, reembolsa, comissao, ...c }): PagarDaRelacao => ({
    ...c,
    fornecedorCadastro: c.fornecedorId && cadastroNome !== null ? { id: c.fornecedorId, nome: cadastroNome, documento: cadastroDocumento, ativo: !!cadastroAtivo } : null,
    despesaCampo: despesaId === null ? null : { id: despesaId }, _count: { despesasReembolso: reembolsa ? 1 : 0, fechamentoLinhas: comissao ? 1 : 0 },
    pagamentos: pagamentos.get(c.id) ?? [], rateios: rateios.get(c.id) ?? [],
  })));
}
