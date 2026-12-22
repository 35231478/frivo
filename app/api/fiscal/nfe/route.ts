import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { entradaNfeSchema, erroDaValidacao } from "@/lib/nfe/entrada-nfe";
import { emitirNfeProduto, ErroNfe, notasDaOrigem } from "@/lib/nfe/emissao-nfe-server";

/**
 * NF-e de produto (PR3), só o sandbox do PlugNotas. Financeiro › Emitir NF-e; sempre a empresa da sessão.
 *
 *   GET  /api/fiscal/nfe?origem=RECEITA|ORCAMENTO&id=…   as notas da origem (a última primeiro)
 *   POST /api/fiscal/nfe { origem, naturezaId?, serieId?, linhas?, valorFrete?, valorDesconto?, transporte?, informacoesComplementares? }
 *        emite uma nota: 422 com `pendencias` quando falta algo; 409 quando a origem já tem nota em transmissão ou emitida
 */
export async function GET(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const sp = new URL(req.url).searchParams;
  const tipo = sp.get("origem");
  const id = sp.get("id")?.trim();
  if ((tipo !== "RECEITA" && tipo !== "ORCAMENTO") || !id) return NextResponse.json({ erro: "Informe a origem da nota." }, { status: 400 });
  return NextResponse.json({ notas: await notasDaOrigem(guard.session.user!.empresaId, { tipo, id }) });
}

export async function POST(req: Request) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const parsed = entradaNfeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: erroDaValidacao(parsed.error) }, { status: 400 });
  const user = guard.session.user!;
  try {
    return NextResponse.json({ nota: await emitirNfeProduto(user.empresaId, user.id ?? null, parsed.data) }, { status: 201 });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
    throw e;
  }
}
