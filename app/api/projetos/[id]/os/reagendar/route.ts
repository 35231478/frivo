import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { reagendarSchema } from "@/lib/projetos/geracao";
import { reagendar } from "@/lib/projetos/os-server";
import { tratar } from "@/lib/projetos/rotas";
import { atorDa, exigirObraEOs } from "@/lib/projetos/rotas-os";

/**
 * POST { confirmar, motivo } — deixa a agenda igual às etapas: move, cria e cancela só as OS geradas que não começaram
 * (prévia com confirmar false). Projetos › Editar e OS › Editar; cancelar pede também OS › Excluir (sem ela, a OS fica).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirObraEOs("editar", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = reagendarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await reagendar(id, atorDa(guard.session), parsed.data)));
}
