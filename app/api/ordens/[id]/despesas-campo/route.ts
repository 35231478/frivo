import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { PERMISSOES_VER_DESPESAS } from "@/lib/despesas-campo/acesso";
import { lancarDespesaEscritorio, listarDespesas, soEscritorio } from "@/lib/execucao/despesas";
import { despesaOsEscritorioSchema } from "@/lib/execucao/despesa-escritorio";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string }> };

/** As despesas de campo desta OS (o custo que fica na OS), para quem vê o Financeiro ou aprova as despesas. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao(PERMISSOES_VER_DESPESAS);
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user.empresaId;
  if (!(await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ despesas: await listarDespesas(empresaId, { status: "TODAS", osId: id }) }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * POST — o escritório lança a despesa nesta OS ("Adicionar despesa", como no Field): atividade, colaborador, tipo,
 * valor, dia, quem pagou, observação e comprovante (opcional). Entra "a aprovar" (lib/execucao/despesas.ts → lancarDespesaEscritorio).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user.empresaId;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true, status: true } });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  if (os.status === "CANCELADA") return NextResponse.json({ erro: "A OS está cancelada: reabra antes de lançar despesa." }, { status: 409 });
  const parsed = despesaOsEscritorioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Confira os campos da despesa." }, { status: 400 });
  const r = await lancarDespesaEscritorio(empresaId, guard.session.user.id, id, parsed.data);
  return r.ok ? NextResponse.json(r.dados, { status: r.status }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
