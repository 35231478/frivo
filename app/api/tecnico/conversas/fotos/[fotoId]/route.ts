import { NextRequest, NextResponse } from "next/server";
import { fotoDaMensagem } from "@/lib/execucao/comentarios";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { MSG_SEM_CONVERSA } from "@/lib/chat/regras";
import { tecnicoVeMensagem } from "@/lib/chat/pessoas-servidor";
import { guardaTecnico } from "@/lib/chat/rotas-server";
import { donosVisiveis } from "@/lib/chat/encarregado-servidor";

type Params = { params: Promise<{ fotoId: string }> };

/** GET /api/tecnico/conversas/fotos/[fotoId] — CHAT-1: a foto inteira de uma mensagem, só de OS do técnico. */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await guardaTecnico();
  if (g.resposta) return g.resposta;
  const { fotoId } = await params;
  const f = await fotoDaMensagem(g.empresaId, fotoId);
  if (!f || !(await tecnicoVeMensagem(g.empresaId, g.usuarioId, g.tecnicoId, f.comentarioId, (await donosVisiveis(g.empresaId, g.usuarioId, g.tecnicoId)).donos))) return NextResponse.json({ erro: MSG_SEM_CONVERSA }, { status: 404 });
  // Com chave, do armazenamento (a permissão já foi conferida acima); sem chave, do banco, como sempre
  return respostaDoArquivo(g.empresaId, { nome: "foto.jpg", conteudo: f.conteudo, chaveArquivo: f.chaveArquivo, tipo: f.tipo, tamanho: f.tamanho }, true);
}
