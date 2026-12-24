import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { soEscritorio } from "@/lib/execucao/despesas";
import { antecipacaoSchema } from "@/lib/tecnico/despesas";
import { anteciparReembolso } from "@/lib/reembolso/servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * POST { dia, motivo } — ANTECIPAR o reembolso de uma despesa já aprovada (a conta ainda não paga): sai do grupo do
 * colaborador para uma conta própria na data escolhida. Permissão própria "Antecipar reembolso" (o administrador
 * sempre pode); o motivo é obrigatório e fica na trilha da despesa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "anteciparReembolso");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const parsed = antecipacaoSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params;
  const r = await anteciparReembolso(guard.session.user.empresaId, id, guard.session.user.id, parsed.data);
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
