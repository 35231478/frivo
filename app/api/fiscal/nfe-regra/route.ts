import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { conferirRegra } from "@/lib/nfe/fiscal-produto-server";

/**
 * NF-e de produto (PR1): "Conferir regra" — qual regra fiscal vale para um produto numa natureza, dentro ou fora do
 * estado, e o que a nota leva (CFOP, CSOSN, PIS, COFINS, IBS/CBS). Só leitura, só a empresa da sessão, com a
 * permissão da tela (Financeiro › Fiscal).
 *
 *   GET /api/fiscal/nfe-regra?produtoId=…&naturezaId=…&destino=dentro|fora
 */
export async function GET(req: Request) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const sp = new URL(req.url).searchParams;
  const produtoId = sp.get("produtoId")?.trim();
  const naturezaId = sp.get("naturezaId")?.trim();
  if (!produtoId || !naturezaId) return NextResponse.json({ erro: "Escolha o produto e a natureza." }, { status: 400 });
  const r = await conferirRegra(guard.session.user!.empresaId, produtoId, naturezaId, sp.get("destino") !== "fora");
  if (!r.ok) return NextResponse.json({ erro: r.erro, corrigir: r.corrigir, produtoNome: r.produtoNome }, { status: r.status });
  return NextResponse.json({ produto: r.produto, natureza: r.natureza, tributacao: r.tributacao });
}
