import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { salvarMedicaoSchema } from "@/lib/projetos/medicao";
import { carregarMedicao, excluirMedicao, salvarMedicao } from "@/lib/projetos/medicao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa, SEM_CACHE } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** GET — a medição inteira (linhas, valores, trilha). Projetos › Visualizar. */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await carregarMedicao(guard.session.user!.empresaId, id, medicaoId), { headers: SEM_CACHE }));
}

/** PUT { periodoInicio, periodoFim, observacao, linhas: [{ id, quantidadePeriodo }], versao } — grava o rascunho. Projetos › Medições. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => ({}));
  const parsed = salvarMedicaoSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, medicaoId } = await params;
  const versao = typeof corpo?.versao === "string" ? corpo.versao : null;
  return tratarMedicao(async () => NextResponse.json(await salvarMedicao(guard.session.user!.empresaId, id, medicaoId, parsed.data, quemDa(guard.session), versao)));
}

/** DELETE — exclui o rascunho. Projetos › Medições. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await excluirMedicao(guard.session.user!.empresaId, id, medicaoId, quemDa(guard.session))));
}
