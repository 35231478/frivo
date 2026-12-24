import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { avulsaNfeSchema, erroDaValidacao } from "@/lib/nfe/entrada-nfe";
import { abrirAvulsa, emitirAvulsa } from "@/lib/nfe/avulsa-nfe-server";

/**
 * NF-e avulsa de compra e de remessa, só o sandbox do PlugNotas e só a empresa em NFE_AVULSA_EMPRESAS.
 * Financeiro › Emitir NF-e; sempre a empresa da sessão.
 *   GET  /api/fiscal/nfe/avulsa?tipo=COMPRA|REMESSA   as pessoas, as séries e o que falta no emitente
 *   POST /api/fiscal/nfe/avulsa                       emite
 */
const falha = (e: unknown) => {
  if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
  throw e;
};

export async function GET(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const tipo = new URL(req.url).searchParams.get("tipo");
  if (tipo !== "COMPRA" && tipo !== "REMESSA") return NextResponse.json({ erro: "Escolha compra ou remessa." }, { status: 400 });
  try {
    return NextResponse.json(await abrirAvulsa(guard.session.user.empresaId, tipo), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return falha(e); }
}

export async function POST(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const corpo = avulsaNfeSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: erroDaValidacao(corpo.error) }, { status: 400 });
  try {
    const { empresaId, id } = guard.session.user;
    return NextResponse.json({ nota: await emitirAvulsa(empresaId, id ?? null, corpo.data) }, { status: 201 });
  } catch (e) { return falha(e); }
}
