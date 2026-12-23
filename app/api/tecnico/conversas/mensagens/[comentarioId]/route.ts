import { NextResponse } from "next/server";
import { apagarMensagem } from "@/lib/execucao/comentarios";
import { guardaTecnico } from "@/lib/chat/rotas-server";

type Params = { params: Promise<{ comentarioId: string }> };

/** DELETE /api/tecnico/conversas/mensagens/[comentarioId] — o técnico apaga a própria mensagem em até 15 minutos. */
export async function DELETE(_: Request, { params }: Params) {
  const g = await guardaTecnico();
  if (g.resposta) return g.resposta;
  const r = await apagarMensagem({ empresaId: g.empresaId, usuarioId: g.usuarioId, comentarioId: (await params).comentarioId, doApp: true });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ mensagem: r.dados.comentario });
}
