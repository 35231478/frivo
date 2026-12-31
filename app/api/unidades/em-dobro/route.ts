import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { juntarLocais, locaisEmDobro, locaisQueParecemDeOutro } from "@/lib/clientes/locais-em-dobro-server";

/**
 * Locais em dobro: o "Principal" e o mesmo endereço cadastrado de novo. GET = a prévia e os
 * locais que parecem de outro cliente (só para conferir); POST { ids } = junta os
 * escolhidos. A permissão é a de editar o local (Clientes › Editar). Empresa sempre da sessão.
 */
export async function GET() {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user!;
  const [pares, deOutro] = await Promise.all([locaisEmDobro(empresaId), locaisQueParecemDeOutro(empresaId)]);
  return NextResponse.json({ pares, deOutro });
}

const MAX = 200;
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const corpo = await req.json().catch(() => null);
  const ids: unknown[] = Array.isArray(corpo?.ids) ? [...new Set(corpo.ids)] : [];
  if (!ids.length || !ids.every((i): i is string => typeof i === "string" && !!i)) return NextResponse.json({ erro: "Selecione ao menos um local." }, { status: 400 });
  if (ids.length > MAX) return NextResponse.json({ erro: `No máximo ${MAX} locais por vez.` }, { status: 400 });
  return NextResponse.json(await juntarLocais({ empresaId: u.empresaId, id: u.id, name: u.name }, ids as string[]));
}
