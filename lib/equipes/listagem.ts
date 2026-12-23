import type { Prisma } from "@prisma/client";
import { lerPaginacao, um, type ParamsUrl, TAMANHO_OPERACIONAL } from "@/lib/listagem";

/** Filtros e ordem da lista de Equipes, lidos da URL (o mesmo modelo das outras listas do operacional). */
export type OrdemEquipes = "nome" | "lider" | "membros" | "veiculos" | "status" | "criadoEm";
const ORDENS: OrdemEquipes[] = ["nome", "lider", "membros", "veiculos", "status", "criadoEm"];

export interface FiltrosEquipes {
  q: string;
  status: "ativa" | "inativa" | "todas";
  ordem: OrdemEquipes;
  dir: "asc" | "desc";
  pagina: number;
  porPagina: number;
}

export function lerFiltrosEquipes(sp: ParamsUrl): FiltrosEquipes {
  const status = um(sp.status);
  const ordem = um(sp.ordem) as OrdemEquipes;
  return {
    q: um(sp.q).trim().slice(0, 80),
    // "?inativas=1" era o endereço da lista antiga: mostra todas
    status: status === "inativa" || status === "todas" ? status : um(sp.inativas) === "1" ? "todas" : "ativa",
    ordem: ORDENS.includes(ordem) ? ordem : "nome",
    dir: um(sp.dir) === "desc" ? "desc" : "asc",
    ...lerPaginacao(sp, TAMANHO_OPERACIONAL),
  };
}

/** Busca pelo nome da equipe, pelo líder ou por quem faz parte dela */
export function whereEquipes(empresaId: string, f: Pick<FiltrosEquipes, "q" | "status">): Prisma.EquipeWhereInput {
  const contem = { contains: f.q, mode: "insensitive" as const };
  return {
    empresaId,
    ...(f.status === "ativa" ? { status: "ATIVA" } : f.status === "inativa" ? { status: { not: "ATIVA" } } : {}),
    ...(f.q ? { OR: [{ nome: contem }, { lider: { nome: contem } }, { membros: { some: { nome: contem, ativo: true } } }] } : {}),
  };
}

export function montarOrderByEquipes(f: Pick<FiltrosEquipes, "ordem" | "dir">): Prisma.EquipeOrderByWithRelationInput[] {
  const d = f.dir;
  const fim: Prisma.EquipeOrderByWithRelationInput[] = [{ nome: "asc" }, { id: "asc" }];
  switch (f.ordem) {
    case "lider": return [{ lider: { nome: d } }, ...fim];
    case "membros": return [{ membros: { _count: d } }, ...fim];
    case "veiculos": return [{ veiculos: { _count: d } }, ...fim];
    case "status": return [{ status: d }, ...fim];
    case "criadoEm": return [{ criadoEm: d }, ...fim];
    default: return [{ nome: d }, { id: "asc" }];
  }
}
