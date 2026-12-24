import { NextRequest, NextResponse } from "next/server";
import { gerarRelatorioMensalContrato } from "@/lib/contratos/relatorio-mensal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { prisma } from "@/lib/prisma";
import { escopoDoContrato } from "@/lib/portal/escopo-local";

/**
 * GET ?mes=AAAA-MM — portal, rodada 3 (PR 3): o relatório mensal do contrato em PDF (gerado na hora), para o fiscal.
 * Só o contrato do cliente da sessão, com "Ver documentos" e o módulo Contratos ligado; o de outro cliente dá 404, o
 * mês fora da vigência (ou ainda por vir) dá 400. ?inline=1 abre no navegador; sem isso, baixa.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos("contratos");
  if (g.resposta) return g.resposta;
  const { id } = await params;
  // Decisão 7 do #607: o Usuário de local não abre o relatório do contrato que cobre outro local (404, como o de outro cliente)
  if (g.locais && !(await prisma.contrato.findFirst({ where: { id, empresaId: g.empresaId, clienteId: g.clienteId, ...escopoDoContrato(g.contato) }, select: { id: true } }))) {
    return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });
  }
  const r = await gerarRelatorioMensalContrato({ empresaId: g.empresaId, contratoId: id, clienteId: g.clienteId }, req.nextUrl.searchParams.get("mes"));
  if (!r.ok) {
    return r.motivo === "CONTRATO"
      ? NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 })
      : NextResponse.json({ erro: "Mês sem relatório neste contrato." }, { status: 400 });
  }
  return respostaPdfArquivo(r.arquivo, req.nextUrl.searchParams.get("inline") === "1");
}
