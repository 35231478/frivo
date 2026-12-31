import { prisma } from "@/lib/prisma";
import { materialJaFaturado, osJaFaturada } from "@/lib/faturamento-os";
import { rotuloMedicao } from "@/lib/faturamento/fatura";

/** A OS existe e é da empresa? (toda rota de /api/ordens/[id]/** deve checar antes de agir) */
export async function osDaEmpresa(id: string, empresaId: string) {
  return prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true, status: true, numero: true } });
}

/**
 * Regra de inativação (cancelamento) da OS: não pode inativar OS que já entrou no
 * financeiro (medição VIVA, pelos três caminhos de `osJaFaturada`). Retorna o motivo
 * do bloqueio, ou null quando pode inativar. A antiga "medição interna" (OsMedicao)
 * saiu do sistema: nunca virava conta a receber e só travava a OS.
 */
export async function motivoBloqueioInativacao(osId: string): Promise<string | null> {
  // A mesma fonte da trava de faturamento: item da OS, medição completa e o orçamento de origem já faturado
  const m = await osJaFaturada(osId);
  if (m?.avulsa) return `Esta OS já está na ${rotuloMedicao(m).replace(/^F/, "f")}. Cancele a fatura no Financeiro antes de inativar a OS.`;
  if (m) return `Esta OS já está na ${rotuloMedicao(m).replace(/^F/, "f")}. Cancele a fatura ou remova a OS dela antes de inativar a OS.`;
  // O material de campo do contrato, cobrado à parte ou junto na fatura do mês
  const material = await materialJaFaturado(osId);
  if (material) return `O material desta OS já está na ${rotuloMedicao(material).replace(/^F/, "f")}. Cancele a cobrança no Financeiro antes de inativar a OS.`;
  return null;
}

/** O número da OS vem do contador da empresa: ver `proximoNumeroOs` em lib/os/abertura (um helper só). */
export { proximoNumeroOs } from "@/lib/os/abertura";
