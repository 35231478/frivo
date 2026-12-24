import { NextRequest, NextResponse } from "next/server";
import type { Session } from "next-auth";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { gravarPresentes, presentesDaAtividade } from "@/lib/equipes/presentes-server";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

const corpoSchema = z.object({ tecnicoIds: z.array(z.string().min(1).max(64)).min(1).max(50) }).strict();

/**
 * Os mesmos guardas das outras rotas da atividade: "Ver só os próprios" (COM-1) dá 404 na OS de outro, e o modo
 * técnico só alcança as atividades dele. Devolve a resposta de recusa, ou null para seguir.
 */
async function barrar(session: Session, osId: string, atividadeId: string): Promise<NextResponse | null> {
  const foraDoEscopo = await escopoBarra("ordem", osId);
  if (foraDoEscopo) return foraDoEscopo;
  const daOs = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId: session.user!.empresaId, ordemServicoId: osId }, select: { id: true } });
  if (!daOs) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  const escopo = escopoDaSessao(session);
  if (escopo.restrito && !(await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ...filtroEscopo(escopo) }, select: { id: true } })))
    return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 403 });
  return null;
}

/** A9: GET, quem estava na atividade (o que o app informou), para a OS no escritório */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const recusa = await barrar(guard.session, id, atividadeId);
  if (recusa) return recusa;
  const retrato = await presentesDaAtividade(guard.session.user.empresaId, atividadeId);
  if (!retrato) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(retrato);
}

/**
 * A9: PUT { tecnicoIds }: o escritório corrige quem estava (também depois de concluída; cancelada não). A comissão
 * da OS é refeita; as horas, o "Executado por" e o desempenho passam a contar a lista nova.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const recusa = await barrar(guard.session, id, atividadeId);
  if (recusa) return recusa;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Marque pelo menos uma pessoa." }, { status: 400 });
  const r = await gravarPresentes({
    empresaId: guard.session.user.empresaId, usuarioId: guard.session.user.id, osId: id, atividadeId,
    tecnicoIds: corpo.data.tecnicoIds, canal: "escritorio",
  });
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
