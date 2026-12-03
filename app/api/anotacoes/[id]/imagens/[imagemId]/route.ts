import { NextRequest, NextResponse } from "next/server";
import { guardaDoDono } from "@/lib/anotacoes/guarda";
import { MSG_IMAGEM_NAO_ENCONTRADA, imagemParaServir, removerImagem } from "@/lib/anotacoes/imagens-servidor";
import { CACHE_MINIATURA_SEGUNDOS, respostaDoArquivo } from "@/lib/arquivos/servidor";

type Params = { params: Promise<{ id: string; imagemId: string }> };

/**
 * A imagem anexada, servida por rota própria (a listagem nunca a trafega). Do banco ou do armazenamento privado, por
 * `respostaDoArquivo` (tipo pelos bytes, nosniff, sandbox; chave de outra empresa → 404). A chave é nova a cada
 * arquivo, então a imagem nunca muda: cache privado longo quando vem do armazenamento.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const g = await guardaDoDono();
  if (g.erro) return g.resposta;
  const { id, imagemId } = await params;
  const imagem = await imagemParaServir(g.quem, id, imagemId);
  if (!imagem) return NextResponse.json({ erro: MSG_IMAGEM_NAO_ENCONTRADA }, { status: 404 });
  return respostaDoArquivo(g.quem.empresaId, imagem, true, { cacheSegundos: CACHE_MINIATURA_SEGUNDOS });
}

/** Tira a imagem da anotação (a linha sai; o arquivo no armazenamento fica — regra da Fase 1 de lib/arquivos). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const g = await guardaDoDono();
  if (g.erro) return g.resposta;
  const { id, imagemId } = await params;
  if (!(await removerImagem(g.quem, id, imagemId))) return NextResponse.json({ erro: MSG_IMAGEM_NAO_ENCONTRADA }, { status: 404 });
  return NextResponse.json({ ok: true });
}
