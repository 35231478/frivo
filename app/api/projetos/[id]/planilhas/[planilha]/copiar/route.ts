import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { copiarPlanilha } from "@/lib/projetos/planilha-server";
import { quemDa, tratar } from "@/lib/projetos/rotas";
import { exigirPlanilha } from "@/lib/projetos/rotas-planilha";

const schema = z.object({ origemId: z.string().trim().min(1, "Escolha a obra.") });

/** POST { origemId } — copia a planilha de outra obra da empresa, substituindo a atual (a tela pergunta). Projetos › Editar. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; planilha: string }> }) {
  const { id, planilha: p } = await params;
  const guard = await exigirPlanilha(p, "editar");
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await copiarPlanilha(guard.session.user!.empresaId, id, parsed.data.origemId, guard.planilha, quemDa(guard.session))));
}
