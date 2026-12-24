import { NextRequest, NextResponse } from "next/server";
import { contarParaOExecutorDaEtapa } from "@/lib/projetos/executor-etapa-server";
import { exigirObraEOs } from "@/lib/projetos/rotas-os";

/**
 * D-23: GET ?tecnicoId=&equipeId= — quantas OS futuras não iniciadas da etapa receberiam o executor escolhido na tela.
 * Só leitura; a troca vai junto com o salvar da etapa. Pede Projetos › Editar e Ordens de serviço › Editar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; etapaId: string }> }) {
  const guard = await exigirObraEOs("editar", "editar");
  if (guard.erro) return guard.resposta;
  const { id, etapaId } = await params;
  const q = req.nextUrl.searchParams;
  const para = { tecnicoId: q.get("tecnicoId") || null, equipeId: q.get("tecnicoId") ? null : q.get("equipeId") || null };
  const n = await contarParaOExecutorDaEtapa(guard.session.user!.empresaId, id, etapaId, para);
  if (n === null) return NextResponse.json({ erro: "Etapa não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ n });
}
