import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { previaDaTroca } from "@/lib/os/trocar-cliente-server";

/**
 * GET: o que trocar o cliente desta OS leva junto (equipamentos que saem, link já enviado que deixa de abrir) ou por que
 * não dá. "Editar a OS" mostra antes de salvar; quem grava e confere de novo é o PUT da OS. Só leitura.
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user!.empresaId;
  if (!(await prisma.ordemServico.count({ where: { id, empresaId } }))) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(await previaDaTroca(empresaId, id));
}
