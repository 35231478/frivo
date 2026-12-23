import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { arquivoDoDocumento } from "@/lib/importacoes/servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/contas-pagar/importacoes/[id]/arquivo — o arquivo do documento da fila: PDF e imagem abrem na tela (o centro
 * da fila); `?baixar=1` e o XML sempre como download. Financeiro › visualizar; documento de outra empresa ou de folha sem a
 * permissão Folha: 404.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const d = await arquivoDoDocumento(empresaId, id, semFolhaPara(guard.session.user!));
  if (!d) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const inline = req.nextUrl.searchParams.get("baixar") !== "1" && d.tipo !== "application/xml";
  return respostaDoArquivo(empresaId, d, inline);
}
