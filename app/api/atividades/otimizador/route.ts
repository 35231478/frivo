import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { chaveHojeBR, inicioDiaBR } from "@/lib/fuso";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { rotasDoDia } from "@/lib/atividades/otimizador";

/** O responsável e os demais da visita, sem repetir; sem ninguém, um grupo "Sem colaborador" */
function executores(a: { tecnicoId: string | null; tecnico: { nome: string } | null; tecnicosEquipe: { tecnicoId: string; tecnico: { nome: string } }[] }): { id: string | null; nome: string | null }[] {
  const todos = new Map([...(a.tecnicoId ? [[a.tecnicoId, a.tecnico?.nome ?? null] as const] : []), ...a.tecnicosEquipe.map((t) => [t.tecnicoId, t.tecnico.nome] as const)]);
  return todos.size ? [...todos].map(([id, nome]) => ({ id, nome })) : [{ id: null, nome: null }];
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * O OTIMIZADOR das Atividades (op01): as visitas do dia ainda por fazer (agendadas ou em andamento, não arquivadas,
 * das OS que a pessoa vê), agrupadas por quem executa (o responsável e os demais da equipe: cada um tem a sua rota), com a ordem sugerida (lib/atividades/otimizador). Só lê.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session); // SEG-03: as rotas do dia de todos são do painel
  if (bloqueio) return bloqueio;
  const empresaId = session.user!.empresaId;
  const dia = req.nextUrl.searchParams.get("dia") || chaveHojeBR();
  const m = DIA.exec(dia);
  if (!m) return NextResponse.json({ erro: "Dia inválido (use aaaa-mm-dd)" }, { status: 400 });
  const ini = inicioDiaBR(Number(m[1]), Number(m[2]) - 1, Number(m[3])); // o mês do inicioDiaBR começa em 0
  const fim = new Date(ini.getTime() + 24 * 60 * 60 * 1000);
  const tecnicoId = req.nextUrl.searchParams.get("tecnicoId") || undefined;

  const atividades = await prisma.atividadeOs.findMany({
    where: {
      ordemServico: { empresaId, ...filtroOrdens(session.user), status: { not: "CANCELADA" }, NOT: { ...SOLICITACAO_PENDENTE } },
      arquivadaEm: null,
      status: { in: ["AGENDADA", "EM_ANDAMENTO", "CONCLUIDA"] }, // a concluída só diz de onde a pessoa sai
      dataAgendada: { gte: ini, lt: fim },
      ...(tecnicoId && { OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }] }),
    },
    select: {
      id: true, dataAgendada: true, semHorario: true, status: true, concluidaEm: true, tecnicoId: true,
      tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnicoId: true, tecnico: { select: { nome: true } } } },
      ordemServico: {
        select: {
          id: true, numero: true, chamadoNumero: true,
          cliente: { select: { nome: true, nomeFantasia: true } },
          unidade: { select: { nome: true, latitude: true, longitude: true } },
        },
      },
    },
    orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
  });

  const rotas = rotasDoDia(atividades.flatMap((a) => executores(a).filter((e) => !tecnicoId || e.id === tecnicoId).map((e) => ({
    id: a.id, osId: a.ordemServico.id, identificador: a.ordemServico.chamadoNumero ?? a.ordemServico.numero,
    cliente: a.ordemServico.cliente.nomeFantasia || a.ordemServico.cliente.nome,
    localizacao: a.ordemServico.unidade?.nome ?? null,
    agendada: a.dataAgendada!.toISOString(),
    lat: a.ordemServico.unidade?.latitude ?? null, lng: a.ordemServico.unidade?.longitude ?? null,
    colaboradorId: e.id, colaborador: e.nome, semHorario: a.semHorario,
    fase: a.status === "CONCLUIDA" || a.concluidaEm ? "FEITA" as const : a.status === "EM_ANDAMENTO" ? "AGORA" as const : null, feitaEm: a.concluidaEm?.toISOString() ?? null,
  }))));
  return NextResponse.json({ dia, rotas });
}
