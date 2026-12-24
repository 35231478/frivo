import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDoEmpenho } from "@/lib/contratos/empenhos-server";

/** GET — a nota de empenho (`?inline=1` abre no navegador). Contratos › Visualizar; só desta empresa. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; empenhoId: string }> }) {
  const guard = await exigirPermissao("contratos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, empenhoId } = await params;
  const l = await arquivoDoEmpenho(empresaId, id, empenhoId);
  if (!l) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  return respostaDoArquivo(empresaId, l, req.nextUrl.searchParams.get("inline") === "1");
}
