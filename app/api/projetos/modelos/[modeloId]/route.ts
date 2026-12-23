import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { z } from "zod";
import { excluirModelo, renomearModelo } from "@/lib/projetos/servidor";
import { tratar } from "@/lib/projetos/rotas";

const corpo = z.object({ nome: z.string().trim().min(1).max(120), descricao: z.string().trim().max(500).nullable().optional() });

/** PATCH: o nome e a descrição do modelo. Pede Projetos › Editar. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ modeloId: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { modeloId } = await params;
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: "Informe o nome do modelo." }, { status: 400 });
  return tratar(async () => {
    await renomearModelo(guard.session.user!.empresaId, modeloId, d.data);
    return NextResponse.json({ ok: true });
  });
}

/** DELETE — exclui o modelo da empresa (as obras que já o aplicaram não mudam). Pede Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ modeloId: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { modeloId } = await params;
  return tratar(async () => {
    await excluirModelo(guard.session.user!.empresaId, modeloId);
    return NextResponse.json({ ok: true });
  });
}
