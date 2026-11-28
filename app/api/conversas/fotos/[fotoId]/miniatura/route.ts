import { NextRequest, NextResponse } from "next/server";
import { miniaturaDaMensagem } from "@/lib/execucao/comentarios";
import { CACHE_MINIATURA_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { MSG_SEM_CONVERSA } from "@/lib/chat/regras";
import { guardaEscritorio } from "@/lib/chat/rotas-server";
import { escritorioVeMensagem } from "@/lib/chat/pessoas-servidor";

type Params = { params: Promise<{ fotoId: string }> };

/**
 * GET /api/conversas/fotos/[fotoId]/miniatura — ARQUIVOS FORA DO BANCO: a miniatura da foto de uma mensagem, para quem
 * vê a conversa no ESCRITÓRIO (a mesma checagem de ampliar). Do armazenamento quando tem cópia lá; senão, a do banco.
 * Nunca muda (cada foto tem a sua): cache longo e PRIVADO (só o navegador de quem pôde ver). O app do técnico não usa
 * esta rota: ele guarda a miniatura embutida na conversa offline.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const g = await guardaEscritorio("visualizar", [["ordens", "visualizar"], ["conversas", "visualizar"]]);
  if (g.resposta) return g.resposta;
  const { fotoId } = await params;
  const f = await miniaturaDaMensagem(g.quem.empresaId, fotoId);
  if (!f || !(await escritorioVeMensagem(g.quem, f.comentarioId))) return NextResponse.json({ erro: MSG_SEM_CONVERSA }, { status: 404 });
  const doBanco = () => respostaDoArquivo(g.quem.empresaId, { nome: "miniatura.jpg", conteudo: f.miniatura }, true);
  // A cópia de fora; se o armazenamento falhar agora, a do banco (a miniatura fica nos dois: nunca fica sem)
  let r = f.chaveMiniatura ? await respostaDoArquivo(g.quem.empresaId, { nome: "miniatura.jpg", conteudo: "", chaveArquivo: f.chaveMiniatura, tipo: null }, true) : await doBanco();
  if (!r.ok && f.chaveMiniatura && f.miniatura) r = await doBanco();
  // Nunca muda (a chave e o id são de uma foto só): cache longo e privado
  if (r.ok) r.headers.set("Cache-Control", `private, max-age=${CACHE_MINIATURA_SEGUNDOS}, immutable`);
  return r;
}
