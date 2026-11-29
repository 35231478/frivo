import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { etapaSchema } from "@/lib/projetos/regras";
import { editarEtapa, excluirEtapa } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; etapaId: string }> };

/** PUT — edita a etapa (inclusive o ajuste manual do avanço, que pede o motivo). Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = etapaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { id, etapaId } = await params;
  return tratar(async () => NextResponse.json(await editarEtapa(guard.session.user!.empresaId, id, etapaId, parsed.data, quemDa(guard.session))));
}

/** DELETE — exclui a etapa (recusa quando ela já tem OS). Pede Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { id, etapaId } = await params;
  return tratar(async () => {
    await excluirEtapa(guard.session.user!.empresaId, id, etapaId, quemDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}
