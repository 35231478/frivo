/**
 * A Relação de contas a receber/pagar no servidor (regras em relacao-contas.ts): busca as parcelas do mês, só da
 * empresa, pelo "Filtrar período por" do CA:
 *  - Vencimento (caixa): as contas com vencimento no mês;
 *  - Competência: as contas com competência no mês (sem competência, vale o vencimento, como a Visão de competência);
 *  - Baixa (pago/recebido): o que foi pago ou recebido no mês, uma linha por conta e dia da baixa (as mesmas baixas do
 *    fluxo de caixa: estorno e conta cancelada ficam fora). O em aberto e a perda da conta vão na linha da última baixa
 *    dela no mês, para não contar duas vezes.
 * Ficam fora: a conta cancelada, a excluída e o lançamento parcelado do receber (as cobranças são as parcelas).
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveHojeBR, periodoDiaCivil } from "@/lib/fuso";
import { lerPeriodo } from "@/lib/periodo";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { valorAPagar } from "@/lib/financeiro/lista-pagar";
import { FORNECEDOR_DA_CONTA, fontesDoRealizado } from "@/lib/financeiro/movimentos-server";
import { hrefContaPagar, movimentosRealizados } from "@/lib/financeiro/movimentos";
import { recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { diasDoMes, ladosDaUrl, montarRelacao, type Lado, type ParamsRelacao, type ParcelaRelacao, type Relacao } from "@/lib/financeiro/relacao-contas";
import { pode, type Permissoes } from "@/lib/permissoes";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => c.nomeFantasia ?? c.nome;

const SELECT_RECEBER = {
  id: true, descricao: true, status: true, valor: true, valorRecebido: true, valorPerda: true,
  dataVencimento: true, dataCompetencia: true,
  cliente: { select: { nome: true, nomeFantasia: true } },
  recebimentos: { where: { estornadoEm: null }, select: { valor: true, jurosMulta: true, desconto: true, tarifa: true } },
} as const;
const SELECT_PAGAR = {
  id: true, descricao: true, status: true, valorPago: true, saldoRestante: true,
  dataVencimento: true, dataCompetencia: true, ...FORNECEDOR_DA_CONTA,
  pagamentos: { where: PAGAMENTO_VALENDO, select: { valor: true } },
} as const;

type ContaReceberRel = {
  id: string; descricao: string; status: string; valor: unknown; valorRecebido: unknown; valorPerda: unknown;
  dataVencimento: Date | null; dataCompetencia: Date | null; cliente: { nome: string; nomeFantasia: string | null };
  recebimentos: { valor: unknown; jurosMulta: unknown; desconto: unknown; tarifa: unknown }[];
};
type ContaPagarRel = {
  id: string; descricao: string; status: string; valorPago: unknown; saldoRestante: unknown;
  dataVencimento: Date | null; dataCompetencia: Date | null; pagamentos: { valor: unknown }[];
} & Parameters<typeof fornecedorDaConta>[0];

/** A conta a receber como parcela do relatório (sem a data: quem chama põe) */
function daReceber(c: ContaReceberRel): Omit<ParcelaRelacao, "data"> {
  // O que entrou: as baixas (com juros e multa, menos desconto e tarifa); a recebida antiga, sem baixa gravada, pelo valor
  const baixado = c.recebimentos.length ? c.recebimentos.reduce((s, r) => s + cent(dinheiroDoRecebimento(r)), 0) : cent(recebidoDaConta(c));
  return {
    id: c.id, lado: "receber", descricao: c.descricao, nome: nomeCliente(c.cliente),
    vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null,
    aberto: cent(saldoDaConta(c)), baixado, perda: c.status === "PERDA" ? cent(c.valorPerda) : 0, href: hrefContaReceber(c.id),
  };
}
function daPagar(c: ContaPagarRel): Omit<ParcelaRelacao, "data"> {
  // A conta antiga, paga sem pagamento gravado, pelo valor pago
  const baixado = c.pagamentos.length ? c.pagamentos.reduce((s, p) => s + cent(p.valor), 0) : cent(c.valorPago);
  return {
    id: c.id, lado: "pagar", descricao: c.descricao, nome: fornecedorDaConta(c).nome,
    vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null,
    aberto: cent(valorAPagar(c) ?? 0), baixado, perda: 0, href: hrefContaPagar(c.id),
  };
}

/** As parcelas do mês, já com a data do relatório */
export async function parcelasDaRelacao(empresaId: string, p: ParamsRelacao, agora = new Date()): Promise<ParcelaRelacao[]> {
  const { de, ate } = diasDoMes(p.mes);
  const lados = new Set<Lado>(p.lados);
  const BASE_RECEBER = { empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] as ("CANCELADO" | "PARCELADO")[] } };
  const BASE_PAGAR = { empresaId, status: { not: "CANCELADO" as const } };

  if (p.filtro !== "baixa") {
    const faixa = periodoDiaCivil(de, ate)!;
    // Competência: a data dela; sem ela, o vencimento (lib/listas/filtros, "Data do lançamento")
    const condicao = p.filtro === "competencia"
      ? { OR: [{ dataCompetencia: faixa }, { dataCompetencia: null, dataVencimento: faixa }] }
      : { dataVencimento: faixa };
    const [receber, pagar] = await Promise.all([
      lados.has("receber") ? prisma.contaReceber.findMany({ where: { ...BASE_RECEBER, ...condicao }, select: SELECT_RECEBER }) : [],
      lados.has("pagar") ? prisma.contaPagar.findMany({ where: { ...BASE_PAGAR, ...condicao }, select: SELECT_PAGAR }) : [],
    ]);
    const dataDe = (c: { dataVencimento: Date | null; dataCompetencia: Date | null }) =>
      chaveDiaCivil((p.filtro === "competencia" ? c.dataCompetencia ?? c.dataVencimento : c.dataVencimento)!);
    return [
      ...(receber as ContaReceberRel[]).map((c) => ({ ...daReceber(c), data: dataDe(c) })),
      ...(pagar as ContaPagarRel[]).map((c) => ({ ...daPagar(c), data: dataDe(c) })),
    ];
  }

  // Baixa: as baixas do mês, as mesmas do fluxo de caixa
  const periodo = lerPeriodo({ de, ate }, agora);
  const movimentos = movimentosRealizados(await fontesDoRealizado(empresaId, periodo), periodo.dias)
    .filter((m) => (m.origem === "PAGAMENTO" ? lados.has("pagar") : m.origem === "RECEBIMENTO" || m.origem === "RECEBIDA_ANTIGA" ? lados.has("receber") : false));
  // Conta e dia → o que entrou ou saiu
  const porContaDia = new Map<string, { contaId: string; lado: Lado; dia: string; valor: number }>();
  for (const m of movimentos) {
    const lado: Lado = m.origem === "PAGAMENTO" ? "pagar" : "receber";
    const k = `${lado}|${m.contaId}|${m.dia}`;
    const atual = porContaDia.get(k);
    if (atual) atual.valor += cent(m.valor);
    else porContaDia.set(k, { contaId: m.contaId, lado, dia: m.dia, valor: cent(m.valor) });
  }
  const ids = (lado: Lado) => [...new Set([...porContaDia.values()].filter((b) => b.lado === lado).map((b) => b.contaId))];
  const [receber, pagar] = await Promise.all([
    ids("receber").length ? prisma.contaReceber.findMany({ where: { empresaId, id: { in: ids("receber") } }, select: SELECT_RECEBER }) : [],
    ids("pagar").length ? prisma.contaPagar.findMany({ where: { empresaId, id: { in: ids("pagar") } }, select: SELECT_PAGAR }) : [],
  ]);
  const contas = new Map<string, Omit<ParcelaRelacao, "data">>([
    ...(receber as ContaReceberRel[]).map((c) => [`receber|${c.id}`, daReceber(c)] as const),
    ...(pagar as ContaPagarRel[]).map((c) => [`pagar|${c.id}`, daPagar(c)] as const),
  ]);
  // A última baixa de cada conta no mês leva o em aberto e a perda dela
  const ultima = new Map<string, string>();
  for (const b of porContaDia.values()) {
    const k = `${b.lado}|${b.contaId}`;
    if (!ultima.has(k) || b.dia > ultima.get(k)!) ultima.set(k, b.dia);
  }
  const out: ParcelaRelacao[] = [];
  for (const b of porContaDia.values()) {
    const conta = contas.get(`${b.lado}|${b.contaId}`);
    if (!conta) continue;
    const ehUltima = ultima.get(`${b.lado}|${b.contaId}`) === b.dia;
    out.push({
      ...conta, id: `${conta.id}|${b.dia}`, data: b.dia, baixado: b.valor,
      aberto: ehUltima ? conta.aberto : 0, perda: ehUltima ? conta.perda : 0,
    });
  }
  return out;
}

/** Os lados que a pessoa vê: o receber com a permissão do Contas a receber, o pagar com a do Contas a pagar */
export function ladosPermitidos(u: { permissoes: Permissoes | null | undefined; role?: string }): Lado[] {
  return [
    ...(pode(u.permissoes, "financeiro", "visualizar", u.role) ? (["pagar"] as const) : []),
    ...(pode(u.permissoes, "financeiro", "contasReceber", u.role) ? (["receber"] as const) : []),
  ];
}

/** Os lados pedidos na URL que a pessoa pode ver; nenhum deles, todos os que ela vê */
export function ladosDoPedido(pedido: string | undefined, permitidos: Lado[]): Lado[] {
  const lados = ladosDaUrl(pedido).filter((l) => permitidos.includes(l));
  return lados.length ? lados : permitidos;
}

export async function relacaoContasDaEmpresa(empresaId: string, p: ParamsRelacao, agora = new Date()): Promise<Relacao> {
  return montarRelacao(await parcelasDaRelacao(empresaId, p, agora), chaveHojeBR(0, agora));
}
