import { prisma } from "@/lib/prisma";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { boletoComAtraso } from "@/lib/financeiro/boleto-vencido";

/** O boleto está em atraso? Com os feriados que a empresa cadastrou, lidos uma vez para a lista toda */
export async function atrasoDosBoletos(empresaId: string): Promise<(vencimento: Date | null) => boolean> {
  const feriados = await feriadosDaEmpresa(prisma, empresaId);
  return (vencimento) => boletoComAtraso(vencimento, feriados);
}
