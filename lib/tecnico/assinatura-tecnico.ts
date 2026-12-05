/**
 * Leva de campo 05/12 (T2, item 22): "Minha assinatura" no Perfil do app — a assinatura do PRÓPRIO colaborador, a mesma
 * do "Executado por" do relatório (R1). Nada de campo próprio: grava pela função do master
 * (lib/colaborador/assinatura-server › gravarAssinaturaTecnico: armazenamento ligado = chave, desligado = data URL) e o
 * gatilho do banco põe uma linha nova em `tecnico_assinaturas` a cada troca (refazer = linha nova; nunca se apaga).
 * A tela lê a mais recente do histórico, do mesmo jeito que o relatório lê a vigente (assinaturaComoDataUrl).
 */
import { prisma } from "@/lib/prisma";
import { assinaturaComoDataUrl, gravarAssinaturaTecnico, type ResultadoAssinatura } from "@/lib/colaborador/assinatura-server";

export { assinaturaTecnicoSchema, MSG_ASSINATURA_TECNICO } from "@/lib/colaborador/assinatura";

/** A assinatura atual (a linha mais recente do histórico) como data URL; null = sem assinatura (ou removida) */
export async function minhaAssinaturaAtual(empresaId: string, tecnicoId: string): Promise<{ url: string; em: Date } | null> {
  const ultima = await prisma.tecnicoAssinatura.findFirst({
    where: { empresaId, tecnicoId },
    orderBy: { criadoEm: "desc" },
    select: { url: true, chave: true, criadoEm: true },
  });
  if (!ultima) return null;
  const url = await assinaturaComoDataUrl(ultima, empresaId);
  return url ? { url, em: ultima.criadoEm } : null;
}

/** Grava (ou refaz) a assinatura do colaborador da sessão — a mesma gravação da ficha do escritório */
export function gravarMinhaAssinatura(empresaId: string, tecnicoId: string, dataUrl: string): Promise<ResultadoAssinatura> {
  return gravarAssinaturaTecnico(empresaId, tecnicoId, dataUrl);
}
