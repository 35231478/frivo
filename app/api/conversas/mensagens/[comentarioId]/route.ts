import { NextResponse } from "next/server";
import { apagarMensagem } from "@/lib/execucao/comentarios";
import { guardaEscritorio } from "@/lib/chat/rotas-server";

type Params = { params: Promise<{ comentarioId: string }> };

/** DELETE /api/conversas/mensagens/[comentarioId] — o autor (escritório) apaga a própria mensagem em até 15 minutos. */
export async function DELETE(_: Request, { params }: Params) {
  const g = await guardaEscritorio("visualizar", [["ordens", "editar"], ["conversas", "enviar"]]);
  if (g.resposta) return g.resposta;
  const r = await apagarMensagem({ empresaId: g.quem.empresaId, usuarioId: g.quem.id, comentarioId: (await params).comentarioId, doApp: false });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ mensagem: r.dados.comentario });
}
