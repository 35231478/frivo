import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { recebimentoSchema } from "@/lib/projetos/regras";
import { definirRecebimento } from "@/lib/projetos/servidor";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** PUT { formaRecebimento, recebimentoObs } — a aba Financeiro da obra (a O-1 só guarda), com a trilha. Projetos › Editar. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = recebimentoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await definirRecebimento(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session))));
}
