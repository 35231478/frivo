import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string; comentarioId: string }> };

/**
 * CE-12: exclui o comentário da equipe da conversa com o cliente (some da OS e do portal; o e-mail já enviado não
 * volta). A resposta do cliente não se exclui. O texto excluído fica no histórico da OS. Os arquivos ficam guardados.
 */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id, comentarioId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { empresaId, id: usuarioId } = guard.session.user;
  const c = await prisma.osComentarioExterno.findFirst({ where: { id: comentarioId, ordemServicoId: id, empresaId }, select: { id: true, doCliente: true, texto: true, autorNome: true } });
  if (!c) return NextResponse.json({ erro: "Comentário não encontrado. Atualize a página." }, { status: 404 });
  if (c.doCliente) return NextResponse.json({ erro: "A resposta do cliente não se exclui." }, { status: 409 });
  await prisma.$transaction([
    prisma.osComentarioExterno.delete({ where: { id: c.id } }),
    prisma.osHistorico.create({ data: { ordemServicoId: id, usuarioId, acao: "Comentário externo excluído", detalhes: `De ${c.autorNome}: ${c.texto.slice(0, 200) || "só anexo"}` } }),
  ]);
  return NextResponse.json({ ok: true });
}
