import { NextResponse, type NextRequest } from "next/server";
import { paramsComListas } from "@/lib/financeiro/dre-filtros";
import { TITULO_DRE } from "@/lib/financeiro/dre-exportar";
import { lancamentosDaCelulaDre } from "@/lib/financeiro/dre-relatorio-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { tabelaDoValor } from "@/lib/relatorios/lancamentos-valor";
import { exportarTabela, quemAbreRelatorio } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Os lançamentos que formam um valor da DRE Gerencial ou da Visão de caixa: os parâmetros da tela, a linha e o período
 * (o primeiro dia da coluna, ou "total"). Com `formato`, exporta a lista.
 * GET /api/financeiro/relatorios/dre/lancamentos?base=…&linha=CUSTOS&periodo=2026-01-01
 */
export async function GET(req: NextRequest) {
  const { u, recusa } = await quemAbreRelatorio();
  if (recusa) return recusa;
  const q = new URL(req.url).searchParams;
  const agora = new Date(), base = q.get("base") === "caixa" ? "caixa" : "competencia";
  const celula = { linha: q.get("linha") ?? "", periodo: q.get("periodo") ?? "total" };
  const l = await lancamentosDaCelulaDre(u.empresaId, base, paramsComListas(q), celula, { semFolha: semFolhaPara(u) }, agora);
  if (!l) return NextResponse.json({ erro: "Este valor não está mais no relatório. Atualize a página." }, { status: 404 });
  if (!q.get("formato")) return NextResponse.json(l);
  return exportarTabela(formatoTabelaDaUrl(q.get("formato")), tabelaDoValor(l, TITULO_DRE[base], `lancamentos-${base === "caixa" ? "visao-de-caixa" : "dre"}`), u, agora);
}
