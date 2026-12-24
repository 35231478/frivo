import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ordenarPorTipo, tiposDaOs } from "@/lib/os/ordem-por-tipo";

/** A lista de OS pela coluna Tipo de OS: os ids, já na ordem, de todas as OS do filtro */
export async function idsNaOrdemDoTipo(empresaId: string, where: Prisma.OrdemServicoWhereInput, dir: "asc" | "desc"): Promise<string[]> {
  // Três leituras simples no lugar de uma com as atividades dentro de cada OS: com 30 mil OS, montar a árvore levava 1,5 s
  const [todas, atividades, tipos] = await Promise.all([
    prisma.ordemServico.findMany({ where, select: { id: true, criadoEm: true } }),
    prisma.atividadeOs.findMany({ where: { tipoOsId: { not: null }, ordemServico: where }, select: { ordemServicoId: true, tipoOsId: true } }),
    prisma.tipoOs.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
  ]);
  const nome = new Map(tipos.map((t) => [t.id, t.nome]));
  const daOs = new Map<string, string[]>();
  for (const a of atividades) {
    const n = nome.get(a.tipoOsId!), ja = daOs.get(a.ordemServicoId);
    if (n) { if (ja) ja.push(n); else daOs.set(a.ordemServicoId, [n]); }
  }
  return ordenarPorTipo(todas.map((o) => ({ ...o, tipos: tiposDaOs(daOs.get(o.id) ?? []) })), dir).map((o) => o.id);
}
