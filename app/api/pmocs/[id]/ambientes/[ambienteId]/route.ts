import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ambienteSchema } from "@/lib/pmoc-ambientes";
import { atualizarAmbiente, excluirAmbiente, responderAmbiente } from "@/lib/pmoc-ambientes-server";

type Params = { params: Promise<{ id: string; ambienteId: string }> };

/** Quem pede, depois de conferir "PMOC › Editar" (toda mudança no ambiente exige isso) */
async function editor() {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  return { ator: { empresaId: guard.session.user!.empresaId, usuarioId: guard.session.user!.id ?? null } };
}

/** Edita o ambiente (o formulário inteiro). */
export async function PUT(req: NextRequest, { params }: Params) {
  const { ator, resposta } = await editor();
  if (!ator) return resposta;
  const { id, ambienteId } = await params;
  const parsed = ambienteSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responderAmbiente(() => atualizarAmbiente(id, ambienteId, ator, parsed.data));
}

/** Exclui o ambiente do plano (os equipamentos não mudam). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const { ator, resposta } = await editor();
  if (!ator) return resposta;
  const { id, ambienteId } = await params;
  return responderAmbiente(() => excluirAmbiente(id, ambienteId, ator));
}
