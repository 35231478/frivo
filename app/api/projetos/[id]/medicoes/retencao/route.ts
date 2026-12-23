import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { liberarRetencaoSchema } from "@/lib/projetos/medicao";
import { liberarRetencao } from "@/lib/projetos/medicao-financeiro-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** POST { vencimento } — libera o retido nas medições numa conta a receber própria. Projetos › Medições. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  // gera/mexe em conta a receber: é do módulo Financeiro (desligado = 403 com o módulo)
  const semFinanceiro = await exigirModuloNaApi(guard.session.user!.empresaId, "financeiro");
  if (semFinanceiro) return semFinanceiro;
  const parsed = liberarRetencaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await liberarRetencao(guard.session.user!.empresaId, id, parsed.data.vencimento, quemDa(guard.session))));
}
