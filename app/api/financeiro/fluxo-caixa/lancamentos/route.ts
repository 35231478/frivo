import { NextResponse, type NextRequest } from "next/server";
import { paramsDe } from "@/lib/listagem";
import { lancamentosDaCelulaMensal } from "@/lib/financeiro/lancamentos-fluxo-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { tabelaDoValor } from "@/lib/relatorios/lancamentos-valor";
import { exportarTabela, quemAbreRelatorio } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Os lançamentos que formam um valor do Fluxo de caixa mensal. Com `formato`, exporta a lista.
 * GET /api/financeiro/fluxo-caixa/lancamentos?ano=2026&mes=2026-03&lado=realizado&tipo=pagamentos&categoria=…&grupo=…&contas=…&centro=…
 */
export async function GET(req: NextRequest) {
  const { u, recusa } = await quemAbreRelatorio();
  if (recusa) return recusa;
  const q = new URL(req.url).searchParams, agora = new Date();
  const l = await lancamentosDaCelulaMensal(u.empresaId, paramsDe(q), { semFolha: semFolhaPara(u) }, agora);
  if (!l) return NextResponse.json({ erro: "Este valor não está mais no relatório. Atualize a página." }, { status: 404 });
  if (!q.get("formato")) return NextResponse.json(l);
  return exportarTabela(formatoTabelaDaUrl(q.get("formato")), tabelaDoValor(l, "Fluxo de caixa mensal", "lancamentos-fluxo-de-caixa"), u, agora);
}
