/**
 * RELATÓRIOS DO OPERACIONAL: quem pede e o que pode ver. Toda leitura das abas, das listas e do Exportar parte daqui:
 * a empresa da sessão, o "Ver só os próprios" de OS (lib/escopo/proprios) e o técnico, que vê só o que é dele.
 */
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { periodoDiaCivil } from "@/lib/fuso";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import type { Prisma } from "@prisma/client";
import type { ParamsUrl } from "@/lib/listagem";
import { whereColaboradores } from "./atividades";
import { COM_LOCAL, lerFiltros, SEM_LOCAL, SEM_TIPO, type FiltrosRelatorio } from "./abas";
import { idsDoTipo } from "./tipos-mesmo-nome";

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
  return { empresaId: u.empresaId, quem: u, soTecnicoId, agora, filtros: soTecnicoId ? { ...filtros, tecnicoIds: [soTecnicoId] } : filtros };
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

/** `tipo` = o id do tipo de OS (ou os ids juntos, com o mesmo nome), ou SEM_TIPO */
export const whereTipo = (tipo: string | null): Prisma.AtividadeOsWhereInput => (!tipo ? {} : { tipoOsId: tipo === SEM_TIPO ? null : { in: idsDoTipo(tipo) } });

/** O filtro Tipos de OS da tela: qualquer um deles; sem nenhum, todos */
export const whereTipos = (tipos: readonly string[]): Prisma.AtividadeOsWhereInput => (tipos.length ? { OR: tipos.map(whereTipo) } : {});

/* ───────── a OS ───────── */

const VIVA = { status: { not: "CANCELADA" } } satisfies Prisma.AtividadeOsWhereInput;
/**
 * O tipo de OS da OS é o dela ou, sem ele, o das atividades que não foram canceladas (a regra da ficha da OS:
 * lib/os/ficha/dados-novos-field). `tipo` = o id, ou SEM_TIPO.
 */
export function whereTipoDaOs(tipo: string | null): Prisma.OrdemServicoWhereInput {
  if (!tipo) return {};
  if (tipo === SEM_TIPO) return { tipoOsId: null, atividades: { none: { ...VIVA, tipoOsId: { not: null } } } };
  const ids = { in: idsDoTipo(tipo) };
  return { OR: [{ tipoOsId: ids }, { tipoOsId: null, atividades: { some: { ...VIVA, tipoOsId: ids } } }] };
}

export const whereTiposDaOs = (tipos: readonly string[]): Prisma.OrdemServicoWhereInput => (tipos.length ? { OR: tipos.map(whereTipoDaOs) } : {});

/** O período em dias civis, para a coluna que guarda só o dia */
export const diasDoPeriodo = (ctx: ContextoRelatorio) => periodoDiaCivil(ctx.filtros.periodo.dias?.de, ctx.filtros.periodo.dias?.ate);

/** As OS dos colaboradores: aquelas em que um deles está em uma atividade; sem nenhum, todas */
export const whereOsDosColaboradores = (ids: readonly string[]): Prisma.OrdemServicoWhereInput => (ids.length ? { atividades: { some: whereColaboradores(ids) } } : {});

/** O endereço que o mapa consegue mostrar (a regra do Mapa: 0,0 não é endereço) */
export const LOCAL_NO_MAPA = { latitude: { not: null }, longitude: { not: null }, NOT: { latitude: 0, longitude: 0 } } satisfies Prisma.UnidadeWhereInput;

/** `local` = o id do local, COM_LOCAL ou SEM_LOCAL */
export function whereLocal(local: string | null): Prisma.AtividadeOsWhereInput {
  if (!local) return {};
  if (local === COM_LOCAL) return { ordemServico: { unidade: LOCAL_NO_MAPA } };
  if (local === SEM_LOCAL) return { NOT: { ordemServico: { unidade: LOCAL_NO_MAPA } } };
  return { ordemServico: { unidadeId: local } };
}

/** Os instantes do período; "Todo o período" não limita */
export function faixaDoPeriodo(p: { gte: Date | null; lt: Date | null }): { gte?: Date; lt?: Date } | null {
  return p.gte || p.lt ? { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } : null;
}
