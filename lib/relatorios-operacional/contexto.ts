/**
 * RELATÓRIOS DO OPERACIONAL: quem pede e o que pode ver. Toda leitura das abas, das listas e do Exportar parte daqui:
 * a empresa da sessão, o "Ver só os próprios" de OS (lib/escopo/proprios) e o técnico, que vê só o que é dele.
 */
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import type { Prisma } from "@prisma/client";
import type { ParamsUrl } from "@/lib/listagem";
import { lerFiltros, SEM_TIPO, type FiltrosRelatorio } from "./abas";

export interface UsuarioRelatorio extends QuemVe { empresaId: string; tecnicoId?: string | null }

export interface ContextoRelatorio {
  empresaId: string;
  quem: UsuarioRelatorio;
  /** O técnico que está vendo: tudo é só dele, e o filtro Colaborador não aparece (null = vê a empresa) */
  soTecnicoId: string | null;
  filtros: FiltrosRelatorio;
  agora: Date;
}

/** Técnico sem vínculo com um colaborador não tem "o que é dele": nada aparece */
const NENHUM = "__sem_tecnico__";

/**
 * O técnico vê só o que é dele: o papel de técnico ou o login ligado a um colaborador cujas permissões são as do perfil
 * de Técnico (a de Relatórios, que o trouxe até aqui, não o faz deixar de ser técnico).
 */
export function tecnicoQueVeSoODele(u: UsuarioRelatorio): string | null {
  if (u.role === "ADMIN" || u.role === "SUPER_ADMIN") return null;
  if (u.role === "TECNICO") return u.tecnicoId || NENHUM;
  if (u.tecnicoId && ehTecnicoPuro(u.role, { ...(u.permissoes ?? {}), relatorios: {} })) return u.tecnicoId;
  return null;
}

export function contextoRelatorio(u: UsuarioRelatorio, sp: ParamsUrl, agora: Date): ContextoRelatorio {
  const soTecnicoId = tecnicoQueVeSoODele(u);
  const filtros = lerFiltros(sp, agora);
  return { empresaId: u.empresaId, quem: u, soTecnicoId, agora, filtros: soTecnicoId ? { ...filtros, tecnicoId: soTecnicoId } : filtros };
}

/** O filtro das OS da tela: a empresa, o escopo de quem vê e o cliente. A solicitação ainda pendente não é atividade. */
export function whereOs(ctx: ContextoRelatorio): Prisma.OrdemServicoWhereInput {
  return {
    AND: [
      { empresaId: ctx.empresaId, NOT: { ...SOLICITACAO_PENDENTE } },
      filtroOrdens(ctx.quem),
      ctx.filtros.clienteId ? { clienteId: ctx.filtros.clienteId } : {},
    ],
  };
}

/** `tipo` = o id do tipo de OS, ou SEM_TIPO */
export const whereTipo = (tipo: string | null): Prisma.AtividadeOsWhereInput => (!tipo ? {} : { tipoOsId: tipo === SEM_TIPO ? null : tipo });

/** Os instantes do período; "Todo o período" não limita */
export function faixaDoPeriodo(p: { gte: Date | null; lt: Date | null }): { gte?: Date; lt?: Date } | null {
  return p.gte || p.lt ? { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } : null;
}
