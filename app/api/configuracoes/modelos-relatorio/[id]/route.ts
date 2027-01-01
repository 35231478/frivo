import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { salvarModelo } from "@/lib/relatorio-os/modelos-empresa-server";

type Params = { params: Promise<{ id: string }> };

/** Mudar um modelo vale para os próximos relatórios: o emitido guarda o modelo com que saiu (lib/relatorio-os/modelo-server) */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const r = await salvarModelo(guard.session.user!.empresaId, (await params).id, await req.json().catch(() => null));
  return "erro" in r ? NextResponse.json({ erro: r.erro, campo: r.campo }, { status: r.status }) : NextResponse.json(r);
}

/** O cliente e o tipo de OS que usavam o modelo ficam sem escolha (a chave estrangeira limpa o vínculo) */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { count } = await prisma.relatorioModelo.deleteMany({ where: { id: (await params).id, empresaId: guard.session.user!.empresaId } });
  if (!count) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
