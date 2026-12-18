import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { chaveHojeBR, inicioDiaBR } from "@/lib/fuso";
import { rotasDoDia } from "@/lib/atividades/otimizador";

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * O OTIMIZADOR das Atividades (op01): as visitas do dia ainda por fazer (agendadas ou em andamento, não arquivadas,
 * das OS que a pessoa vê), agrupadas por colaborador, com a ordem sugerida (lib/atividades/otimizador). Só lê.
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
      ordemServico: { empresaId, ...filtroOrdens(session.user) },
      arquivadaEm: null,
      status: { in: ["AGENDADA", "EM_ANDAMENTO"] },
      dataAgendada: { gte: ini, lt: fim },
      ...(tecnicoId && { tecnicoId }),
    },
    select: {
      id: true, dataAgendada: true, tecnicoId: true,
      tecnico: { select: { nome: true } },
      ordemServico: {
        select: {
          id: true, numero: true, chamadoNumero: true,
          cliente: { select: { nome: true, nomeFantasia: true } },
          unidade: { select: { nome: true, latitude: true, longitude: true } },
        },
      },
    },
    orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
    take: 500,
  });

  const rotas = rotasDoDia(atividades.map((a) => ({
    id: a.id, osId: a.ordemServico.id, identificador: a.ordemServico.chamadoNumero ?? a.ordemServico.numero,
    cliente: a.ordemServico.cliente.nomeFantasia || a.ordemServico.cliente.nome,
    localizacao: a.ordemServico.unidade?.nome ?? null,
    agendada: a.dataAgendada!.toISOString(),
    lat: a.ordemServico.unidade?.latitude ?? null, lng: a.ordemServico.unidade?.longitude ?? null,
    colaboradorId: a.tecnicoId, colaborador: a.tecnico?.nome ?? null,
  })));
  return NextResponse.json({ dia, rotas });
}
