import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { avancoManualSchema } from "@/lib/projetos/regras";
import { ajustarAvancoObra } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** PUT { avancoManual, motivo } — ajusta à mão o avanço da obra (vazio volta ao calculado), com a trilha. Pede Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = avancoManualSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await ajustarAvancoObra(guard.session.user!.empresaId, id, parsed.data.avancoManual, parsed.data.motivo, quemDa(guard.session))));
}
