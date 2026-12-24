import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { respostaFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";
import { exigirOcorrencias } from "@/lib/ocorrencias/api-server";
import { detalheOcorrencia } from "@/lib/ocorrencias/servidor";

type Params = { params: Promise<{ id: string; fotoId: string }> };

/**
 * A34 — a imagem de uma foto do problema, para quem trata a ocorrência (sem precisar ver OS ou equipamentos): só as
 * fotos que a gaveta da ocorrência mostra. `?tam=mini`: a miniatura.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const g = await exigirOcorrencias();
  if (g.erro) return g.resposta;
  const { id, fotoId } = await params;
  const d = await detalheOcorrencia(g.ator.empresaId, id, g.ator.tipos);
  if (!d?.fotos.some((f) => f.id === fotoId)) return NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  const foto = await prisma.fotoAtendimento.findFirst({ where: { id: fotoId, empresaId: g.ator.empresaId }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
  if (!foto) return NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  return respostaFotoAtendimento(g.ator.empresaId, foto, { miniatura: req.nextUrl.searchParams.get("tam") === "mini" });
}
