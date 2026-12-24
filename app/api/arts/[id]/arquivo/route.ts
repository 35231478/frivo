import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDaArt } from "@/lib/arts/art-server";

type Params = { params: Promise<{ id: string }> };

/** GET — o arquivo da ART (`?item=<id>`: o do item da múltipla; `?inline=1` abre no navegador). Clientes › Visualizar; só desta empresa. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const l = await arquivoDaArt(empresaId, id, req.nextUrl.searchParams.get("item"));
  if (!l) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  return respostaDoArquivo(empresaId, l, req.nextUrl.searchParams.get("inline") === "1");
}
