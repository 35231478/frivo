import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { recorrenciaSchema } from "@/lib/compras/recorrencia";
import { ErroRecorrencia, salvarRecorrencia } from "@/lib/compras/recorrencia-server";

/** Frente F, item 3: edita o pedido recorrente (Compras › Gerenciar). Os pedidos já gerados não mudam. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const { id } = await params;
  const p = recorrenciaSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 });
  try {
    return NextResponse.json(await salvarRecorrencia(u.empresaId, u.id, p.data, id));
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
