import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { avulsaNfeSchema, erroDaValidacao } from "@/lib/nfe/entrada-nfe";
import { avulsaParaCorrigir, reenviarAvulsa } from "@/lib/nfe/avulsa-nfe-server";

/**
 * A NF-e avulsa que voltou com falha (só o sandbox do PlugNotas). Financeiro › Emitir NF-e; sempre a empresa da sessão.
 *   GET /api/fiscal/nfe/{id}/avulsa   o que a nota tinha, para corrigir
 *   PUT /api/fiscal/nfe/{id}/avulsa   vai de novo, corrigida, com o mesmo número
 */
type Ctx = { params: Promise<{ id: string }> };
const falha = (e: unknown) => {
  if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
  throw e;
};

export async function GET(_req: Request, { params }: Ctx) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  try {
    return NextResponse.json(await avulsaParaCorrigir(guard.session.user.empresaId, (await params).id), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return falha(e); }
}

export async function PUT(req: Request, { params }: Ctx) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const corpo = avulsaNfeSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: erroDaValidacao(corpo.error) }, { status: 400 });
  try {
    const { empresaId, id } = guard.session.user;
    return NextResponse.json({ nota: await reenviarAvulsa(empresaId, (await params).id, id ?? null, corpo.data) });
  } catch (e) { return falha(e); }
}
