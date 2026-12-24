import { NextRequest, NextResponse } from "next/server";
import { exigirDespesasCampo } from "@/lib/permissoes-server";
import { PERMISSOES_APROVAR_DESPESAS } from "@/lib/despesas-campo/acesso";
import { colaboradoresQueNaoAprova } from "@/lib/despesas-campo/propria-server";
import { pode } from "@/lib/permissoes";
import { aprovarDespesa, soEscritorio } from "@/lib/execucao/despesas";
import { aprovacaoSchema } from "@/lib/tecnico/despesas";

type Params = { params: Promise<{ id: string }> };

/**
 * POST { categoriaId?, antecipar?: { dia, motivo }, contaBancariaId?, centroCustoId? } — aprova. Do próprio bolso: liga
 * a despesa à conta a pagar do REEMBOLSO (a do grupo do colaborador no dia da regra da empresa, ou uma própria).
 * Antecipar exige a permissão "Antecipar reembolso" (o administrador sempre pode). Pela empresa (decisão de 12/12):
 * nasce a conta a pagar JÁ PAGA na conta ou no cartão que pagou (`contaBancariaId`, ou a sugerida), com o comprovante.
 * Quem lança contas a pagar (Financeiro › Fluxo de caixa) ou quem tem "Aprovar despesas de campo", menos a própria.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirDespesasCampo(PERMISSOES_APROVAR_DESPESAS);
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const parsed = aprovacaoSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (parsed.data.antecipar && !pode(guard.session.user.permissoes, "financeiro", "anteciparReembolso", guard.session.user.role)) {
    return NextResponse.json({ erro: "Sem permissão para antecipar reembolso. Fale com o administrador." }, { status: 403 });
  }
  const { id } = await params;
  const r = await aprovarDespesa(guard.session.user.empresaId, id, guard.session.user.id, { ...parsed.data, naoAprovaDe: await colaboradoresQueNaoAprova(guard.session.user) });
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
