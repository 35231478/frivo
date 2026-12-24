/** Cancelar a fatura: a mesma regra para o botão da fatura e para o "cancelar a nota e a venda" da NFS-e */
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { desfazerContasDaMedicao } from "@/lib/financeiro-server";
import { ErroConta, cobrancasQueTravamMedicao, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";
import { prisma } from "@/lib/prisma";
import { formatarMoeda, LABELS_STATUS_MEDICAO } from "@/lib/utils";

/**
 * Devolve o motivo quando não dá (null = cancelou). O dinheiro que já se mexeu numa parcela se resolve no Contas a Receber
 * antes. Tudo numa transação, com a fatura e as cobranças trancadas: a baixa ou o boleto que chega no mesmo instante
 * espera, e uma falha no meio não deixa a fatura cancelada com as contas de pé.
 */
export function cancelarFatura(p: { empresaId: string; id: string; usuarioId: string | null; notaCancelada?: boolean }): Promise<{ erro: string; codigo?: string } | null> {
  const { empresaId, id, usuarioId } = p;
  return prisma.$transaction(async (tx) => {
    await travarMedicaoComCobrancas(tx, id);
    const medicao = await tx.medicao.findFirst({ where: { id, empresaId }, select: { status: true, numero: true, avulsa: true, valorLiquido: true, cliente: { select: { nome: true } } } });
    if (!medicao) return { erro: "Fatura não encontrada. Atualize a página." };
    if (medicao.status === "CANCELADA") return { erro: "Esta fatura já está cancelada." };
    const travam = await cobrancasQueTravamMedicao(id, tx);
    if (travam.length) return { erro: `Há recebimento ou boleto emitido em ${travam.map((t) => t.numero).join(", ")}. Resolva no Contas a Receber antes de cancelar.` };
    if (medicao.status === "PAGO") return { erro: "Fatura paga não pode ser cancelada. Estorne o recebimento no Contas a Receber antes." };
    // A NFS-e continua valendo na prefeitura depois que a fatura sai: a que está a caminho espera a resposta; a
    // autorizada pede a confirmação de que foi cancelada lá
    const notas = await tx.notaFiscal.findMany({ where: { medicaoId: id, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } }, select: { id: true, numero: true, status: true } });
    if (notas.some((n) => n.status !== "CONCLUIDO")) return { erro: "Há NFS-e em processamento na prefeitura. Aguarde a resposta antes de cancelar a fatura." };
    if (notas.length && !p.notaCancelada) {
      const quais = notas.map((n) => n.numero ?? "sem número").join(", ");
      return { erro: `NFS-e autorizada nesta fatura: ${quais}. Cancele a nota na prefeitura antes de cancelar a fatura.`, codigo: "NOTA_AUTORIZADA" };
    }
    for (const n of notas) {
      await tx.notaFiscalEvento.create({ data: { notaId: n.id, tipo: "FATURA_CANCELADA", status: n.status, mensagem: `${rotuloMedicao(medicao)} cancelada, com a confirmação de que a nota foi cancelada na prefeitura.`, usuarioId: usuarioId } });
    }
    await tx.medicao.update({ where: { id }, data: { status: "CANCELADA" } });
    await desfazerContasDaMedicao({ id, numero: medicao.numero, empresaId }, usuarioId, tx);
    // QA-38: o que a venda sem OS tinha baixado volta ao estoque
    await acertarVendaDaFatura(tx, { empresaId, usuarioId: usuarioId }, id);
    await registrarTrilha({
      empresaId, usuarioId: usuarioId, grupo: "FATURA", acao: `Cancelou a ${rotuloMedicao(medicao)}`,
      mudancas: [`Cliente: ${medicao.cliente.nome}`, `Valor: ${formatarMoeda(Number(medicao.valorLiquido))}`, `Situação anterior: ${LABELS_STATUS_MEDICAO[medicao.status] ?? medicao.status}`],
    }, tx);
    return null;
  }, { timeout: 20_000 }).catch((e) => { if (e instanceof ErroConta) return { erro: e.message }; throw e; });
}
