import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { cancelarAditivoSchema } from "@/lib/projetos/aditivo";
import { recusarAditivoNoEscritorio } from "@/lib/projetos/aditivo-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; aditivoId: string }> };

/** POST { motivo } — registra a recusa do cliente: o aditivo fica Recusado. Projetos › Editar. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = cancelarAditivoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, aditivoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await recusarAditivoNoEscritorio(guard.session.user!.empresaId, id, aditivoId, parsed.data.motivo, quemDa(guard.session))));
}
