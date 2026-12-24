import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { MSG_MES_APROVACAO, MSG_PLANO_PUBLICADO, MSG_SO_RT, mesAprovavel } from "@/lib/pmoc-aprovacao-mes";
import { ACAO_DEVOLVEU, ACAO_REENVIOU, detalheDoMes, devolucaoSchema, MSG_NAO_DEVOLVIDO, reenvioSchema } from "@/lib/pmoc-mesa-rt";
import { devolucoesDosPlanos } from "@/lib/pmoc-mesa-rt-server";
import { rtsDosPlanos, SELECT_RT_DO_PLANO } from "@/lib/pmoc-troca-rt-server";
import { registrarHistorico } from "@/lib/pmoc-documento-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Mesa do RT: POST { mes, motivo } devolve o mês ao escritório (só o RT do plano; se estava aprovado, a aprovação sai);
 * PUT { mes, resposta } reenvia o mês devolvido ao RT (quem edita o PMOC). Os dois ficam no histórico do plano.
 */
async function contexto<T extends z.ZodTypeAny>(req: NextRequest, params: Params["params"], acao: "visualizar" | "editar", schema: T) {
  const guard = await exigirPermissao("pmoc", acao);
  if (guard.erro) return { resposta: guard.resposta } as const;
  const u = guard.session.user!;
  const plano = await prisma.pmoc.findFirst({ where: { id: (await params).id, empresaId: u.empresaId }, select: { id: true, status: true, ativo: true, dataInicio: true, dataExpiracao: true, ...SELECT_RT_DO_PLANO } });
  if (!plano) return { resposta: NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 }) } as const;
  const v = schema.safeParse(await req.json().catch(() => ({})));
  if (!v.success) return { resposta: NextResponse.json({ erro: v.error.issues[0].message }, { status: 400 }) } as const;
  return { resposta: null, u, plano, corpo: v.data as z.output<T> } as const;
}

export async function POST(req: NextRequest, { params }: Params) {
  const c = await contexto(req, params, "visualizar", devolucaoSchema);
  if (c.resposta) return c.resposta;
  const { plano, u, corpo: { mes, motivo } } = c;
  if (!(await rtsDosPlanos([plano])).get(plano.id)!.podeAprovar(u.tecnicoId, mes)) return NextResponse.json({ erro: MSG_SO_RT }, { status: 403 });
  if (plano.status !== "PUBLICADO" || !plano.ativo) return NextResponse.json({ erro: MSG_PLANO_PUBLICADO }, { status: 400 });
  if (!mesAprovavel(mes, { dataInicio: dataISO(plano.dataInicio)!, dataExpiracao: dataISO(plano.dataExpiracao)! }, hojeISO())) return NextResponse.json({ erro: MSG_MES_APROVACAO }, { status: 400 });
  await prisma.$transaction(async (tx) => {
    await tx.pmocAprovacaoMes.updateMany({ where: { pmocId: plano.id, mes, ativo: true }, data: { ativo: false, desfeitoEm: new Date() } });
    await registrarHistorico(tx, { pmocId: plano.id, usuarioId: u.id, acao: ACAO_DEVOLVEU, detalhes: detalheDoMes(mes, motivo) });
  });
  return NextResponse.json({ ok: true });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const c = await contexto(req, params, "editar", reenvioSchema);
  if (c.resposta) return c.resposta;
  const { plano, u, corpo: { mes, resposta } } = c;
  if (!(await devolucoesDosPlanos([plano.id])).get(plano.id)?.get(mes)?.devolvido) return NextResponse.json({ erro: MSG_NAO_DEVOLVIDO }, { status: 409 });
  await registrarHistorico(prisma, { pmocId: plano.id, usuarioId: u.id, acao: ACAO_REENVIOU, detalhes: detalheDoMes(mes, resposta) });
  return NextResponse.json({ ok: true });
}
