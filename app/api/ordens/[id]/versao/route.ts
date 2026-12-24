import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { versaoDaOs } from "@/lib/os/versao-server";

/** OS ABERTA — "mudou alguma coisa nesta OS?" (lib/os/versao-server). Empresa da sessão e "Ver só os próprios", como a página */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const versao = await versaoDaOs(guard.session.user!.empresaId, id);
  if (!versao) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ versao }, { headers: { "Cache-Control": "private, no-store" } });
}
