import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroReajuste } from "@/lib/contratos/reajuste-server";
import { aceiteSchema, registrarAceite } from "@/lib/contratos/reajuste-preparo-server";

/** POST: registra quem aceitou o reajuste e quando (contrato que pede o aceite); `aceite: null` desfaz o registro */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = aceiteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const u = guard.session.user!;
    return NextResponse.json({ ok: true, ...(await registrarAceite(u.empresaId, id, parsed.data, { nome: u.name ?? null })) });
  } catch (e) {
    if (e instanceof ErroReajuste) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
