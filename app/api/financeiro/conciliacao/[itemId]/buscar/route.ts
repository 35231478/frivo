import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { buscarLancamentos } from "@/lib/financeiro/conciliacao-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET — Buscar lançamento (docs/fluxo-extrato/proposta.md, Parte 7): os lançamentos do Frivo que podem ser o par da
 * linha do banco, no período `de`–`ate` e com a pesquisa `q`. Só da empresa; Financeiro › Fluxo de caixa.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const sp = req.nextUrl.searchParams;
  const de = sp.get("de") ?? "", ate = sp.get("ate") ?? "";
  if (!DIA.test(de) || !DIA.test(ate) || de > ate) return NextResponse.json({ erro: "Período inválido. Confira o campo." }, { status: 400 });
  const { itemId } = await params;
  const r = await buscarLancamentos(g.session.user!.empresaId, itemId, { de, ate, q: (sp.get("q") ?? "").slice(0, 100) }, undefined, semFolhaPara(g.session.user!));
  if (!r) return NextResponse.json({ erro: "Lançamento do banco não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r);
}
