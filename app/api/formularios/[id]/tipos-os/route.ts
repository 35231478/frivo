import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { mudancaDoVinculoTipoOs } from "@/lib/formularios/historico";
import { registrarHistorico } from "@/lib/formularios/historico-server";
import { INCLUIR_VINCULO_TIPO_OS, vinculoTipoOsNaTela, vinculoTipoOsNoHistorico } from "@/lib/formularios/vinculo-tipo-os";

type Params = { params: Promise<{ id: string }> };
const NAO_ACHEI = { erro: "Formulário não encontrado. Atualize a página." };

/** Os tipos de OS deste formulário (respondido uma vez por atividade, sem equipamento) */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await prisma.formularioTemplate.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NextResponse.json(NAO_ACHEI, { status: 404 });
  const vinculos = await prisma.formularioVinculo.findMany({
    where: { empresaId, formularioId: id, alvo: "TIPO_OS", tipoOs: { empresaId } }, include: INCLUIR_VINCULO_TIPO_OS, orderBy: [{ tipoOs: { nome: "asc" } }, { criadoEm: "asc" }],
  });
  return NextResponse.json(vinculos.map(vinculoTipoOsNaTela));
}

/** Vincula um tipo de OS ao formulário (as obrigações começam desligadas) */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const corpo = z.object({ tipoOsId: z.string().min(1).max(60) }).strict().safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Escolha o tipo de OS." }, { status: 400 });
  const { tipoOsId } = corpo.data;
  const [form, tipo] = await Promise.all([
    prisma.formularioTemplate.findFirst({ where: { id, empresaId }, select: { id: true } }),
    prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId }, select: { id: true } }),
  ]);
  if (!form) return NextResponse.json(NAO_ACHEI, { status: 404 });
  if (!tipo) return NextResponse.json({ erro: "Tipo de OS não encontrado. Atualize a página." }, { status: 400 });
  const criado = await prisma.$transaction(async (tx) => {
    // Dois toques juntos: um espera o outro e só o primeiro grava
    await tx.$queryRaw`SELECT id FROM formulario_templates WHERE id = ${id} FOR UPDATE`;
    if (await tx.formularioVinculo.findFirst({ where: { empresaId, formularioId: id, alvo: "TIPO_OS", tipoOsId }, select: { id: true } })) return null;
    const v = await tx.formularioVinculo.create({ data: { empresaId, formularioId: id, alvo: "TIPO_OS", tipoOsId }, include: INCLUIR_VINCULO_TIPO_OS });
    await registrarHistorico(tx, { empresaId, formularioId: id, usuarioId: guard.session.user!.id }, [mudancaDoVinculoTipoOs(null, vinculoTipoOsNoHistorico(v))]);
    return v;
  });
  if (!criado) return NextResponse.json({ erro: "Este tipo de OS já está vinculado ao formulário." }, { status: 409 });
  return NextResponse.json(vinculoTipoOsNaTela(criado), { status: 201 });
}
