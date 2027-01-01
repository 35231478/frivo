/**
 * A liberação da cobrança da fatura da OS antes da nota (regras em lib/faturamento/boleto-sem-nota). Só muda a situação da
 * conta, de "Previsto" para "A receber", que é o que a nota autorizada faria: a emissão no banco é a de sempre.
 */
import { prisma } from "@/lib/prisma";
import { cobreOs } from "@/lib/faturamento/boleto-sem-nota";
import { PEDIDOS_DA_ROTINA } from "@/lib/financeiro/boleto-pedido";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { cobrancasDaMedicao, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";

export const SELECT_COBRE_OS = { avulsa: true, itens: { select: { ordemServicoId: true, orcamento: { select: { osGerada: { select: { id: true } } } } } } } as const;

export interface FaturaSemNota { medicaoId: string; retido: number; comNota: boolean }

/** A fatura da OS que ainda espera a nota, pela fatura ou por uma conta dela. Outra fatura, ou com a nota: null */
export async function faturaDaOsSemNota(empresaId: string, de: { medicaoId: string } | { contaId: string }): Promise<FaturaSemNota | null> {
  let id = "medicaoId" in de ? de.medicaoId : null;
  if ("contaId" in de) {
    const c = await prisma.contaReceber.findFirst({ where: { id: de.contaId, empresaId, excluidaEm: null }, select: { medicaoId: true, lancamento: { select: { medicaoId: true } } } });
    id = c?.medicaoId ?? c?.lancamento?.medicaoId ?? null;
  }
  if (!id) return null;
  const m = await prisma.medicao.findFirst({
    where: { id, empresaId, status: "PC_RECEBIDO" }, select: { id: true, valorRetencoes: true, ...SELECT_COBRE_OS, _count: { select: { notasFiscais: { where: { status: "CONCLUIDO" } } } } },
  });
  return m && cobreOs(m) ? { medicaoId: m.id, retido: Number(m.valorRetencoes ?? 0), comNota: m._count.notasFiscais > 0 } : null;
}

/**
 * Libera as cobranças da fatura, chama a emissão e devolve a "Previsto" a que ficou sem boleto: sem ele, a conta volta a
 * esperar a nota e nada mais a cobra. Fica liberada a que o banco ainda não confirmou. `contaId`: só ela.
 */
export async function comCobrancaSemNota<T>(p: { empresaId: string; medicaoId: string; contaId?: string; usuarioId: string | null }, emitir: () => Promise<T>): Promise<T> {
  const liberadas = await prisma.$transaction(async (tx) => {
    await travarMedicaoComCobrancas(tx, p.medicaoId);
    // A nota autorizada agora há pouco já liberou: nada a fazer
    if (!(await tx.medicao.count({ where: { id: p.medicaoId, empresaId: p.empresaId, status: "PC_RECEBIDO" } }))) return [];
    const contas = await tx.contaReceber.findMany({
      where: { AND: [cobrancasDaMedicao(p.medicaoId), { empresaId: p.empresaId, excluidaEm: null, status: "PREVISTO", ...(p.contaId && { id: p.contaId }) }] }, select: { id: true },
    });
    const ids = contas.map((c) => c.id);
    await tx.contaReceber.updateMany({ where: { id: { in: ids } }, data: { status: "A_RECEBER" } });
    for (const id of ids) await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: id, tipo: "LIBERADA_SEM_NOTA", usuarioId: p.usuarioId }, tx);
    return ids;
  });
  try { return await emitir(); } finally {
    if (liberadas.length) await devolver(p, liberadas).catch((e) => console.error("[boleto] a conta liberada sem nota não voltou a prevista", { medicaoId: p.medicaoId, causa: (e as Error)?.message }));
  }
}

async function devolver(p: { empresaId: string; medicaoId: string; usuarioId: string | null }, ids: string[]) {
  await prisma.$transaction(async (tx) => {
    await travarMedicaoComCobrancas(tx, p.medicaoId);
    if (!(await tx.medicao.count({ where: { id: p.medicaoId, empresaId: p.empresaId, status: "PC_RECEBIDO" } }))) return;
    const contas = await tx.contaReceber.findMany({ where: { id: { in: ids }, empresaId: p.empresaId, status: "A_RECEBER", OR: [{ boletoStatus: null }, { boletoStatus: { notIn: ["EMITIDO", "PAGO"] } }] }, select: { id: true, boletoPedidoSituacao: true } });
    for (const c of contas) {
      if ((PEDIDOS_DA_ROTINA as readonly string[]).includes(c.boletoPedidoSituacao ?? "")) continue;
      await tx.contaReceber.update({ where: { id: c.id }, data: { status: "PREVISTO" } });
      await registrarEventoCR({ empresaId: p.empresaId, contaReceberId: c.id, tipo: "REABERTA", detalhe: "O boleto não saiu", usuarioId: p.usuarioId }, tx);
    }
  });
}
