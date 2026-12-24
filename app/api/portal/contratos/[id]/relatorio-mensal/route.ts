import { NextRequest, NextResponse } from "next/server";
import { ERRO_SEM_RELATORIO, gerarRelatorioMensalContrato } from "@/lib/contratos/relatorio-mensal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { prisma } from "@/lib/prisma";
import { escopoDoRelatorioDoContrato } from "@/lib/portal/escopo-local";

/**
 * GET ?mes=AAAA-MM — portal, rodada 3 (PR 3): o relatório mensal do contrato em PDF (gerado na hora), para o fiscal.
 * Só o contrato do cliente da sessão, com "Ver documentos" e o módulo Contratos ligado; o de outro cliente dá 404, o
 * mês fora da vigência (ou ainda por vir) dá 400. ?local=<id> traz só um local do contrato: o Usuário de local só abre o
 * dele. ?inline=1 abre no navegador; sem isso, baixa.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos("contratos");
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const localId = req.nextUrl.searchParams.get("local");
  // O Usuário de local, no contrato que cobre outro local, só abre o relatório do local dele: o inteiro (com o resumo dos
  // outros) e o de outro local são 404, como o contrato de outro cliente
  if (g.locais && !(await prisma.contrato.findFirst({ where: { id, empresaId: g.empresaId, clienteId: g.clienteId, ...escopoDoRelatorioDoContrato(g.contato, localId) }, select: { id: true } }))) {
    return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });
  }
  const r = await gerarRelatorioMensalContrato({ empresaId: g.empresaId, contratoId: id, clienteId: g.clienteId, localId }, req.nextUrl.searchParams.get("mes"));
  if (!r.ok) return NextResponse.json({ erro: ERRO_SEM_RELATORIO[r.motivo].erro }, { status: ERRO_SEM_RELATORIO[r.motivo].status });
  return respostaPdfArquivo(r.arquivo, req.nextUrl.searchParams.get("inline") === "1");
}
