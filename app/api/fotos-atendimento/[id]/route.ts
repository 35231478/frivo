import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { respostaFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";

type Params = { params: Promise<{ id: string }> };

/**
 * A imagem de uma foto de atendimento (execução da OS e histórico do equipamento), da empresa da sessão. No banco ou
 * no armazenamento de arquivos (R1). `?tam=mini`: a miniatura (~320 px), para as grades.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "visualizar"], ["equipamentos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const foto = await prisma.fotoAtendimento.findFirst({ where: { id, empresaId }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
  if (!foto) return NextResponse.json({ erro: "Foto não encontrada" }, { status: 404 });
  return respostaFotoAtendimento(empresaId, foto, { miniatura: req?.nextUrl?.searchParams.get("tam") === "mini" });
}
