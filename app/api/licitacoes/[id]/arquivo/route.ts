import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDaLicitacao } from "@/lib/licitacoes/servidor";

type Params = { params: Promise<{ id: string }> };

/** GET — o PDF do edital (`?inline=1` abre no navegador). Licitações › Visualizar; só desta empresa. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const l = await arquivoDaLicitacao(empresaId, id);
  if (!l) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  return respostaDoArquivo(empresaId, l, req.nextUrl.searchParams.get("inline") === "1");
}
