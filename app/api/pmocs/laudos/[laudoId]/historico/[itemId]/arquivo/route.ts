import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDaTrilha } from "@/lib/pmoc-laudos-server";

type Params = { params: Promise<{ laudoId: string; itemId: string }> };

/**
 * GET — decisão A (depois do PR C): o arquivo ANTIGO do laudo, o que saiu numa troca, pela linha da trilha
 * (?inline=1 abre no navegador). Pede PMOC › Visualizar (a mesma de ver o laudo); só desta empresa.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { laudoId, itemId } = await params;
  const a = await arquivoDaTrilha(empresaId, laudoId, itemId);
  if (!a) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  return respostaDoArquivo(empresaId, a, req.nextUrl.searchParams.get("inline") === "1");
}
