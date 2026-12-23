import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { novaMedicaoSchema } from "@/lib/projetos/medicao";
import { carregarMedicoes, criarMedicao } from "@/lib/projetos/medicao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa, SEM_CACHE } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** GET — a aba Medições: a configuração, o resumo, a lista e o período sugerido. Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await carregarMedicoes(guard.session.user!.empresaId, id), { headers: SEM_CACHE }));
}

/** POST { periodoInicio, periodoFim } — a medição nova (rascunho), com a proposta pela execução. Projetos › Medições. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const parsed = novaMedicaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await criarMedicao(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session)), { status: 201 }));
}
