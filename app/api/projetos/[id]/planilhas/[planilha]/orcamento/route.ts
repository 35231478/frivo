import { NextRequest, NextResponse } from "next/server";
import { itensDoOrcamento } from "@/lib/projetos/planilha-orcamento-server";
import { SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { exigirPlanilha } from "@/lib/projetos/rotas-planilha";

/**
 * GET — os itens do orçamento de origem, em capítulos, para a prévia do "Trazer do orçamento". Não grava: a tela põe o
 * escolhido na grade e a pessoa salva. Projetos › Editar (e Orçamentos › Visualizar; a de custo, Ver custo e margem).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; planilha: string }> }) {
  const { id, planilha: p } = await params;
  const guard = await exigirPlanilha(p, "editar");
  if (guard.erro) return guard.resposta;
  return tratar(async () => NextResponse.json(await itensDoOrcamento(guard.session.user!, id, guard.planilha), { headers: SEM_CACHE }));
}
