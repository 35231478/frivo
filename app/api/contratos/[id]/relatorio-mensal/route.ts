import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ERRO_SEM_RELATORIO, gerarRelatorioMensalContrato } from "@/lib/contratos/relatorio-mensal-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/**
 * GET ?mes=AAAA-MM&local=<id> — o relatório mensal do contrato em PDF, o mesmo que o cliente baixa no portal: o contrato
 * inteiro (com o resumo por local) ou um local só. Contratos › Visualizar. Gerado na hora: não grava nada.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params, q = req.nextUrl.searchParams;
  const r = await gerarRelatorioMensalContrato({ empresaId: guard.session.user!.empresaId, contratoId: id, localId: q.get("local") }, q.get("mes"));
  if (!r.ok) return NextResponse.json({ erro: ERRO_SEM_RELATORIO[r.motivo].erro }, { status: ERRO_SEM_RELATORIO[r.motivo].status });
  return respostaPdfArquivo(r.arquivo, q.get("inline") === "1");
}
