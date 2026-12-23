import type { NextRequest } from "next/server";
import { paramsComListas } from "@/lib/financeiro/dre-filtros";
import { tabelaDoRelatorioDre } from "@/lib/financeiro/dre-exportar";
import { relatorioDreDaEmpresa } from "@/lib/financeiro/dre-relatorio-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { exportarTabela, quemAbreRelatorio } from "@/lib/relatorios/rota";
import { formatoTabelaDaUrl } from "@/lib/relatorios/tabela";

/**
 * Exportar da DRE Gerencial e da Visão de caixa, com o ano, a periodicidade e os filtros da tela.
 * GET /api/financeiro/relatorios/dre?base=competencia|caixa&formato=pdf|xlsx|csv&ano=2026&periodicidade=…&filtro=…&grupo=…&centro=…&pessoa=…
 */
export async function GET(req: NextRequest) {
  const { u, recusa } = await quemAbreRelatorio();
  if (recusa) return recusa;
  const q = new URL(req.url).searchParams;
  const agora = new Date();
  const r = await relatorioDreDaEmpresa(u.empresaId, q.get("base") === "caixa" ? "caixa" : "competencia", paramsComListas(q), { semFolha: semFolhaPara(u) }, agora);
  return exportarTabela(formatoTabelaDaUrl(q.get("formato")), tabelaDoRelatorioDre(r), u, agora);
}
