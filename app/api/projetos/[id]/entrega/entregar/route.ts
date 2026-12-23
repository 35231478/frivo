import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { entregarSchema } from "@/lib/projetos/entrega";
import { entregarSemTermo } from "@/lib/projetos/entrega-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";

/**
 * POST { garantiaMeses? } — "Entregar sem termo": grava a garantia (quando vem) e leva a obra para Entregue, como a
 * mudança de situação de sempre (com a trava das pendências abertas). Pede Projetos › Editar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const semModulo = await exigirModuloNaApi(guard.session.user!.empresaId, "projetos");
  if (semModulo) return semModulo;
  const parsed = entregarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await entregarSemTermo(guard.session.user!.empresaId, id, parsed.data.garantiaMeses, quemDa(guard.session))));
}
