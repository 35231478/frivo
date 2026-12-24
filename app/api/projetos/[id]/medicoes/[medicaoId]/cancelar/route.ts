import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { cancelarMedicaoSchema } from "@/lib/projetos/medicao";
import { cancelarMedicao } from "@/lib/projetos/medicao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** POST { motivo } — cancela a medição (a que não foi recebida). Projetos › Medições. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const parsed = cancelarMedicaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await cancelarMedicao(guard.session.user!.empresaId, id, medicaoId, parsed.data.motivo, quemDa(guard.session))));
}
