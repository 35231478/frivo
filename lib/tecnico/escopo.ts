/**
 * Escopo do técnico no SERVIDOR: quem é o técnico ligado ao usuário (mesmo e-mail, sem diferença de
 * maiúsculas, na empresa — a mesma convenção da inativação de colaborador) e quais atividades são
 * DELE (responsável ou na composição da atividade). No modo técnico, toda leitura e gravação da
 * execução fica restrita a essas atividades; quem tem permissão maior segue vendo a empresa toda.
 */
import type { Prisma } from "@prisma/client";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { emModoTecnico } from "@/lib/tecnico/modo";

/** O técnico ATIVO com o e-mail do usuário (o mais antigo, se houver repetido). */
export async function tecnicoDoUsuario(empresaId: string, email: string | null | undefined) {
  const e = (email ?? "").trim();
  if (!e) return null;
  return prisma.tecnico.findFirst({
    where: { empresaId, ativo: true, email: { equals: e, mode: "insensitive" } },
    orderBy: { criadoEm: "asc" },
    select: { id: true, nome: true },
  });
}

/** Atividades atribuídas ao técnico: responsável (tecnico_id) ou na composição (atividade_tecnicos). */
export const atividadesDoTecnico = (tecnicoId: string): Prisma.AtividadeOsWhereInput => ({
  OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }],
});

export interface EscopoTecnico {
  /** Restrito às atividades do técnico (modo técnico) */
  restrito: boolean;
  tecnicoId: string | null;
}

/** Escopo da sessão: no modo técnico, só as atividades do técnico ligado ao usuário. */
export function escopoDaSessao(session: Session): EscopoTecnico {
  const u = session.user;
  const restrito = emModoTecnico({ role: u.role, permissoes: u.permissoes, tecnicoId: u.tecnicoId });
  return { restrito, tecnicoId: u.tecnicoId ?? null };
}

/**
 * Filtro de atividade para o escopo. Sem restrição → vazio (vê tudo que a permissão deixa). No modo
 * técnico SEM técnico ligado, retorna um filtro impossível (não vê nada) — nunca o vazio que
 * mostraria a empresa toda.
 */
export function filtroEscopo(escopo: EscopoTecnico): Prisma.AtividadeOsWhereInput {
  if (!escopo.restrito) return {};
  if (!escopo.tecnicoId) return { id: { in: [] } };
  return atividadesDoTecnico(escopo.tecnicoId);
}

export const MSG_FORA_DO_ESCOPO = "Esta atividade não está atribuída a este colaborador. Fale com o escritório.";

/** O mesmo texto do aceite (lib/os/aceite-rotas MSG_OS_FORA_DO_ESCOPO): o app mostra um aviso só */
export const MSG_OS_FORA_DO_ESCOPO_TECNICO = "Esta OS não está atribuída a este colaborador. Fale com o escritório.";

/**
 * SEG-03 (varredura de segurança 18/12): no modo técnico, uma OS só existe para ele se tem atividade DELE
 * (responsável ou na composição). Vale para todas as rotas /api/ordens/[id]/… (o guarda escopoBarra), que o
 * perfil de técnico alcança pela permissão de Ordens: antes, com o id de qualquer OS da empresa, ele lia
 * anexos e fotos, mexia no orçamento da OS, criava link público do relatório... Fora do modo técnico: sem consulta.
 */
export async function osForaDoEscopoTecnico(session: Session, osId: string): Promise<boolean> {
  return (await osDoTecnico(session, osId)) === "fora";
}

/**
 * A OS para o técnico no modo técnico: "dele" (tem atividade dele), "fora" (não tem), "inexistente" (não existe nesta
 * empresa: a rota responde o 404 dela). Fora do modo técnico: "livre", sem consulta.
 */
export async function osDoTecnico(session: Session, osId: string): Promise<"livre" | "dele" | "fora" | "inexistente"> {
  const escopo = escopoDaSessao(session);
  if (!escopo.restrito) return "livre";
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId: session.user.empresaId },
    select: { atividades: { where: filtroEscopo(escopo), select: { id: true }, take: 1 } },
  });
  if (!os) return "inexistente";
  return os.atividades.length ? "dele" : "fora";
}
