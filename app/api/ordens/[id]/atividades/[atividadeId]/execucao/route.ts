import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarExecucao } from "@/lib/execucao/dados";
import { prisma } from "@/lib/prisma";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

/** A execução da atividade, por equipamento: checklist, respostas, fotos (ids), observação, formulário e o que falta. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  // Modo técnico: só as atividades dele
  const escopo = escopoDaSessao(guard.session);
  if (escopo.restrito && !(await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ...filtroEscopo(escopo) }, select: { id: true } })))
    return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 403 });
  const execucao = await carregarExecucao(guard.session.user!.empresaId, id, atividadeId);
  if (!execucao) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  // GER-05: o selo "Garantia vencendo" da OS nos dias de aviso da empresa
  const { garantiaEquipamento } = await prazosAvisoDaEmpresa(guard.session.user!.empresaId);
  return NextResponse.json({ ...execucao, avisoGarantiaDias: garantiaEquipamento });
}
