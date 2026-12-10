/**
 * Contas bancárias no servidor: o saldo de cada conta, a situação do boleto (a integração ligada à conta), a conta
 * padrão e o movimento que trava a exclusão. Tudo da empresa de quem chama.
 *
 * Saldo de hoje = saldo inicial (na data informada) + o que entrou na conta desde então (recebimentos não estornados,
 * com juros e multa e menos o desconto: o que o banco de fato recebeu) − o que saiu dela (pagamentos de contas a pagar
 * não estornados, com os juros e a multa que já vêm no valor). Pagamento sem conta (os anteriores à conta de
 * pagamento) não sai de nenhuma, e a tela avisa.
 */
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import type { TomStatus } from "@/components/ui/status-pill";

export interface SituacaoBoletoConta { tom: TomStatus; texto: string; codigo: "LIGADA" | "VENCENDO" | "VENCIDO" | "ERRO" | "DESLIGADA"; causa?: string }

/**
 * A situação do boleto de uma conta pela integração ligada a ela (null = a conta não emite boleto). Ordem: desligada,
 * certificado vencido, com erro (a última conversa com o banco falhou, com a causa), certificado vencendo, ligada.
 */
export function situacaoBoletoDaIntegracao(
  integ: { ativo: boolean; certificado: string | null; ultimoErro?: string | null } | null, agora: Date = new Date(),
): SituacaoBoletoConta | null {
  if (!integ) return null;
  if (!integ.ativo) return { codigo: "DESLIGADA", tom: "previsto", texto: "Desligada" };
  let cert: ReturnType<typeof situacaoDoCertificadoPem> = null;
  try { cert = situacaoDoCertificadoPem(descriptografar(integ.certificado), agora); } catch { cert = null; }
  if (cert?.vencido) return { codigo: "VENCIDO", tom: "atrasado", texto: "Certificado vencido" };
  if (integ.ultimoErro) return { codigo: "ERRO", tom: "atrasado", texto: "Com erro", causa: integ.ultimoErro };
  if (cert?.vencendo) return { codigo: "VENCENDO", tom: "atencao", texto: cert.dias === 0 ? "Certificado vence hoje" : `Certificado vence em ${cert.dias} ${cert.dias === 1 ? "dia" : "dias"}` };
  return { codigo: "LIGADA", tom: "ok", texto: "Ligada" };
}

type ContaSaldo = { id: string; saldoInicial: unknown; saldoInicialEm: Date | null };
const num = (v: unknown) => (v == null ? 0 : Number(v));
const centavos = (v: number) => Math.round(v * 100) / 100;

/** O que entrou em cada conta (desde a data do saldo inicial, quando há) */
async function recebidoPorConta(empresaId: string, contas: ContaSaldo[]): Promise<Map<string, number>> {
  if (!contas.length) return new Map();
  const grupos = await prisma.contaReceberRecebimento.groupBy({
    by: ["contaBancariaId"],
    where: {
      empresaId, estornadoEm: null,
      OR: contas.map((c) => ({ contaBancariaId: c.id, ...(c.saldoInicialEm && { data: { gte: c.saldoInicialEm } }) })),
    },
    _sum: { valor: true, jurosMulta: true, desconto: true },
  });
  return new Map(grupos.map((g) => [g.contaBancariaId!, centavos(num(g._sum.valor) + num(g._sum.jurosMulta) - num(g._sum.desconto))]));
}

/** O que saiu de cada conta (desde a data do saldo inicial, quando há): pagamentos de contas a pagar não estornados */
async function pagoPorConta(empresaId: string, contas: ContaSaldo[]): Promise<Map<string, number>> {
  if (!contas.length) return new Map();
  const grupos = await prisma.pagamentoContaPagar.groupBy({
    by: ["contaBancariaId"],
    where: {
      contaPagar: { empresaId }, estornadoEm: null,
      OR: contas.map((c) => ({ contaBancariaId: c.id, ...(c.saldoInicialEm && { dataPagamento: { gte: c.saldoInicialEm } }) })),
    },
    _sum: { valor: true },
  });
  return new Map(grupos.map((g) => [g.contaBancariaId!, centavos(num(g._sum.valor))]));
}

export interface DadosDaConta {
  saldo: number;
  recebido: number;
  pago: number;
  /** Cobranças, recebimentos, despesas e pagamentos que usam a conta: com movimento, a conta não é excluída (inativa) */
  movimentos: number;
  boleto: SituacaoBoletoConta | null;
}

/** Saldo, movimento e situação do boleto de cada conta (as linhas da lista e a gaveta) */
export async function dadosDasContas(empresaId: string, contas: ContaSaldo[]): Promise<Map<string, DadosDaConta>> {
  const ids = contas.map((c) => c.id);
  if (!ids.length) return new Map();
  const [recebido, pago, cobrancas, recebimentos, despesas, pagamentos, integracoes] = await Promise.all([
    recebidoPorConta(empresaId, contas),
    pagoPorConta(empresaId, contas),
    prisma.contaReceber.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.contaReceberRecebimento.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.contaPagar.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.pagamentoContaPagar.groupBy({ by: ["contaBancariaId"], where: { contaPagar: { empresaId }, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.integracaoInter.findMany({ where: { empresaId, contaBancariaId: { in: ids } }, select: { contaBancariaId: true, ativo: true, certificado: true, ultimoErro: true } }),
  ]);
  const contar = (gs: { contaBancariaId: string | null; _count: { _all: number } }[]) => new Map(gs.map((g) => [g.contaBancariaId!, g._count._all]));
  const usos = [contar(cobrancas), contar(recebimentos), contar(despesas), contar(pagamentos)];
  const integ = new Map(integracoes.map((i) => [i.contaBancariaId!, i]));
  return new Map(contas.map((c) => {
    const r = recebido.get(c.id) ?? 0;
    const p = pago.get(c.id) ?? 0;
    return [c.id, {
      saldo: centavos(num(c.saldoInicial) + r - p),
      recebido: r,
      pago: p,
      movimentos: usos.reduce((s, m) => s + (m.get(c.id) ?? 0), 0),
      boleto: situacaoBoletoDaIntegracao(integ.get(c.id) ?? null),
    }];
  }));
}

/** O saldo somado das contas ativas (o rodapé da lista) */
export async function saldoDasContasAtivas(empresaId: string): Promise<number> {
  const contas = await prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, saldoInicial: true, saldoInicialEm: true } });
  const [recebido, pago] = await Promise.all([recebidoPorConta(empresaId, contas), pagoPorConta(empresaId, contas)]);
  return centavos(contas.reduce((s, c) => s + num(c.saldoInicial) + (recebido.get(c.id) ?? 0) - (pago.get(c.id) ?? 0), 0));
}

/** A conta que vem marcada nas cobranças e nas despesas novas (ativa); null = nenhuma escolhida */
export { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";

/** O motivo que impede excluir a conta (null = pode): movimento ou boleto ligado */
export async function motivoNaoExcluirConta(empresaId: string, id: string): Promise<string | null> {
  const [cobrancas, recebimentos, despesas, pagamentos, integ] = await Promise.all([
    prisma.contaReceber.count({ where: { empresaId, contaBancariaId: id } }),
    prisma.contaReceberRecebimento.count({ where: { empresaId, contaBancariaId: id } }),
    prisma.contaPagar.count({ where: { empresaId, contaBancariaId: id } }),
    prisma.pagamentoContaPagar.count({ where: { contaPagar: { empresaId }, contaBancariaId: id } }),
    prisma.integracaoInter.count({ where: { empresaId, contaBancariaId: id } }),
  ]);
  if (cobrancas || recebimentos || despesas || pagamentos) {
    const partes = [
      cobrancas && `${cobrancas} ${cobrancas === 1 ? "cobrança usa" : "cobranças usam"} esta conta`,
      recebimentos && `${recebimentos} ${recebimentos === 1 ? "recebimento caiu" : "recebimentos caíram"} nela`,
      despesas && `${despesas} ${despesas === 1 ? "despesa sai" : "despesas saem"} dela`,
      pagamentos && `${pagamentos} ${pagamentos === 1 ? "pagamento saiu" : "pagamentos saíram"} dela`,
    ].filter(Boolean) as string[];
    const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0];
    return `Excluir bloqueado: ${lista}. Inative para tirá-la dos lançamentos novos.`;
  }
  if (integ) return "Excluir bloqueado: o boleto cai nesta conta. Desligue “Emite boleto” antes.";
  return null;
}
