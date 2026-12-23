import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Periodo } from "@/lib/periodo";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { literalNaBusca } from "@/lib/listas/filtros";
import { hrefMedicao } from "@/lib/nfse/central";
import { whereMedicaoSemNota } from "@/lib/nfse/nota";

/** "Em aberto" da central de notas: a fatura aprovada (pedido recebido) no período, ainda sem NFS-e nem NF registrada */
export function whereEmAberto(empresaId: string, p: Pick<Periodo, "gte" | "lt">): Prisma.MedicaoWhereInput {
  const criadoEm = { ...(p.gte ? { gte: p.gte } : {}), ...(p.lt ? { lt: p.lt } : {}) };
  return { empresaId, status: "PC_RECEBIDO", ...whereMedicaoSemNota(), ...(Object.keys(criadoEm).length ? { criadoEm } : {}) };
}

/** Quantas a tela mostra; passando disso, o link leva às faturas com o mesmo recorte */
export const MAX_EM_ABERTO = 100;

export async function listarEmAberto(empresaId: string, p: Pick<Periodo, "gte" | "lt">, total: number, busca = "") {
  const q = literalNaBusca(busca);
  const linhas = await prisma.medicao.findMany({
    where: { AND: [whereEmAberto(empresaId, p), q ? { OR: [{ numero: { contains: q, mode: "insensitive" } }, { cliente: { nome: { contains: q, mode: "insensitive" } } }] } : {}] },
    select: { id: true, numero: true, avulsa: true, valorLiquido: true, criadoEm: true, cliente: { select: { nome: true } } },
    orderBy: [{ criadoEm: "desc" }, { id: "asc" }], take: MAX_EM_ABERTO,
  });
  return {
    total: q ? linhas.length : total,
    linhas: linhas.map((m) => ({ id: m.id, rotulo: rotuloMedicao(m), cliente: m.cliente.nome, valor: Number(m.valorLiquido), criadoEm: m.criadoEm.toISOString(), link: hrefMedicao(m.id) })),
  };
}
export type EmAbertoNfse = Awaited<ReturnType<typeof listarEmAberto>>;
