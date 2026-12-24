import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { sobrasSchema } from "@/lib/projetos/materiais";
import { devolverSobras } from "@/lib/projetos/materiais-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST { materiais } — devolve ao estoque as sobras escolhidas das OS da obra (a devolução da OS), com a trilha da obra.
 * Pede Estoque › Separar material e Projetos › Visualizar, com o Estoque ligado.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("estoque", "separar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes as Permissoes, "projetos", "visualizar", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = sobrasSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await devolverSobras(u.empresaId, id, quemDa(guard.session), parsed.data.materiais)));
}
