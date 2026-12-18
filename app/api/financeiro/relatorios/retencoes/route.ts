import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { nomeArquivoRetencoes, planilhaRetencoes } from "@/lib/financeiro/relatorio-retencoes";
import { relatorioRetencoesDaEmpresa } from "@/lib/financeiro/relatorio-retencoes-server";

/**
 * Exportar em Excel o relatório de retenções na fonte (lib/financeiro/relatorio-retencoes): as abas Notas (o formato do
 * Conta Azul), Por mês e Por cliente, com os mesmos filtros da tela. Permissão do Contas a receber; só a empresa de quem chama.
 * GET /api/financeiro/relatorios/retencoes?ano=AAAA&mes=1..12 (sem mês: o ano todo)
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const sp = new URL(req.url).searchParams;
  const r = await relatorioRetencoesDaEmpresa(guard.session.user.empresaId, { ano: sp.get("ano"), mes: sp.get("mes"), situacao: sp.get("situacao"), cliente: sp.get("cliente") });
  const corpo = gerarXlsx(planilhaRetencoes(r));
  return new NextResponse(new Uint8Array(corpo), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nomeArquivoRetencoes(r.ano, r.mes)}"`,
      "Cache-Control": "no-store",
    },
  });
}
