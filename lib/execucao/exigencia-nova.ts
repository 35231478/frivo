/**
 * D-81: o que o escritório passou a exigir com a visita já no celular (lib/tecnico/exigencias-vistas) não segura a
 * conclusão. Fica sem preencher, e o histórico da OS diz o quê. A mesma linha guarda as perguntas dispensadas: a conclusão
 * da OS, que confere tudo de novo, usa a mesma medida (lib/execucao/checklist-mudou › conferirConcluidas).
 */
import { prisma } from "@/lib/prisma";

export const ACAO_EXIGENCIA_NOVA = "Exigência nova durante a visita";

export async function registrarExigenciaNova(a: { id: string; titulo: string; ordemServicoId: string; usuarioId: string }, faltou: readonly string[], campos: readonly string[], quando: Date): Promise<void> {
  if (!faltou.length) return;
  await prisma.osHistorico.create({ data: {
    ordemServicoId: a.ordemServicoId, usuarioId: a.usuarioId, acao: ACAO_EXIGENCIA_NOVA, criadoEm: quando,
    detalhes: `"${a.titulo}": a visita já estava no celular. Sem preencher: ${faltou.join("; ")}.`.slice(0, 4000),
    ...(campos.length && { alteracoes: { atividadeId: a.id, camposDispensados: [...campos] } }),
  } });
}

/** As perguntas dispensadas em cada atividade destas OS */
export async function camposDispensados(osIds: string[]): Promise<Map<string, Set<string>>> {
  // sem-empresa: quem chama passa só OS já lidas pela empresa
  const linhas = osIds.length ? await prisma.osHistorico.findMany({ where: { ordemServicoId: { in: osIds }, acao: ACAO_EXIGENCIA_NOVA }, select: { alteracoes: true } }) : [];
  const m = new Map<string, Set<string>>();
  for (const l of linhas) {
    const a = l.alteracoes as { atividadeId?: unknown; camposDispensados?: unknown } | null;
    if (typeof a?.atividadeId !== "string" || !Array.isArray(a.camposDispensados)) continue;
    const s = m.get(a.atividadeId) ?? new Set<string>();
    for (const c of a.camposDispensados) if (typeof c === "string") s.add(c);
    m.set(a.atividadeId, s);
  }
  return m;
}
