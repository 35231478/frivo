import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { registrarHistorico } from "@/lib/pmoc-documento-server";
import { mesesDoRelatorio, tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { MSG_MES_APROVACAO, MSG_PLANO_PUBLICADO, MSG_SEM_APROVACAO, MSG_SO_RT, mesAprovavel, textoDaAprovacao } from "@/lib/pmoc-aprovacao-mes";
import { registroCompletoRt } from "@/lib/rt/registro";

type Params = { params: Promise<{ id: string }> };

/**
 * D-28 — a aprovação do registro do mês pelo RT do plano, no sistema (opcional).
 * GET: as aprovações do plano e se quem pede é o RT. POST { mes }: aprova. DELETE { mes }: desfaz.
 * Pede PMOC › Visualizar; aprovar e desfazer, além disso, só o usuário ligado ao técnico que é o RT do plano.
 */
async function contexto(id: string) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return { resposta: guard.resposta } as const;
  const u = guard.session.user!;
  const plano = await prisma.pmoc.findFirst({
    where: { id, empresaId: u.empresaId },
    select: { id: true, status: true, ativo: true, dataInicio: true, dataExpiracao: true, rtNome: true, rtCrea: true, responsavelTecnicoId: true,
      responsavelTecnico: { select: { nome: true, crea: true, registroUf: true, rnp: true } } },
  });
  if (!plano) return { resposta: NextResponse.json({ erro: "PMOC não encontrado" }, { status: 404 }) } as const;
  const souRt = !!u.tecnicoId && u.tecnicoId === plano.responsavelTecnicoId;
  return { resposta: null, u, plano, souRt } as const;
}

const vigencia = (p: { dataInicio: Date; dataExpiracao: Date }) => ({ dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! });

export async function GET(_req: NextRequest, { params }: Params) {
  const c = await contexto((await params).id);
  if (c.resposta) return c.resposta;
  const hoje = hojeISO();
  const aprovacoes = await prisma.pmocAprovacaoMes.findMany({ where: { pmocId: c.plano.id, ativo: true }, orderBy: { mes: "desc" } });
  return NextResponse.json({
    souRt: c.souRt,
    aprovaveis: mesesDoRelatorio(vigencia(c.plano), hoje).filter((m) => mesAprovavel(m, vigencia(c.plano), hoje)),
    aprovacoes: aprovacoes.map((a) => ({ mes: a.mes, texto: textoDaAprovacao(a), aprovadoEm: a.aprovadoEm.toISOString() })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

async function mesDoPedido(req: NextRequest): Promise<unknown> {
  const corpo = await req.json().catch(() => ({}));
  return corpo && typeof corpo === "object" ? (corpo as { mes?: unknown }).mes : undefined;
}

export async function POST(req: NextRequest, { params }: Params) {
  const c = await contexto((await params).id);
  if (c.resposta) return c.resposta;
  if (!c.souRt) return NextResponse.json({ erro: MSG_SO_RT }, { status: 403 });
  if (c.plano.status !== "PUBLICADO" || !c.plano.ativo) return NextResponse.json({ erro: MSG_PLANO_PUBLICADO }, { status: 400 });
  const mes = await mesDoPedido(req);
  if (!mesAprovavel(mes, vigencia(c.plano), hojeISO())) return NextResponse.json({ erro: MSG_MES_APROVACAO }, { status: 400 });
  const rt = c.plano.responsavelTecnico;
  const rtNome = (c.plano.rtNome ?? "").trim() || rt?.nome || "Responsável técnico";
  const rtRegistro = registroCompletoRt({ crea: c.plano.rtCrea ?? rt?.crea, registroUf: rt?.registroUf, rnp: rt?.rnp }) || null;
  const dados = { rtTecnicoId: c.plano.responsavelTecnicoId, rtNome, rtRegistro, aprovadoPorId: c.u.id, aprovadoEm: new Date(), ativo: true, desfeitoEm: null };
  const a = await prisma.$transaction(async (tx) => {
    const r = await tx.pmocAprovacaoMes.upsert({
      where: { pmocId_mes: { pmocId: c.plano.id, mes } },
      create: { empresaId: c.u.empresaId, pmocId: c.plano.id, mes, ...dados },
      update: dados,
    });
    await registrarHistorico(tx, { pmocId: c.plano.id, usuarioId: c.u.id, acao: "Aprovou o mês", detalhes: `${tituloCompetencia(mes)}: ${textoDaAprovacao(r)}` });
    return r;
  });
  return NextResponse.json({ mes: a.mes, texto: textoDaAprovacao(a), aprovadoEm: a.aprovadoEm.toISOString() });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const c = await contexto((await params).id);
  if (c.resposta) return c.resposta;
  if (!c.souRt) return NextResponse.json({ erro: MSG_SO_RT }, { status: 403 });
  const mes = await mesDoPedido(req);
  if (typeof mes !== "string") return NextResponse.json({ erro: MSG_SEM_APROVACAO }, { status: 400 });
  const ok = await prisma.$transaction(async (tx) => {
    const r = await tx.pmocAprovacaoMes.updateMany({ where: { pmocId: c.plano.id, mes, ativo: true }, data: { ativo: false, desfeitoEm: new Date() } });
    if (!r.count) return false;
    await registrarHistorico(tx, { pmocId: c.plano.id, usuarioId: c.u.id, acao: "Desfez a aprovação do mês", detalhes: tituloCompetencia(mes) });
    return true;
  });
  if (!ok) return NextResponse.json({ erro: MSG_SEM_APROVACAO }, { status: 404 });
  return NextResponse.json({ ok: true });
}
