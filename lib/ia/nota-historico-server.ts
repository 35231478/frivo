import { prisma } from "@/lib/prisma";
import type { ContextoIA } from "@/lib/ia/base";

/**
 * A linha "Frivo IA" no Histórico da OS, depois do Confirmar. A ação já está gravada quando ela entra: se falhar, fica só
 * no registro do servidor. Voltar como erro liberaria o Confirmar de novo, que gravaria a mesma coisa outra vez.
 */
export async function notaNoHistorico(ordemServicoId: string, ctx: Pick<ContextoIA, "empresaId" | "usuarioId">, detalhes: string): Promise<void> {
  try {
    const os = await prisma.ordemServico.findFirst({ where: { id: ordemServicoId, empresaId: ctx.empresaId }, select: { id: true } });
    if (os) await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes } });
  } catch (e) {
    console.error(`[frivo-ia] a ação foi gravada, mas o histórico da OS ${ordemServicoId} falhou:`, e);
  }
}
