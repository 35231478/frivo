import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { instanteDoAtendimento, type AtividadeDoCliente, type SituacaoAtendimento } from "@/lib/clientes/atendimentos";

/** Quantos a aba mostra de cada lado (as próximas mais perto e as feitas mais novas); o resto está nas OS do cliente */
const LIMITE_ATENDIMENTOS = 300;

/**
 * A linha do tempo da aba Atendimento do cliente (como no Field): as atividades das OS do cliente. As em aberto e as
 * encerradas são lidas à parte, para o ano do contrato não tirar as feitas do limite. Só leitura. Exige ver o cliente e as OS; quem tem "Ver só os próprios" em OS vê só as OS dele.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role)) return NextResponse.json({ atividades: [], semPermissao: true });
  const { id } = await params;
  const unidadeId = new URL(req.url).searchParams.get("unidade") || undefined;
  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  const daOs = { empresaId: u.empresaId, clienteId: id, ...filtroOrdens(u), ...(unidadeId && { unidadeId }) };
  const EM_ABERTO = ["AGENDADA", "EM_ANDAMENTO"] as const;
  const select = {
    id: true, status: true, concluidaEm: true, dataAgendada: true, criadoEm: true, semHorario: true,
    tecnico: { select: { nome: true, avatar: true } },
    tipoOs: { select: { nome: true } },
    ordemServico: { select: { id: true, numero: true, status: true, tipoOs: { select: { nome: true } } } },
  } as const;
  const [abertas, encerradas] = await Promise.all([
    // O que ainda vai acontecer: fora as arquivadas e as de OS já encerrada
    prisma.atividadeOs.findMany({ where: { empresaId: u.empresaId, arquivadaEm: null, status: { in: [...EM_ABERTO] }, ordemServico: { ...daOs, status: { notIn: ["CANCELADA", "CONCLUIDA"] } } }, select, orderBy: [{ dataAgendada: { sort: "asc", nulls: "last" } }, { criadoEm: "desc" }], take: LIMITE_ATENDIMENTOS }),
    // As encerradas, e a visita que caiu junto com a OS cancelada
    prisma.atividadeOs.findMany({ where: { empresaId: u.empresaId, OR: [{ status: { notIn: [...EM_ABERTO] }, ordemServico: daOs }, { status: { in: [...EM_ABERTO] }, ordemServico: { ...daOs, status: "CANCELADA" } }] }, select, orderBy: [{ dataAgendada: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }], take: LIMITE_ATENDIMENTOS }),
  ]);
  const atividades: AtividadeDoCliente[] = [...abertas, ...encerradas]
    .map((a) => ({
      id: a.id,
      status: (a.status !== "CONCLUIDA" && a.ordemServico.status === "CANCELADA" ? "CANCELADA" : a.status) as SituacaoAtendimento,
      quando: instanteDoAtendimento(a).toISOString(),
      semHorario: a.semHorario,
      semData: !a.dataAgendada && a.status !== "CONCLUIDA",
      responsavel: a.tecnico ? { nome: a.tecnico.nome, avatar: a.tecnico.avatar } : null,
      tipo: a.tipoOs?.nome ?? a.ordemServico.tipoOs?.nome ?? null,
      os: { id: a.ordemServico.id, numero: a.ordemServico.numero },
    }))
    .sort((x, y) => (x.quando < y.quando ? 1 : x.quando > y.quando ? -1 : 0));
  return NextResponse.json({ atividades, cortada: abertas.length === LIMITE_ATENDIMENTOS || encerradas.length === LIMITE_ATENDIMENTOS });
}
