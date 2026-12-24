import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";
import { pode, type Permissoes } from "@/lib/permissoes";

/** Apaga uma impressão guardada: quem guardou ou quem gerencia o cadastro de produtos. Os produtos não mudam. */
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirCadastro(CADASTROS.produtos, "listar");
  if ("resposta" in g) return g.resposta;
  const u = g.sessao.user;
  const { id } = await params;
  const item = await prisma.etiquetaImpressao.findFirst({ where: { id, empresaId: u.empresaId }, select: { criadoPorId: true } });
  if (!item) return NextResponse.json({ erro: "Impressão não encontrada. Atualize a página." }, { status: 404 });
  if (item.criadoPorId !== u.id && !pode(u.permissoes as Permissoes, "configuracoes", "gerenciar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  await prisma.etiquetaImpressao.deleteMany({ where: { id, empresaId: u.empresaId } });
  return NextResponse.json({ ok: true });
}
