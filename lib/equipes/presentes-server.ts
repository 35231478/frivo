/**
 * A9 (DUPLA E EQUIPES): os presentes da atividade no SERVIDOR. O app (tela da sessão App) lê o retrato e grava a
 * resposta de "Quem está com você hoje?"; o escritório corrige na OS. As regras de quem conta são as de
 * lib/equipes/presentes (puro). Gravar refaz a comissão da OS na hora (a regra "Pelas horas de cada um" e quem
 * participa mudam com os presentes); as horas, o "Executado por" e o desempenho já leem os presentes na consulta.
 */
import { prisma } from "@/lib/prisma";
import { sincronizarExecutor } from "@/lib/comissoes/executor-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import {
  MSG_PRESENTES_CANCELADA, MSG_PRESENTES_DESLIGADO, MSG_PRESENTES_ENCERRADA,
  normalizarPresentes, perguntaPresentes, presentesInformados, quemConta, tecnicosDaAtividade, type RetratoPresentes,
} from "@/lib/equipes/presentes";

export type { RetratoPresentes };

const SELECT_ATIVIDADE = {
  id: true, empresaId: true, ordemServicoId: true, status: true, tecnicoId: true,
  tecnicosEquipe: { select: { tecnicoId: true } },
  presentesEm: true, presentesPorId: true,
  presentes: { select: { tecnicoId: true } },
  iniciadaEm: true, concluidaEm: true, pausas: { select: { inicio: true, fim: true, motivo: true } },
} as const;

type AtividadeLida = NonNullable<Awaited<ReturnType<typeof lerAtividade>>>;

const lerAtividade = (empresaId: string, atividadeId: string) =>
  prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: SELECT_ATIVIDADE });

async function montarRetrato(a: AtividadeLida, ligada: boolean): Promise<RetratoPresentes> {
  const ids = tecnicosDaAtividade(a);
  const [tecnicos, quem, horas] = await Promise.all([
    prisma.tecnico.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } }),
    a.presentesPorId ? prisma.usuario.findUnique({ where: { id: a.presentesPorId }, select: { nome: true } }) : null,
    a.status === "CONCLUIDA" ? horasSemDobra(prisma, a.empresaId, [a]) : new Map<string, number>(),
  ]);
  const nome = new Map(tecnicos.map((t) => [t.id, t.nome]));
  const contam = new Set(quemConta(a));
  const informado = presentesInformados(a);
  return {
    perguntar: perguntaPresentes(a, ligada),
    informado,
    informadoEm: informado && a.presentesEm ? a.presentesEm.toISOString() : null,
    informadoPor: informado ? quem?.nome ?? null : null,
    pessoas: ids.map((id) => {
      const h = horas.get(`${a.id}|${id}`);
      return { id, nome: nome.get(id) ?? "Colaborador", responsavel: id === a.tecnicoId, presente: contam.has(id), horas: h === undefined ? null : Math.round(h * 100) / 100 };
    }),
  };
}

/** O retrato dos presentes da atividade (null = não é da empresa) */
export async function presentesDaAtividade(empresaId: string, atividadeId: string): Promise<RetratoPresentes | null> {
  const [a, cfg] = await Promise.all([lerAtividade(empresaId, atividadeId), carregarConfigApp(empresaId)]);
  return a ? montarRetrato(a, cfg.perguntarPresentes) : null;
}

export interface PedidoPresentes {
  empresaId: string;
  /** Quem grava (fica em `presentes_por_id`) */
  usuarioId: string;
  atividadeId: string;
  /** Só confere a OS quando vem da rota da OS */
  osId?: string;
  tecnicoIds: readonly string[];
  /** app: a empresa precisa perguntar e a atividade não pode estar concluída; escritório: corrige sempre (menos cancelada) */
  canal: "app" | "escritorio";
  /** O técnico do celular (sempre entra como presente) */
  quemInforma?: string | null;
}

/**
 * Grava os presentes (troca a lista inteira) e devolve o retrato. A comissão da OS é refeita na hora; um erro nela
 * vai para o log e não desfaz a gravação.
 */
export async function gravarPresentes(p: PedidoPresentes): Promise<ResultadoAcao<RetratoPresentes>> {
  const [a, cfg] = await Promise.all([lerAtividade(p.empresaId, p.atividadeId), carregarConfigApp(p.empresaId)]);
  if (!a || (p.osId && a.ordemServicoId !== p.osId)) return { ok: false, status: 404, erro: "Atividade não encontrada. Atualize a página." };
  if (a.status === "CANCELADA") return { ok: false, status: 409, erro: MSG_PRESENTES_CANCELADA };
  if (p.canal === "app") {
    if (!cfg.perguntarPresentes) return { ok: false, status: 403, erro: MSG_PRESENTES_DESLIGADO };
    if (a.status === "CONCLUIDA") return { ok: false, status: 409, erro: MSG_PRESENTES_ENCERRADA };
  }
  const n = normalizarPresentes(a, p.tecnicoIds, p.canal === "app" ? p.quemInforma ?? null : null);
  if (!n.ok) return { ok: false, status: 422, erro: n.erro };

  const em = new Date();
  await prisma.$transaction([
    prisma.atividadePresente.deleteMany({ where: { atividadeId: a.id, tecnicoId: { notIn: n.tecnicoIds } } }),
    prisma.atividadePresente.createMany({ data: n.tecnicoIds.map((tecnicoId) => ({ atividadeId: a.id, tecnicoId })), skipDuplicates: true }),
    prisma.atividadeOs.update({ where: { id: a.id }, data: { presentesEm: em, presentesPorId: p.usuarioId } }),
  ]);
  try { await sincronizarExecutor(p.empresaId, { osIds: [a.ordemServicoId] }); }
  catch (e) { console.error("Comissão da OS não foi refeita depois dos presentes", e); }

  const depois = await lerAtividade(p.empresaId, a.id);
  return { ok: true, status: 200, dados: await montarRetrato(depois!, cfg.perguntarPresentes) };
}
