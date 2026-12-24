import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { rtEArtDoContrato } from "@/lib/pmoc-rt-art-do-contrato-server";

/**
 * O RT e a ART do contrato (?contratoId=), para o plano ligado a ele herdar no editor. Só leitura, para quem cria ou
 * edita PMOC (o módulo PMOC cobre /api/pmocs). Contrato de outra empresa: 404.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["pmoc", "criar"], ["pmoc", "editar"]]);
  if (guard.erro) return guard.resposta;
  const contratoId = req.nextUrl.searchParams.get("contratoId") ?? "";
  const r = contratoId ? await rtEArtDoContrato(guard.session.user!.empresaId, contratoId) : null;
  if (!r) return NextResponse.json({ erro: "Contrato não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(r);
}
