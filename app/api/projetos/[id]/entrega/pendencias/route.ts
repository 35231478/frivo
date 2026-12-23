import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { pendenciaSchema } from "@/lib/projetos/entrega";
import { criarPendencia } from "@/lib/projetos/entrega-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/** POST { descricao, responsavelId?, prazo? } — abre uma pendência da obra, com a trilha. Pede Projetos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = pendenciaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await criarPendencia(guard.session.user!.empresaId, id, parsed.data, quemDa(guard.session)), { status: 201 }));
}
