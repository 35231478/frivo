import { ignorarAcento } from "@/lib/busca-sem-acento";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import type { OsLigada } from "@/lib/os/ficha/vinculos-field";

type Params = { params: Promise<{ id: string }> };

const SELECT_OS = { id: true, numero: true, status: true, descricao: true, cliente: { select: { nome: true, nomeFantasia: true } } } as const;
type OsResumo = Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_OS }>;

const resumo = (o: OsResumo) => ({
  id: o.id, numero: o.numero, status: o.status,
  titulo: o.descricao ? o.descricao.split("\n")[0].slice(0, 80) : null,
  cliente: o.cliente?.nomeFantasia || o.cliente?.nome || null,
});

/**
 * OS igual ao Field, parte 4 — a aba Vínculos. GET: as OS ligadas à mão (nos dois sentidos) e, com ?buscar=, as OS
 * que dá para ligar (mesma empresa, o escopo "Ver só os próprios" vale). O contrato, o PMOC, a obra e os orçamentos
 * vêm com a OS: não passam por aqui.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { empresaId } = guard.session.user;
  const escopo = filtroOrdens(guard.session.user);

  const buscar = new URL(req.url).searchParams.get("buscar")?.trim().slice(0, 60) ?? "";
  if (buscar) {
    const where: Prisma.OrdemServicoWhereInput = {
      empresaId, id: { not: id },
      OR: [
        { numero: { contains: buscar, mode: "insensitive" } },
        { chamadoNumero: { contains: buscar, mode: "insensitive" } },
        { descricao: { contains: buscar, mode: "insensitive" } },
        { cliente: { nome: { contains: buscar, mode: "insensitive" } } },
        { cliente: { nomeFantasia: { contains: buscar, mode: "insensitive" } } },
      ],
    };
    const achadas = await prisma.ordemServico.findMany({ where: comEscopo(await ignorarAcento("OrdemServico", empresaId, where), escopo), select: SELECT_OS, orderBy: { criadoEm: "desc" }, take: 8 });
    return NextResponse.json({ opcoes: achadas.map(resumo) });
  }

  const vinculos = await prisma.osVinculo.findMany({
    where: { empresaId, OR: [{ ordemServicoId: id }, { vinculadaId: id }] },
    select: { id: true, ordemServicoId: true, ordemServico: { select: SELECT_OS }, vinculada: { select: SELECT_OS } },
    orderBy: { criadoEm: "asc" },
  });
  // A outra OS de cada vínculo; a que quem olha não pode ver ("Ver só os próprios") fica fora
  const outras = vinculos.map((v) => ({ vinculoId: v.id, os: v.ordemServicoId === id ? v.vinculada : v.ordemServico }));
  const visiveis = Object.keys(escopo).length
    ? new Set((await prisma.ordemServico.findMany({ where: { AND: [{ id: { in: outras.map((o) => o.os.id) } }, escopo] }, select: { id: true } })).map((o) => o.id))
    : null;
  const ligadas: OsLigada[] = outras.filter((o) => !visiveis || visiveis.has(o.os.id)).map((o) => ({ vinculoId: o.vinculoId, ...resumo(o.os) }));
  return NextResponse.json({ ligadas });
}

const corpoSchema = z.object({ vinculadaId: z.string().min(1).max(40) }).strict();

/** POST { vinculadaId }: liga esta OS a outra da mesma empresa (uma vez só, valha o sentido que for). Fica no histórico das duas. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { vinculadaId } = corpo.data;
  if (vinculadaId === id) return NextResponse.json({ erro: "Escolha outra OS." }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  const escopo = filtroOrdens(guard.session.user);
  const [esta, outra] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { numero: true } }),
    prisma.ordemServico.findFirst({ where: comEscopo({ id: vinculadaId, empresaId }, escopo), select: SELECT_OS }),
  ]);
  if (!esta || !outra) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  const existe = await prisma.osVinculo.findFirst({
    where: { empresaId, OR: [{ ordemServicoId: id, vinculadaId }, { ordemServicoId: vinculadaId, vinculadaId: id }] }, select: { id: true },
  });
  if (existe) return NextResponse.json({ erro: "Esta OS já está vinculada." }, { status: 409 });
  const criado = await prisma.$transaction(async (tx) => {
    const v = await tx.osVinculo.create({ data: { empresaId, ordemServicoId: id, vinculadaId, criadoPorId: usuarioId }, select: { id: true } });
    await tx.osHistorico.createMany({ data: [
      { ordemServicoId: id, usuarioId, acao: "Vínculo adicionado", detalhes: `Vinculada à OS ${outra.numero}` },
      { ordemServicoId: vinculadaId, usuarioId, acao: "Vínculo adicionado", detalhes: `Vinculada à OS ${esta.numero}` },
    ] });
    return v;
  });
  const ligada: OsLigada = { vinculoId: criado.id, ...resumo(outra) };
  return NextResponse.json({ ligada }, { status: 201 });
}

/** DELETE ?vinculoId=: desfaz a ligação feita à mão (das duas OS). Fica no histórico das duas. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const vinculoId = new URL(req.url).searchParams.get("vinculoId") ?? "";
  const { empresaId, id: usuarioId } = guard.session.user;
  const v = await prisma.osVinculo.findFirst({
    where: { id: vinculoId, empresaId, OR: [{ ordemServicoId: id }, { vinculadaId: id }] },
    select: { id: true, ordemServico: { select: { id: true, numero: true } }, vinculada: { select: { id: true, numero: true } } },
  });
  if (!v) return NextResponse.json({ erro: "Vínculo não encontrado. Atualize a página." }, { status: 404 });
  await prisma.$transaction([
    prisma.osVinculo.delete({ where: { id: v.id } }),
    prisma.osHistorico.createMany({ data: [
      { ordemServicoId: v.ordemServico.id, usuarioId, acao: "Vínculo removido", detalhes: `Desvinculada da OS ${v.vinculada.numero}` },
      { ordemServicoId: v.vinculada.id, usuarioId, acao: "Vínculo removido", detalhes: `Desvinculada da OS ${v.ordemServico.numero}` },
    ] }),
  ]);
  return NextResponse.json({ ok: true });
}
