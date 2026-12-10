import { prisma } from "@/lib/prisma";

/** Os formulários marcados Privado na OS (parte 6: não saem em nada que o cliente vê) */
export async function chavesPrivadas(osId: string, empresaId: string): Promise<Set<string>> {
  try {
    const linhas = await prisma.osFormularioEstado.findMany({ where: { ordemServicoId: osId, empresaId, privado: true }, select: { chave: true } });
    return new Set(linhas.map((l) => l.chave));
  } catch (e) {
    // Sem a tabela (banco antes da parte 3) ou falha de leitura: o relatório sai como antes, sem esconder nada
    console.error("[relatório] formulários privados não lidos", e);
    return new Set();
  }
}
