import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { novoLinkTermo } from "@/lib/projetos/entrega-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** PUT { novoLink: true } — gera novo link do termo de entrega (o anterior deixa de abrir), com a trilha. Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const corpo = await req.json().catch(() => ({}));
  if (corpo?.novoLink !== true) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params;
  return tratar(async () => NextResponse.json(await novoLinkTermo(guard.session.user!.empresaId, id, quemDa(guard.session))));
}
