import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { mudancaDoVinculoTipoOs } from "@/lib/formularios/historico";
import { registrarHistorico } from "@/lib/formularios/historico-server";
import { INCLUIR_VINCULO_TIPO_OS, flagsVinculoTipoOs, vinculoTipoOsNaTela, vinculoTipoOsNoHistorico } from "@/lib/formularios/vinculo-tipo-os";

type Params = { params: Promise<{ id: string; vinculoId: string }> };
const NAO_ACHEI = { erro: "Vínculo não encontrado. Atualize a página." };

const achar = (empresaId: string, formularioId: string, id: string) =>
  prisma.formularioVinculo.findFirst({ where: { id, empresaId, formularioId, alvo: "TIPO_OS" }, include: INCLUIR_VINCULO_TIPO_OS });

/** As obrigações do vínculo: ao iniciar, ao concluir e ao impedir (só o que veio muda) */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, vinculoId } = await params;
  const corpo = flagsVinculoTipoOs.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const antes = await achar(empresaId, id, vinculoId);
  if (!antes) return NextResponse.json(NAO_ACHEI, { status: 404 });
  const v = await prisma.$transaction(async (tx) => {
    const depois = await tx.formularioVinculo.update({ where: { id: vinculoId }, data: corpo.data, include: INCLUIR_VINCULO_TIPO_OS });
    await registrarHistorico(tx, { empresaId, formularioId: id, usuarioId: guard.session.user!.id }, [mudancaDoVinculoTipoOs(vinculoTipoOsNoHistorico(antes), vinculoTipoOsNoHistorico(depois))]);
    return depois;
  });
  return NextResponse.json(vinculoTipoOsNaTela(v));
}

/** Desvincula: sai das próximas atividades; as respostas dadas ficam */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, vinculoId } = await params;
  const antes = await achar(empresaId, id, vinculoId);
  if (!antes) return NextResponse.json(NAO_ACHEI, { status: 404 });
  await prisma.$transaction(async (tx) => {
    await tx.formularioVinculo.delete({ where: { id: vinculoId } });
    await registrarHistorico(tx, { empresaId, formularioId: id, usuarioId: guard.session.user!.id }, [mudancaDoVinculoTipoOs(vinculoTipoOsNoHistorico(antes), null)]);
  });
  return NextResponse.json({ ok: true });
}
