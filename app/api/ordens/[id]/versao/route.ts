import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { versaoDaOs } from "@/lib/os/versao-server";

/** OS ABERTA — "mudou alguma coisa nesta OS?" (lib/os/versao-server). Empresa da sessão e "Ver só os próprios", como a página */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const versao = (await noEscopo(u, "ordem", id)) ? await versaoDaOs(u.empresaId, id) : null;
  if (!versao) return NextResponse.json({ erro: "OS não encontrada." }, { status: 404 });
  return NextResponse.json({ versao }, { headers: { "Cache-Control": "private, no-store" } });
}
