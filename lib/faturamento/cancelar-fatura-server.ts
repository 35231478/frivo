/**
 * Cancelar a fatura: o caminho único do botão Cancelar (app/api/medicoes/[id]/acao) e da troca pela cobrança da obra
 * (lib/projetos/troca-da-cobranca-server). Dentro da transação de quem chama, com a fatura e as cobranças trancadas: a
 * baixa ou o boleto que chega no mesmo instante espera, e uma falha no meio não deixa a fatura cancelada com as contas
 * de pé. Devolve a recusa, ou null com a fatura cancelada.
 */
import type { Prisma } from "@prisma/client";
import { desfazerContasDaMedicao } from "@/lib/financeiro-server";
import { acertarVendaDaFatura } from "@/lib/estoque/venda-server";
import { cobrancasQueTravamMedicao, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";

type Tx = Prisma.TransactionClient;

export async function cancelarFatura(tx: Tx, p: {
  empresaId: string; usuarioId: string;
  medicao: { id: string; numero: string } & Parameters<typeof rotuloMedicao>[0];
  /** A pessoa confirmou que a NFS-e autorizada foi cancelada na prefeitura */
  notaCancelada?: boolean;
}): Promise<{ recusa: { erro: string; codigo?: string } } | { recusa: null; statusAnterior: string }> {
  const { empresaId, usuarioId, medicao } = p;
  const id = medicao.id;
  // O dinheiro já se mexeu numa parcela (ou parte da conta entrou): resolver no Contas a Receber antes
  await travarMedicaoComCobrancas(tx, id);
  const agora = await tx.medicao.findUniqueOrThrow({ where: { id, empresaId }, select: { status: true } });
  if (agora.status === "CANCELADA") return { recusa: { erro: "Esta fatura já está cancelada. Atualize a página." } };
  const travam = await cobrancasQueTravamMedicao(id, tx);
  if (travam.length) return { recusa: { erro: `Há recebimento ou boleto emitido em ${travam.map((t) => t.numero).join(", ")}. Resolva no Contas a Receber antes de cancelar.` } };
  if (agora.status === "PAGO") return { recusa: { erro: "Fatura paga não pode ser cancelada. Estorne o recebimento no Contas a Receber antes." } };
  // A NFS-e continua valendo na prefeitura depois que a fatura sai: a que está a caminho espera a resposta; a
  // autorizada pede a confirmação de que foi cancelada lá (pelo Frivo, a nota cancelada já não entra nesta lista)
  const notas = await tx.notaFiscal.findMany({ where: { empresaId, medicaoId: id, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } }, select: { id: true, numero: true, status: true } });
  if (notas.some((n) => n.status !== "CONCLUIDO")) return { recusa: { erro: "Há NFS-e em processamento na prefeitura. Aguarde a resposta antes de cancelar a fatura." } };
  if (notas.length && !p.notaCancelada) {
    const quais = notas.map((n) => n.numero ?? "sem número").join(", ");
    return { recusa: { erro: `NFS-e autorizada nesta fatura: ${quais}. Cancele a nota no quadro Notas fiscais antes de cancelar a fatura.`, codigo: "NOTA_AUTORIZADA" } };
  }
  for (const n of notas) {
    await tx.notaFiscalEvento.create({ data: { notaId: n.id, tipo: "FATURA_CANCELADA", status: n.status, mensagem: `${rotuloMedicao(medicao)} cancelada, com a confirmação de que a nota foi cancelada na prefeitura.`, usuarioId } });
  }
  await tx.medicao.update({ where: { id, empresaId }, data: { status: "CANCELADA" } });
  await desfazerContasDaMedicao({ id, numero: medicao.numero, empresaId }, usuarioId, tx);
  // QA-38: o que a venda sem OS tinha baixado volta ao estoque
  await acertarVendaDaFatura(tx, { empresaId, usuarioId }, id);
  return { recusa: null, statusAnterior: agora.status };
}
