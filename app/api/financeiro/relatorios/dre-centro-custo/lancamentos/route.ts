import { NextResponse, type NextRequest } from "next/server";
import { tituloDreCentros } from "@/lib/financeiro/dre-centros";
import { lancamentosDoValorCentros } from "@/lib/financeiro/dre-centros-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { tabelaDoValor } from "@/lib/relatorios/lancamentos-valor";
import { exportarTabela, quemAbreRelatorio } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/**
 * Os lançamentos que formam um valor da DRE ou da Visão de caixa por centro de custo: os parâmetros da tela, a linha e o
 * centro (o id, "sem-centro" ou "total"). Com `formato`, exporta a lista. A permissão é a da tela.
 * GET /api/financeiro/relatorios/dre-centro-custo/lancamentos?mes=2026-03&linha=CUSTOS&centro=total
 */
export async function GET(req: NextRequest) {
  const { u, recusa } = await quemAbreRelatorio();
  if (recusa) return recusa;
  const q = new URL(req.url).searchParams, agora = new Date();
  const l = await lancamentosDoValorCentros(u.empresaId, Object.fromEntries(q), { linha: q.get("linha") ?? "", centro: q.get("centro") ?? "total" }, agora, undefined, { semFolha: semFolhaPara(u) });
  if (!l) return NextResponse.json({ erro: "Este valor não está mais no relatório. Atualize a página." }, { status: 404 });
  const { base, ...dados } = l;
  if (!q.get("formato")) return NextResponse.json(dados);
  return exportarTabela(formatoTabelaDaUrl(q.get("formato")), tabelaDoValor(dados, tituloDreCentros(base), `lancamentos-${base === "caixa" ? "visao-de-caixa" : "dre"}-centro-de-custo`), u, agora);
}
