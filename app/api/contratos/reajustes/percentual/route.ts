import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { informarPercentual, percentualSchema } from "@/lib/contratos/reajuste-preparo-server";

/**
 * POST: o índice e o percentual do aniversário para os contratos marcados (até 100, da empresa da sessão). Não aplica nada:
 * a lista passa a mostrar o valor novo. Devolve quantos ficaram e o motivo dos que não.
 */
export async function POST(req: Request) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = percentualSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return NextResponse.json(await informarPercentual(guard.session.user!.empresaId, parsed.data));
}
