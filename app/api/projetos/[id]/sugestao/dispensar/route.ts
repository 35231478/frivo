import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { dispensarSugestao } from "@/lib/projetos/sugestao-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST — "Agora não" na sugestão de contrato ou PMOC: esconde o cartão desta obra (até entrar equipamento novo), com a
 * trilha. Nada é criado. Pede Projetos › Editar.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await dispensarSugestao(guard.session.user!.empresaId, id, quemDa(guard.session))));
}
