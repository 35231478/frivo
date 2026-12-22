import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDaValidacao, loteNfeSchema } from "@/lib/nfe/entrada-nfe";
import { ErroNfe } from "@/lib/nfe/emissao-nfe-server";
import { conferirLoteNfe } from "@/lib/nfe/lote-nfe-server";

/**
 * NF-e de produto em lote (PR3b): confere as origens antes de emitir (nada é enviado nem numerado).
 *   POST /api/fiscal/nfe/lote/conferir { origens: [{ tipo, id }] }
 * Financeiro › Emitir NF-e; sempre a empresa da sessão.
 */
export async function POST(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const parsed = loteNfeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: erroDaValidacao(parsed.error) }, { status: 400 });
  try {
    return NextResponse.json(await conferirLoteNfe(guard.session.user!.empresaId, parsed.data.origens));
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
    throw e;
  }
}
