import { NextRequest, NextResponse } from "next/server";
import { gerarRelatorioMensalContrato } from "@/lib/contratos/relatorio-mensal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/**
 * GET ?mes=AAAA-MM — portal, rodada 3 (PR 3): o relatório mensal do contrato em PDF (gerado na hora), para o fiscal.
 * Só o contrato do cliente da sessão, com "Ver documentos" e o módulo Contratos ligado; o de outro cliente dá 404, o
 * mês fora da vigência (ou ainda por vir) dá 400. ?inline=1 abre no navegador; sem isso, baixa.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos("contratos");
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const r = await gerarRelatorioMensalContrato({ empresaId: g.empresaId, contratoId: id, clienteId: g.clienteId }, req.nextUrl.searchParams.get("mes"));
  if (!r.ok) {
    return r.motivo === "CONTRATO"
      ? NextResponse.json({ erro: "Contrato não encontrado." }, { status: 404 })
      : NextResponse.json({ erro: "Mês sem relatório neste contrato." }, { status: 400 });
  }
  return respostaPdfArquivo(r.arquivo, req.nextUrl.searchParams.get("inline") === "1");
}
