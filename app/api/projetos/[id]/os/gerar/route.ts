import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { gerarSchema } from "@/lib/projetos/geracao";
import { gerarOs } from "@/lib/projetos/os-server";
import { tratar } from "@/lib/projetos/rotas";
import { atorDa, exigirObraEOs } from "@/lib/projetos/rotas-os";

/**
 * POST { etapas: [{ id, frequenciaOs, tipoOsId, tecnicoId, equipeId }], incluiSabado, incluiDomingo, confirmar } — a prévia
 * (confirmar false) ou a geração das OS das etapas (idempotente: gerar de novo não duplica). Projetos › Editar e OS › Criar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirObraEOs("editar", "criar");
  if (guard.erro) return guard.resposta;
  const parsed = gerarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id } = await params;
  return tratar(async () => NextResponse.json(await gerarOs(id, atorDa(guard.session), parsed.data), { status: parsed.data.confirmar ? 201 : 200 }));
}
