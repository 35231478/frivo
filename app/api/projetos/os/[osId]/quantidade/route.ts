import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { quantidadeSchema } from "@/lib/projetos/geracao";
import { definirQuantidade } from "@/lib/projetos/os-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * PUT { quantidadeExecutada } — quanto da quantidade prevista da etapa esta OS executou (alimenta o avanço da obra).
 * Pede Projetos › Editar ou OS › Editar (quem cuida da OS informa ali mesmo), com o módulo Projetos ligado.
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ osId: string }> }) {
  const guard = await exigirAlgumaPermissao([["projetos", "editar"], ["ordens", "editar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const barrado = await exigirModuloNaApi(empresaId, "projetos");
  if (barrado) return barrado;
  const parsed = quantidadeSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { osId } = await params;
  return tratar(async () => NextResponse.json(await definirQuantidade(empresaId, osId, parsed.data.quantidadeExecutada, quemDa(guard.session))));
}
