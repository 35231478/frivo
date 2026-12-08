/**
 * Fluxo de caixa, aba Realizado (auditoria 05/12, D6): busca no banco, só da empresa, os recebimentos e pagamentos do
 * período e passa pelas regras puras de lib/financeiro/fluxo-caixa (as mesmas dos testes). Aba Previsto (R6): as contas
 * a pagar em aberto pelo vencimento, pelo mesmo caminho. O período é o da casa
 * (lib/periodo): a coluna pode ter só o dia (meia-noite UTC) ou o instante, e os dois caem no dia de Brasília.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { faixasDiaOuInstante, type Periodo } from "@/lib/periodo";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { montarAPagarPrevisto, montarRealizado, STATUS_PAGAR_EM_ABERTO, type APagarPrevisto, type Realizado } from "@/lib/financeiro/fluxo-caixa";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";

type Db = Prisma.TransactionClient | typeof prisma;

const nomeCliente = (c: { nome: string; nomeFantasia: string | null }) => c.nomeFantasia ?? c.nome;

/** A condição do período numa coluna que guarda dia civil ou instante (o dia de Brasília); todo o período = nenhuma */
function faixaDaColuna(periodo: Pick<Periodo, "dias" | "gte" | "lt">) {
  const faixas = faixasDiaOuInstante(periodo as Periodo);
  return (coluna: string) => (faixas ? { OR: faixas.map((f) => ({ [coluna]: f })) } : {});
}

const FORNECEDOR_DA_CONTA = {
  fornecedorId: true, fornecedor: true, fornecedorCnpj: true,
  fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
} as const;

/**
 * Aba Previsto (R6): as contas a pagar em aberto com vencimento no período, só da empresa, pelo que falta pagar (o
 * saldo da conta, o mesmo da ficha). Cancelada e paga ficam fora. O total soma a lista devolvida.
 */
export async function aPagarPrevistoNoPeriodo(empresaId: string, periodo: Pick<Periodo, "dias" | "gte" | "lt">, db: Db = prisma): Promise<APagarPrevisto> {
  const naFaixa = faixaDaColuna(periodo);
  const contas = await db.contaPagar.findMany({
    where: { empresaId, status: { in: [...STATUS_PAGAR_EM_ABERTO] }, saldoRestante: { gt: 0 }, dataVencimento: { not: null }, ...naFaixa("dataVencimento") },
    select: { id: true, numero: true, descricao: true, valorTotal: true, saldoRestante: true, status: true, dataVencimento: true, ...FORNECEDOR_DA_CONTA },
  });
  return montarAPagarPrevisto(contas.map((c) => ({ ...c, nome: fornecedorDaConta(c).nome })), periodo.dias);
}

/** Entradas e saídas do período pela data do dinheiro, com o saldo (os totais somam a lista devolvida) */
export async function realizadoNoPeriodo(empresaId: string, periodo: Pick<Periodo, "dias" | "gte" | "lt">, db: Db = prisma): Promise<Realizado> {
  const naFaixa = faixaDaColuna(periodo);
  const [recebimentos, antigas, pagamentos] = await Promise.all([
    db.contaReceberRecebimento.findMany({
      // Estornado não entrou; conta cancelada ou excluída fica fora
      where: { empresaId, estornadoEm: null, contaReceber: { empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, ...naFaixa("data") },
      select: {
        id: true, valor: true, jurosMulta: true, desconto: true, data: true, estornadoEm: true,
        contaReceber: { select: { id: true, numero: true, descricao: true, valor: true, status: true, excluidaEm: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
      },
    }),
    // A recebida antiga (antes dos recebimentos): a mesma regra do "Recebido no mês" do painel (recebidoNoPeriodo)
    db.contaReceber.findMany({
      where: { empresaId, status: "RECEBIDO", valorRecebido: 0, excluidaEm: null, dataRecebimento: { not: null }, ...naFaixa("dataRecebimento") },
      select: { id: true, numero: true, descricao: true, valor: true, status: true, valorRecebido: true, dataRecebimento: true, excluidaEm: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    }),
    db.pagamentoContaPagar.findMany({
      where: { ...PAGAMENTO_VALENDO, contaPagar: { empresaId, status: { not: "CANCELADO" } }, ...naFaixa("dataPagamento") },
      select: {
        id: true, valor: true, dataPagamento: true, estornadoEm: true,
        contaPagar: {
          select: {
            id: true, numero: true, descricao: true, valorTotal: true, status: true, ...FORNECEDOR_DA_CONTA,
          },
        },
      },
    }),
  ]);
  return montarRealizado({
    recebimentos: recebimentos.map((r) => ({
      // O dinheiro que entrou: boleto pago com atraso traz juros e multa; com desconto, menos
      id: r.id, valor: dinheiroDoRecebimento(r), data: r.data, estornadoEm: r.estornadoEm,
      conta: { ...r.contaReceber, nome: nomeCliente(r.contaReceber.cliente) },
    })),
    antigas: antigas.map((c) => ({ ...c, nome: nomeCliente(c.cliente) })),
    pagamentos: pagamentos.map((p) => ({
      id: p.id, valor: p.valor, dataPagamento: p.dataPagamento, estornadoEm: p.estornadoEm,
      conta: { ...p.contaPagar, nome: fornecedorDaConta(p.contaPagar).nome },
    })),
  }, periodo.dias);
}
