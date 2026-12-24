import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { configMedicaoSchema } from "@/lib/projetos/medicao";
import { salvarConfigMedicao } from "@/lib/projetos/medicao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string }> };

/** PUT { periodicidade, diasVencimento, retencao, retencaoPercentual, assinatura } — a configuração das medições da obra. Projetos › Medições. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const parsed = configMedicaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratarMedicao(async () => NextResponse.json(await salvarConfigMedicao(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}
