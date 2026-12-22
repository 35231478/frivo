import { corpoDoArquivo } from "@/lib/pdf/fluxo";
import { NextRequest, NextResponse } from "next/server";
import { montarLote } from "@/lib/nfse/lote-server";
import { guardaDoLote, respostaDoErro } from "@/lib/nfse/lote-rota";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

export const maxDuration = 300;

/**
 * Frente F, item 2: GET ?mes=AAAA-MM (ou de/ate, os parâmetros de período da tela) = o zip das NFS-e de produção
 * autorizadas e canceladas do período: PDF/, XML/ e resumo.csv (lib/nfse/lote-server). Empresa da sessão.
 */
export async function GET(req: NextRequest) {
  const guard = await guardaDoLote();
  if (guard.erro) return guard.resposta;
  try {
    const lote = await montarLote(guard.session.user!.empresaId, Object.fromEntries(req.nextUrl.searchParams));
    await registrarExportacao(guard.session.user!, "Notas de serviço (PDF e XML)", { linhas: lote.totais.notas, formato: "zip" });
    return new NextResponse(corpoDoArquivo(lote.zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${lote.nome}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Notas": String(lote.totais.notas),
        "X-Arquivos-Faltando": String(lote.faltas.length),
      },
    });
  } catch (e) {
    return respostaDoErro(e);
  }
}
