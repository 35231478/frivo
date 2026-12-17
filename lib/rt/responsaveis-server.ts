import { prisma } from "@/lib/prisma";
import { ordenarRts, type ResponsavelTecnicoItem } from "@/lib/rt/registro";

export type { ResponsavelTecnicoItem };

/**
 * A lista de responsáveis técnicos da empresa: os colaboradores ativos marcados como RT, com o principal
 * (`empresas.responsavel_tecnico_id`) marcado e na frente. O principal entra mesmo que tenha saído da função ou sido
 * inativado (a tela mostra "(inativo)"), e `incluirId` traz o já escolhido num documento pelo mesmo motivo: o seletor
 * não perde o que está gravado.
 */
export async function responsaveisTecnicos(empresaId: string, incluirId?: string | null): Promise<ResponsavelTecnicoItem[]> {
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { responsavelTecnicoId: true } });
  const principalId = empresa?.responsavelTecnicoId ?? null;
  const extras = [principalId, incluirId].filter((x): x is string => !!x);
  const lista = await prisma.tecnico.findMany({
    where: { empresaId, OR: [{ tipo: "RESPONSAVEL_TECNICO", ativo: true }, ...(extras.length ? [{ id: { in: extras } }] : [])] },
    select: { id: true, nome: true, crea: true, formacao: true, ativo: true, email: true, rnp: true, registroUf: true },
  });
  return ordenarRts(lista.map((t) => ({ ...t, principal: t.id === principalId })));
}

/**
 * Quem pode assinar uma ART: os da lista e também o colaborador com registro que não está nela (como sempre foi),
 * com o principal marcado e na frente (a ART nova já vem com ele).
 */
export async function responsaveisParaArt(empresaId: string): Promise<ResponsavelTecnicoItem[]> {
  const [empresa, lista] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { responsavelTecnicoId: true } }),
    prisma.tecnico.findMany({
      where: { empresaId, ativo: true, OR: [{ tipo: "RESPONSAVEL_TECNICO" }, { crea: { not: null } }] },
      select: { id: true, nome: true, crea: true, formacao: true, ativo: true },
    }),
  ]);
  return ordenarRts(lista.map((t) => ({ ...t, principal: t.id === empresa?.responsavelTecnicoId })));
}
