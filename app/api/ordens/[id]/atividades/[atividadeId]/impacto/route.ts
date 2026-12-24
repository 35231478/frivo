import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { textosDoRegistro } from "@/lib/os/registro-atividade";
import { registroDaAtividade } from "@/lib/os/registro-atividade-server";

/** GET → { registro: string[], status }: o que impede excluir a atividade, mostrado antes de confirmar (a mesma regra do DELETE). */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string; atividadeId: string }> }) {
  const guard = await exigirPermissao("ordens", "excluir");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const a = await registroDaAtividade(guard.session.user!.empresaId, id, atividadeId);
  if (!a) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ registro: textosDoRegistro(a.registro), status: a.status });
}
