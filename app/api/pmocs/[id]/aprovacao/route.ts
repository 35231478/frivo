import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { mesesDoRelatorio, tituloCompetencia } from "@/lib/pmoc-relatorio-mensal";
import { listaDeMudancas, type ConteudoDoMes } from "@/lib/pmoc-aprovacao-conteudo";
import { MSG_MES_APROVACAO, MSG_PLANO_PUBLICADO, MSG_SEM_APROVACAO, MSG_SO_RT, mesAprovavel, textoDaAprovacao } from "@/lib/pmoc-aprovacao-mes";
import { alteracaoDepoisDaAprovacao, conteudoDosMeses } from "@/lib/pmoc-aprovacao-server";
import { devolucoesDosPlanos } from "@/lib/pmoc-mesa-rt-server";
import { carregarDocumento, registrarHistorico } from "@/lib/pmoc-documento-server";
import { rtsDosPlanos, SELECT_RT_DO_PLANO } from "@/lib/pmoc-troca-rt-server";
import { registroCompletoRt } from "@/lib/rt/registro";

type Params = { params: Promise<{ id: string }> };

/**
 * D-28 — a aprovação do registro do mês pelo RT do plano, no sistema (opcional).
 * D-29: o conteúdo aprovado fica guardado; mudou depois, a aprovação sai com `alterado` (o título e o que mudou) e o RT
 * aprova de novo com o mesmo POST.
 * GET: as aprovações do plano e se quem pede é o RT. POST { mes }: aprova. DELETE { mes }: desfaz.
 * Pede PMOC › Visualizar; aprovar e desfazer, além disso, só o usuário ligado ao técnico que é o RT do plano.
 */
async function contexto(id: string) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return { resposta: guard.resposta } as const;
  const u = guard.session.user!;
  const plano = await prisma.pmoc.findFirst({
    where: { id, empresaId: u.empresaId },
    select: { id: true, status: true, ativo: true, dataInicio: true, dataExpiracao: true, ...SELECT_RT_DO_PLANO },
  });
  if (!plano) return { resposta: NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 }) } as const;
  // Troca de RT: cada mês é do RT que valia nele
  const rts = (await rtsDosPlanos([plano])).get(plano.id)!;
  return { resposta: null, u, plano, rts } as const;
}

/** O registro dos meses como está agora (uma leitura do plano para todos) */
async function conteudoAtual(id: string, empresaId: string, meses: string[]): Promise<Map<string, ConteudoDoMes>> {
  const plano = meses.length ? await carregarDocumento({ id, empresaId }) : null;
  return plano ? conteudoDosMeses(plano, meses) : new Map();
}

const vigencia = (p: { dataInicio: Date; dataExpiracao: Date }) => ({ dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)! });

export async function GET(_req: NextRequest, { params }: Params) {
  const c = await contexto((await params).id);
  if (c.resposta) return c.resposta;
  const hoje = hojeISO();
  const aprovacoes = await prisma.pmocAprovacaoMes.findMany({ where: { pmocId: c.plano.id, ativo: true }, orderBy: { mes: "desc" } });
  const agora = await conteudoAtual(c.plano.id, c.u.empresaId, aprovacoes.filter((a) => a.conteudo).map((a) => a.mes));
  const devolucoes = [...((await devolucoesDosPlanos([c.plano.id])).get(c.plano.id) ?? [])].filter(([mes]) => !aprovacoes.some((a) => a.mes === mes)).map(([mes, d]) => ({ mes, ...d }));
  const meses = mesesDoRelatorio(vigencia(c.plano), hoje);
  const meus = meses.filter((m) => c.rts.podeAprovar(c.u.tecnicoId, m));
  return NextResponse.json({
    souRt: meus.length > 0,
    // Só quando o RT não responde por todos os meses (houve troca)
    ...(meus.length && meus.length < meses.length ? { meus } : {}),
    // Mesa do RT: o mês devolvido (o motivo) ou reenviado, enquanto não é aprovado
    ...(devolucoes.length ? { devolucoes } : {}),
    aprovaveis: meses.filter((m) => mesAprovavel(m, vigencia(c.plano), hoje)),
    aprovacoes: await Promise.all(aprovacoes.map(async (a) => ({
      mes: a.mes, texto: textoDaAprovacao(a), aprovadoEm: a.aprovadoEm.toISOString(), alterado: await alteracaoDepoisDaAprovacao(a, agora.get(a.mes)),
    }))),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

async function mesDoPedido(req: NextRequest): Promise<unknown> {
  const corpo = await req.json().catch(() => ({}));
  return corpo && typeof corpo === "object" ? (corpo as { mes?: unknown }).mes : undefined;
}

type Contexto = Extract<Awaited<ReturnType<typeof contexto>>, { resposta: null }>;
/** Sem um mês que se entenda, vale o RT de agora (e a conferência do mês recusa em seguida) */
const podeNoMes = (c: Contexto, mes: unknown) => c.rts.podeAprovar(c.u.tecnicoId, typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes) ? mes : hojeISO().slice(0, 7));

export async function POST(req: NextRequest, { params }: Params) {
  const c = await contexto((await params).id);
  if (c.resposta) return c.resposta;
  const mes = await mesDoPedido(req);
  if (!podeNoMes(c, mes)) return NextResponse.json({ erro: MSG_SO_RT }, { status: 403 });
  if (c.plano.status !== "PUBLICADO" || !c.plano.ativo) return NextResponse.json({ erro: MSG_PLANO_PUBLICADO }, { status: 400 });
  if (!mesAprovavel(mes, vigencia(c.plano), hojeISO())) return NextResponse.json({ erro: MSG_MES_APROVACAO }, { status: 400 });
  const rt = c.rts.quemAprova(c.u.tecnicoId!, mes);
  const rtNome = rt.nome || "Responsável técnico", rtRegistro = registroCompletoRt(rt) || null;
  const conteudo = (await conteudoAtual(c.plano.id, c.u.empresaId, [mes])).get(mes);
  const anterior = await prisma.pmocAprovacaoMes.findUnique({ where: { pmocId_mes: { pmocId: c.plano.id, mes } } });
  const alterado = anterior?.ativo ? await alteracaoDepoisDaAprovacao(anterior, conteudo) : null;
  const dados = { conteudo: conteudo ? (conteudo as unknown as Prisma.InputJsonValue) : Prisma.DbNull, rtTecnicoId: c.u.tecnicoId, rtNome, rtRegistro, aprovadoPorId: c.u.id, aprovadoEm: new Date(), ativo: true, desfeitoEm: null };
  const a = await prisma.$transaction(async (tx) => {
    const r = await tx.pmocAprovacaoMes.upsert({
      where: { pmocId_mes: { pmocId: c.plano.id, mes } },
      create: { empresaId: c.u.empresaId, pmocId: c.plano.id, mes, ...dados },
      update: dados,
    });
    await registrarHistorico(tx, { pmocId: c.plano.id, usuarioId: c.u.id, acao: alterado ? "Aprovou de novo o mês" : "Aprovou o mês",
      detalhes: `${tituloCompetencia(mes)}: ${textoDaAprovacao(r)}${alterado ? ` Mudou desde a aprovação anterior: ${listaDeMudancas(alterado.mudancas, 20).join("; ")}` : ""}` });
    return r;
  });
  return NextResponse.json({ mes: a.mes, texto: textoDaAprovacao(a), aprovadoEm: a.aprovadoEm.toISOString(), alterado: null });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const c = await contexto((await params).id);
  if (c.resposta) return c.resposta;
  const mes = await mesDoPedido(req);
  if (!podeNoMes(c, mes)) return NextResponse.json({ erro: MSG_SO_RT }, { status: 403 });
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
