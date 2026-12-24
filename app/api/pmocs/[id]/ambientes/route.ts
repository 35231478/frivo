import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ambienteSchema } from "@/lib/pmoc-ambientes";
import { ambientesDoPlano, criarAmbiente, incluirSugeridos, responderAmbiente } from "@/lib/pmoc-ambientes-server";

type Params = { params: Promise<{ id: string }> };

/** Os ambientes climatizados do plano. Exige "PMOC › Visualizar". */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const ambientes = await ambientesDoPlano(id, guard.session.user!.empresaId);
  if (!ambientes) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ambientes });
}

/**
 * Inclui um ambiente (o formulário) ou, com `{ sugeridos: true }`, os que os equipamentos do plano sugerem (sem
 * repetir). Exige "PMOC › Editar".
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const user = guard.session.user!;
  const ator = { empresaId: user.empresaId, usuarioId: user.id ?? null };
  const corpo = await req.json().catch(() => ({}));
  if (corpo?.sugeridos === true) return responderAmbiente(() => incluirSugeridos(id, ator));
  const parsed = ambienteSchema.safeParse(corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responderAmbiente(() => criarAmbiente(id, ator, parsed.data), 201);
}
