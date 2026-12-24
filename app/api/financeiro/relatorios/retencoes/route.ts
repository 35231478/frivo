import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { nomeArquivoRetencoes, planilhaRetencoes, tabelaRetencoes } from "@/lib/financeiro/relatorio-retencoes";
import { relatorioRetencoesDaEmpresa } from "@/lib/financeiro/relatorio-retencoes-server";
import { exportarTabela } from "@/lib/relatorios/rota";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoArquivo } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * Exportar em Excel (sem `formato`), PDF ou CSV o relatório de retenções na fonte (lib/financeiro/relatorio-retencoes): as abas Notas (o formato do
 * Conta Azul), Por mês e Por cliente, com os mesmos filtros da tela. Permissão do Contas a receber; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/retencoes?ano=AAAA&mes=1..12 (sem mês: o ano todo)
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const sp = new URL(req.url).searchParams;
  const r = await relatorioRetencoesDaEmpresa(guard.session.user.empresaId, Object.fromEntries(sp));
  const formato = sp.get("formato");
  if (formato === "pdf" || formato === "csv") return exportarTabela(formato, tabelaRetencoes(r), guard.session.user, new Date());
  const corpo = gerarXlsx(planilhaRetencoes(r));
  await registrarExportacao(guard.session.user, "Relatório de retenções na fonte", { formato: "xlsx", filtro: r.mes ? `${String(r.mes).padStart(2, "0")}/${r.ano}` : String(r.ano) });
  return new NextResponse(corpoDoArquivo(new Uint8Array(corpo)), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nomeArquivoRetencoes(r.ano, r.mes)}"`,
      "Cache-Control": "no-store",
    },
  });
}
