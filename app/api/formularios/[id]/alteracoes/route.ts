import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";

type Params = { params: Promise<{ id: string }> };

/** Histórico de alterações do formulário (padrão do Field): as mais recentes primeiro */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const form = await prisma.formularioTemplate.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!form) return NextResponse.json({ erro: "Formulário não encontrado. Atualize a página." }, { status: 404 });

  const linhas = await prisma.formularioHistorico.findMany({
    where: { empresaId, formularioId: id },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    take: 300,
    select: { id: true, acao: true, descricao: true, antes: true, depois: true, criadoEm: true, usuario: { select: { nome: true } } },
  });
  return NextResponse.json(linhas.map(({ usuario, ...l }) => ({ ...l, autor: usuario?.nome ?? null })));
}
