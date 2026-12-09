import { NextRequest, NextResponse } from "next/server";
import { fotoDaMensagem } from "@/lib/execucao/comentarios";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { MSG_SEM_CONVERSA } from "@/lib/chat/regras";
import { guardaEscritorio } from "@/lib/chat/rotas-server";
import { escritorioVeMensagem } from "@/lib/chat/pessoas-servidor";

type Params = { params: Promise<{ fotoId: string }> };

/** GET /api/conversas/fotos/[fotoId] — CHAT-1: a foto inteira de uma mensagem (ampliar), para quem vê a conversa. */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await guardaEscritorio("visualizar", [["ordens", "visualizar"], ["conversas", "visualizar"]]);
  if (g.resposta) return g.resposta;
  const { fotoId } = await params;
  const f = await fotoDaMensagem(g.quem.empresaId, fotoId);
  if (!f || !(await escritorioVeMensagem(g.quem, f.comentarioId))) return NextResponse.json({ erro: MSG_SEM_CONVERSA }, { status: 404 });
  // Com chave, do armazenamento (a permissão já foi conferida acima); sem chave, do banco, como sempre. A foto de uma
  // mensagem nunca muda: o navegador guarda (cache privado), e ampliar de novo não relê o banco
  return respostaDoArquivo(g.quem.empresaId, { nome: "foto.jpg", conteudo: f.conteudo, chaveArquivo: f.chaveArquivo, tipo: f.tipo, tamanho: f.tamanho }, true,
    { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
}
