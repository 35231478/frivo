import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { correcaoSchema } from "@/lib/execucao/corrigir-despesa";
import { corrigirDespesaEscritorio } from "@/lib/execucao/corrigir-despesa-server";

type Params = { params: Promise<{ id: string }> };

/** POST { valor, categoria, litros?, veiculoId?, motivo } — o escritório corrige a despesa antes de pagar (o colaborador é avisado). */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const parsed = correcaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params;
  const r = await corrigirDespesaEscritorio(guard.session.user.empresaId, id, guard.session.user.id, parsed.data);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
