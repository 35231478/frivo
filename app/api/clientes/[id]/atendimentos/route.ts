import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { instanteDoAtendimento, type AtividadeDoCliente, type SituacaoAtendimento } from "@/lib/clientes/atendimentos";

/** Quantos cartões a aba mostra (as mais recentes); o resto está nas OS do cliente */
const LIMITE_ATENDIMENTOS = 300;

/**
 * A linha do tempo da aba Atendimento do cliente (como no Field): as atividades das OS do cliente, da mais nova para a
 * mais antiga. Só leitura. Exige ver o cliente e as OS; quem tem "Ver só os próprios" em OS vê só as OS dele.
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

  const linhas = await prisma.atividadeOs.findMany({
    where: { empresaId: u.empresaId, ordemServico: { empresaId: u.empresaId, clienteId: id, ...filtroOrdens(u), ...(unidadeId && { unidadeId }) } },
    select: {
      id: true, status: true, concluidaEm: true, dataAgendada: true, criadoEm: true, semHorario: true,
      tecnico: { select: { nome: true, avatar: true } },
      tipoOs: { select: { nome: true } },
      ordemServico: { select: { id: true, numero: true, tipoOs: { select: { nome: true } } } },
    },
    orderBy: [{ dataAgendada: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
    take: LIMITE_ATENDIMENTOS,
  });
  const atividades: AtividadeDoCliente[] = linhas
    .map((a) => ({
      id: a.id,
      status: a.status as SituacaoAtendimento,
      quando: instanteDoAtendimento(a).toISOString(),
      semHorario: a.semHorario,
      responsavel: a.tecnico ? { nome: a.tecnico.nome, avatar: a.tecnico.avatar } : null,
      tipo: a.tipoOs?.nome ?? a.ordemServico.tipoOs?.nome ?? null,
      os: { id: a.ordemServico.id, numero: a.ordemServico.numero },
    }))
    .sort((x, y) => (x.quando < y.quando ? 1 : x.quando > y.quando ? -1 : 0));
  return NextResponse.json({ atividades, cortada: linhas.length === LIMITE_ATENDIMENTOS });
}
