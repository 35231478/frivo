import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { espelharChecklistDoTipo } from "@/lib/formularios/checklist-novo";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modeloSchema } from "@/lib/checklist/modelos";
import { validarTiposDoModelo } from "@/lib/checklist/modelos-rotas";

type Params = { params: Promise<{ id: string; modeloId: string }> };

const editarSchema = z.union([modeloSchema, z.object({ ativo: z.boolean() }).strict()]);

/**
 * D10 — edita o nome e o "Vale para os tipos de OS…" de um modelo, ou inativa/reativa. Nada é apagado: a OS que já
 * começou com o modelo segue com ele (congelado); inativo, ele só deixa de valer para as próximas.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id, modeloId } = await params;
  const empresaId = guard.session.user!.empresaId;
  const modelo = await prisma.checklistModelo.findFirst({ where: { id: modeloId, empresaId, tipoEquipamentoId: id }, select: { id: true, tiposOsIds: true } });
  if (!modelo) return NextResponse.json({ erro: "Modelo de checklist não encontrado. Atualize a página." }, { status: 404 });

  const parsed = editarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const d = parsed.data;

  if ("ativo" in d) {
    // Reativar: os tipos de OS dele não podem ter ido para outro modelo ativo nesse meio-tempo
    if (d.ativo) {
      const invalido = await validarTiposDoModelo(empresaId, id, modelo.tiposOsIds, modeloId, { exigirExistentes: false });
      if (invalido) return NextResponse.json({ erro: invalido }, { status: 409 });
    }
    await prisma.checklistModelo.update({ where: { id: modeloId }, data: { ativo: d.ativo } });
    await espelharChecklistDoTipo(prisma, empresaId, id);
    return NextResponse.json({ ok: true });
  }
  const invalido = await validarTiposDoModelo(empresaId, id, d.tiposOsIds, modeloId);
  if (invalido) return NextResponse.json({ erro: invalido }, { status: 400 });
  await prisma.checklistModelo.update({ where: { id: modeloId }, data: { nome: d.nome, tiposOsIds: [...new Set(d.tiposOsIds)] } });
  await espelharChecklistDoTipo(prisma, empresaId, id);
  return NextResponse.json({ ok: true });
}
