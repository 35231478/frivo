import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { MSG_LAUDO_NAO_ENCONTRADO } from "@/lib/pmoc-laudos";
import { arquivoDoLaudo } from "@/lib/pmoc-laudos-server";

type Params = { params: Promise<{ laudoId: string }> };

/** GET — PMOC PR C (C3): o arquivo do laudo (?inline=1 abre no navegador). Pede PMOC › Visualizar; só desta empresa. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { laudoId } = await params;
  const l = await arquivoDoLaudo(empresaId, laudoId);
  if (!l) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return respostaDoArquivo(empresaId, l, req.nextUrl.searchParams.get("inline") === "1");
}
