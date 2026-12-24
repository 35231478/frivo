import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";
import { recalcularReembolso, travarColaborador } from "@/lib/reembolso/servidor";
import { agendarPush, notificarDespesaCorrigida } from "@/lib/push/eventos";
import { ACAO_CORRIGIDA, bloqueioDaCorrecao, MSG_CORRIGIR_NADA, type CorrecaoDespesa } from "@/lib/execucao/corrigir-despesa";
import { mudancasDaDespesa, type CategoriaDespesa, type MeioDespesa, type Pagamento } from "@/lib/tecnico/despesas";

type Resultado = { ok: true; status: number; dados: { id: string } } | { ok: false; status: number; erro: string };
const falha = (status: number, erro: string): Resultado => ({ ok: false, status, erro });
const MSG_MUDOU = "A despesa mudou enquanto a tela estava aberta. Abra de novo.";

/** O escritório corrige valor e categoria antes de pagar. Tudo numa transação: a despesa, a conta do reembolso e o histórico. */
export async function corrigirDespesaEscritorio(empresaId: string, id: string, usuarioId: string, c: CorrecaoDespesa): Promise<Resultado> {
  const dona = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: { tecnicoId: true, usuarioId: true } });
  if (!dona) return falha(404, "Despesa não encontrada. Atualize a página.");
  let trilhaId = "";
  const r = await prisma.$transaction(async (tx): Promise<Resultado> => {
    // A mesma trava da aprovação e da antecipação: a conta do colaborador não muda no meio
    await travarColaborador(tx, empresaId, dona.tecnicoId);
    const d = await tx.despesaCampo.findFirst({
      where: { id, empresaId },
      select: {
        status: true, clientId: true, categoria: true, valor: true, data: true, pagamento: true, pagamentoMeio: true, descricao: true, contaPagarId: true, reembolsoContaId: true,
        reembolsoConta: { select: { status: true, valorPago: true } },
      },
    });
    if (!d) return falha(404, "Despesa não encontrada. Atualize a página.");
    const bloqueio = bloqueioDaCorrecao({ status: d.status, pagamento: d.pagamento, contaPagar: d.contaPagarId, reembolso: d.reembolsoConta ? { status: d.reembolsoConta.status, pago: Number(d.reembolsoConta.valorPago) } : null });
    if (bloqueio) return falha(409, bloqueio);
    const antes = { categoria: d.categoria as CategoriaDespesa, valor: Number(d.valor), data: chaveDiaCivil(d.data), pagamento: d.pagamento as Pagamento, meio: d.pagamentoMeio as MeioDespesa | null, descricao: d.descricao };
    const mudancas = mudancasDaDespesa(antes, { ...antes, categoria: c.categoria, valor: c.valor });
    if (!mudancas.length) return falha(400, MSG_CORRIGIR_NADA);
    // Só passa se nada mudou desde a leitura (a aprovação ou a correção do colaborador pelo app)
    const { count } = await tx.despesaCampo.updateMany({
      where: { id, empresaId, status: d.status, valor: d.valor, categoria: d.categoria, contaPagarId: d.contaPagarId, reembolsoContaId: d.reembolsoContaId },
      data: { valor: c.valor, categoria: c.categoria },
    });
    if (!count) return falha(409, MSG_MUDOU);
    if (d.status === "APROVADA" && d.reembolsoContaId) {
      const refeita = await recalcularReembolso(tx, { empresaId, contaId: d.reembolsoContaId, tecnicoId: dona.tecnicoId, categoriaNova: c.categoria !== d.categoria ? c.categoria : null });
      if (!refeita) throw new ErroPaga();
    }
    trilhaId = (await tx.despesaCampoHistorico.create({
      data: { empresaId, despesaId: id, clientId: d.clientId, tecnicoId: dona.tecnicoId, usuarioId, acao: ACAO_CORRIGIDA, detalhes: `${mudancas.join(" · ")} · Motivo: ${c.motivo}` }, select: { id: true },
    })).id;
    return { ok: true, status: 200, dados: { id } };
  }, { timeout: 20_000 }).catch((e) => {
    if (e instanceof ErroPaga) return falha(409, MSG_MUDOU);
    // A conta do reembolso é de um mês fechado: a correção inteira volta, com o motivo
    if (e instanceof ErroMesFechado) return falha(409, e.message);
    throw e;
  });
  if (r.ok) agendarPush(() => notificarDespesaCorrigida(empresaId, id, trilhaId, c.motivo));
  return r;
}

/** A conta foi paga entre a leitura e a gravação: a correção inteira volta */
class ErroPaga extends Error {}
