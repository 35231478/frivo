import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { soEscritorio } from "@/lib/execucao/despesas";
import { previaDoReembolso } from "@/lib/reembolso/servidor";

type Params = { params: Promise<{ id: string }> };

/** GET — antes de aprovar: o dia do reembolso pela regra da empresa, a conta do grupo que já existe e para onde vai. */
export async function GET(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const { id } = await params;
  const empresaId = guard.session.user.empresaId;
  const d = await prisma.despesaCampo.findFirst({ where: { id, empresaId }, select: { tecnicoId: true } });
  if (!d) return NextResponse.json({ erro: "Despesa não encontrada." }, { status: 404 });
  return NextResponse.json(await previaDoReembolso(empresaId, d.tecnicoId), { headers: { "Cache-Control": "private, no-store" } });
}
