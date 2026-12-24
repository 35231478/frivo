import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { planilhaGradeSchema } from "@/lib/projetos/planilha";
import { carregarPlanilha, obrasComPlanilha, salvarPlanilha } from "@/lib/projetos/planilha-server";
import { orcamentoDaObra } from "@/lib/projetos/planilha-orcamento-server";
import { quemDa, SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { exigirPlanilha } from "@/lib/projetos/rotas-planilha";

type Params = { params: Promise<{ id: string; planilha: string }> };

/** GET — a planilha (capítulos, itens, subtotais, total, versão) e o orçamento de origem, se a pessoa o vê; `?origens=1` lista as obras de onde copiar. */
export async function GET(req: NextRequest, { params }: Params) {
  const { id, planilha: p } = await params;
  const guard = await exigirPlanilha(p, "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  if (req.nextUrl.searchParams.get("origens") === "1") return NextResponse.json({ obras: await obrasComPlanilha(empresaId, id, guard.planilha) }, { headers: SEM_CACHE });
  return tratar(async () => {
    const [planilha, orcamento] = await Promise.all([carregarPlanilha(empresaId, id, guard.planilha), orcamentoDaObra(guard.session.user!, id)]);
    return NextResponse.json({ ...planilha, orcamento }, { headers: SEM_CACHE });
  });
}

/** PUT { base, capitulos } — grava a planilha inteira (409 se mudou depois de carregada), com a trilha. Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const { id, planilha: p } = await params;
  const guard = await exigirPlanilha(p, "editar");
  if (guard.erro) return guard.resposta;
  const parsed = planilhaGradeSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await salvarPlanilha(guard.session.user!.empresaId, id, guard.planilha, parsed.data, quemDa(guard.session))));
}
