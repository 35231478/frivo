import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { recalcularMaoDeObra } from "@/lib/projetos/apontamentos-server";
import { podeRecalcularMaoDeObra } from "@/lib/projetos/custo-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST — congela com o custo de hoje o custo por hora das atividades concluídas da obra que ainda não têm o custo
 * congelado (as anteriores à regra), com a trilha da obra. A já congelada não muda.
 * Pede Projetos › Editar, Projetos › Ver custo e margem e Financeiro › Custo de pessoal (o administrador sempre).
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!podeRecalcularMaoDeObra(u)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(u.empresaId, "projetos");
  if (semModulo) return semModulo;
  // Recalcular puxa o custo de hoje do Custo de pessoal: com ele desligado, a mão de obra congelada fica como está
  const semFolha = await exigirModuloNaApi(u.empresaId, "folha");
  if (semFolha) return semFolha;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await recalcularMaoDeObra(u.empresaId, id, quemDa(guard.session))));
}
