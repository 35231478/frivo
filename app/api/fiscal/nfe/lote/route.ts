import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDaValidacao, loteNfeSchema } from "@/lib/nfe/entrada-nfe";
import { ErroNfe } from "@/lib/nfe/emissao-nfe-server";
import { emitirLoteNfe } from "@/lib/nfe/lote-nfe-server";

/** Cada nota é um envio ao PlugNotas (até 20 s cada, um depois do outro) */
export const maxDuration = 300;

/**
 * NF-e de produto em lote (PR3b), só o sandbox do PlugNotas.
 *   POST /api/fiscal/nfe/lote { origens: [{ tipo, id }] } → { resultados: [{ origem, nota, erro, pendencias }] }
 * Uma nota por origem, na ordem; a que tem pendência ou já tem nota fica de fora sem gastar número.
 * Financeiro › Emitir NF-e; sempre a empresa da sessão.
 */
export async function POST(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const parsed = loteNfeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: erroDaValidacao(parsed.error) }, { status: 400 });
  const user = guard.session.user!;
  try {
    return NextResponse.json({ resultados: await emitirLoteNfe(user.empresaId, user.id ?? null, parsed.data.origens) });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
    throw e;
  }
}
