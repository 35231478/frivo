/**
 * DESFAZER A APROVAÇÃO de uma despesa de campo — lado do banco (regras e textos em lib/execucao/desfazer-despesa.ts).
 * Decisão do dono do produto (12/12), regra 3: desaprovar estorna a conta gerada, com aviso se ela já estiver paga.
 * Tudo numa transação: a despesa volta para "A aprovar", a conta ligada é estornada e cancelada (pela empresa) ou
 * refeita sem ela (reembolso), e a trilha da despesa guarda quem, quando e por quê.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { estornarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { meioDaConta } from "@/lib/financeiro/despesa-campo-conta";
import { tirarDoReembolso, travarColaborador } from "@/lib/reembolso/servidor";
import {
  detalheDoDesfazer, motivoDesaprovarValido, precisaConfirmarEstorno, MSG_CONFIRMAR_ESTORNO, MSG_MOTIVO_DESAPROVAR, MSG_SO_APROVADA,
  type ImpactoDesfazer,
} from "@/lib/execucao/desfazer-despesa";

type Db = Prisma.TransactionClient | typeof prisma;
type Resultado<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string; precisaConfirmar?: true };

const SELECT_DESPESA = { id: true, status: true, pagamento: true, tecnicoId: true, clientId: true, contaPagarId: true, reembolsoContaId: true } as const;

/** A conta ligada à despesa: a já paga (pela empresa) ou a antiga do reembolso (1-1), senão a do reembolso (o grupo) */
const contaLigada = (d: { contaPagarId: string | null; reembolsoContaId: string | null }) => d.contaPagarId ?? d.reembolsoContaId;

async function calcularImpacto(db: Db, empresaId: string, d: { id: string; pagamento: string; contaPagarId: string | null; reembolsoContaId: string | null }): Promise<ImpactoDesfazer> {
  const id = contaLigada(d);
  const pagamento = d.pagamento === "EMPRESA" ? "EMPRESA" : "PROPRIO";
  const conta = id ? await db.contaPagar.findFirst({
    where: { id, empresaId },
    select: { id: true, numero: true, status: true, contaBancaria: { select: { nome: true, tipo: true } }, pagamentos: { where: { estornadoEm: null }, select: { valor: true } } },
  }) : null;
  if (!conta || conta.status === "CANCELADO") return { pagamento, conta: null, outras: { quantas: 0, valor: 0 } };
  const pago = Math.round(conta.pagamentos.reduce((s, p) => s + Number(p.valor) * 100, 0)) / 100;
  // As outras despesas da conta do reembolso (só o grupo tem mais de uma)
  const outras = !d.contaPagarId && d.reembolsoContaId
    ? await db.despesaCampo.aggregate({ where: { reembolsoContaId: d.reembolsoContaId, empresaId, status: "APROVADA", id: { not: d.id } }, _count: { _all: true }, _sum: { valor: true } })
    : null;
  return {
    pagamento,
    conta: { id: conta.id, numero: conta.numero, valorPago: pago, onde: conta.contaBancaria?.nome ?? null, cartao: !!conta.contaBancaria && meioDaConta(conta.contaBancaria.tipo) === "CARTAO" },
    outras: { quantas: outras?._count._all ?? 0, valor: Number(outras?._sum.valor ?? 0) },
  };
}

/** O que acontece ao desaprovar (a tela mostra antes de confirmar) */
export async function impactoDeDesaprovar(empresaId: string, id: string): Promise<Resultado<ImpactoDesfazer>> {
  const d = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: SELECT_DESPESA });
  if (!d) return { ok: false, status: 404, erro: "Despesa não encontrada." };
  if (d.status !== "APROVADA") return { ok: false, status: 409, erro: MSG_SO_APROVADA };
  return { ok: true, status: 200, dados: await calcularImpacto(prisma, empresaId, d) };
}

/** Estorna todos os pagamentos ainda válidos da conta (o motivo vai em cada um) */
async function estornarTudo(tx: Prisma.TransactionClient, empresaId: string, contaId: string, motivo: string, usuarioId: string) {
  const pgs = await tx.pagamentoContaPagar.findMany({ where: { contaPagarId: contaId, estornadoEm: null }, select: { id: true }, orderBy: { criadoEm: "desc" } });
  for (const pg of pgs) await estornarPagamentoPagar(tx, { empresaId, contaId, pagamentoId: pg.id, motivo, usuarioId });
}

/**
 * Desaprova: a despesa volta para "A aprovar" (sem decisão) e a conta gerada é desfeita. Conta já paga só com
 * `confirmarEstorno` (a tela mostrou o aviso). Dois cliques: só o primeiro passa.
 */
export async function desaprovarDespesa(
  empresaId: string, id: string, usuarioId: string, op: { motivo: string; confirmarEstorno?: boolean },
): Promise<Resultado<{ impacto: ImpactoDesfazer; contaCancelada: boolean }>> {
  if (!motivoDesaprovarValido(op.motivo)) return { ok: false, status: 400, erro: MSG_MOTIVO_DESAPROVAR };
  const motivo = op.motivo.trim().slice(0, 300);
  const d = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: SELECT_DESPESA });
  if (!d) return { ok: false, status: 404, erro: "Despesa não encontrada." };
  if (d.status !== "APROVADA") return { ok: false, status: 409, erro: MSG_SO_APROVADA };
  try {
    return await prisma.$transaction(async (tx) => {
      // Do bolso: a mesma trava da aprovação (o grupo do colaborador não muda no meio)
      if (d.pagamento !== "EMPRESA") await travarColaborador(tx, empresaId, d.tecnicoId);
      const impacto = await calcularImpacto(tx, empresaId, d);
      if (precisaConfirmarEstorno(impacto) && !op.confirmarEstorno) return { ok: false as const, status: 409, erro: MSG_CONFIRMAR_ESTORNO, precisaConfirmar: true as const };
      // Trava: só passa se a despesa ainda está aprovada e ligada às mesmas contas (antecipar no meio muda a conta)
      const { count } = await tx.despesaCampo.updateMany({
        where: { id, empresaId, status: "APROVADA", contaPagarId: d.contaPagarId, reembolsoContaId: d.reembolsoContaId },
        data: { status: "PENDENTE", decididoPorId: null, decididoEm: null, contaPagarId: null, reembolsoContaId: null, antecipadaEm: null, antecipadaPorId: null, antecipacaoMotivo: null },
      });
      if (!count) return { ok: false as const, status: 409, erro: "A despesa mudou enquanto a tela estava aberta. Abra de novo." };
      const motivoConta = `Despesa de campo desaprovada: ${motivo}`.slice(0, 500);
      let contaCancelada = false;
      if (impacto.conta) {
        if (impacto.conta.valorPago > 0) await estornarTudo(tx, empresaId, impacto.conta.id, motivoConta, usuarioId);
        if (d.contaPagarId) {
          // A conta só desta despesa (a já paga pela empresa, ou o reembolso antigo): cancelada, com o motivo e o evento
          await tx.contaPagar.update({ where: { id: d.contaPagarId }, data: { status: "CANCELADO", motivoCancelamento: motivoConta } });
          await tx.contaPagarEvento.create({ data: { empresaId, contaPagarId: d.contaPagarId, tipo: "CANCELADA", detalhe: motivoConta, usuarioId } });
          contaCancelada = true;
        } else {
          contaCancelada = (await tirarDoReembolso(tx, { empresaId, despesaId: id, contaId: impacto.conta.id, tecnicoId: d.tecnicoId, motivo, usuarioId })).cancelada;
        }
      }
      await tx.despesaCampoHistorico.create({
        data: { empresaId, despesaId: id, clientId: d.clientId, tecnicoId: d.tecnicoId, usuarioId, acao: "DESAPROVADA", detalhes: detalheDoDesfazer(impacto, motivo) },
      });
      return { ok: true as const, status: 200, dados: { impacto, contaCancelada } };
    }, { timeout: 20_000 });
  } catch (e) {
    if (e instanceof ErroConta) return { ok: false, status: e.status, erro: e.message };
    throw e;
  }
}
