import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { responder } from "@/lib/pmoc-ocorrencias-server";
import { previaDoPeriodo, trazerDoPeriodo } from "@/lib/pmoc-ocorrencias-auto-server";

type Params = { params: Promise<{ id: string }> };

/**
 * "Trazer do período" (PMOC, ocorrências automáticas): a PRÉVIA das respostas "Atenção" e das OS corretivas/chamados
 * da vigência do plano (até hoje) que ainda não viraram ocorrência. Exige "PMOC › Editar" (é quem pode criar).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const previa = await previaDoPeriodo(id, guard.session.user!.empresaId);
  if (!previa) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(previa);
}

/** Cria as ocorrências da prévia (só com a confirmação do escritório). Exige "PMOC › Editar". */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const user = guard.session.user!;
  return responder(async () => {
    const r = await trazerDoPeriodo(id, user.empresaId, user.id);
    if (!r) throw new (await import("@/lib/pmoc-ocorrencias-server")).ErroOcorrencia("PMOC não encontrado. Atualize a página.", 404);
    return r;
  });
}
