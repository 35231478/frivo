import { prisma } from "@/lib/prisma";

/**
 * A conta tem baixa conciliada com o extrato do banco (conciliação valendo, baixa não estornada)?
 * Sempre filtrado pela empresa de quem chama.
 */
export async function contaConciliada(empresaId: string, lado: "receber" | "pagar", contaId: string): Promise<boolean> {
  const n = await prisma.conciliacao.count({
    where: lado === "pagar"
      ? { empresaId, desfeitaEm: null, pagamento: { contaPagarId: contaId, estornadoEm: null } }
      : { empresaId, desfeitaEm: null, recebimento: { contaReceberId: contaId, estornadoEm: null } },
  });
  return n > 0;
}
