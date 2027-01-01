import { daOs, filtroOrdens } from "@/lib/escopo/proprios";
import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { respostaAudio } from "@/lib/execucao/audio";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";

type Params = { params: Promise<{ id: string }> };

/**
 * Item 9 (2ª rodada, A33): o áudio do "O que está acontecendo" da situação de um equipamento numa atividade (o vínculo
 * `id`). As mesmas travas do áudio do checklist: OS ou Equipamentos › Visualizar, só da empresa de quem pede e, para o
 * técnico, só das atividades dele (escopo). O tipo vem dos bytes; nada executa.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "visualizar"], ["equipamentos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const escopo = escopoDaSessao(guard.session);
  const v = await prisma.atividadeEquipamento.findFirst({
    where: { id, situacaoAudioUrl: { not: null }, atividade: { empresaId: guard.session.user.empresaId, ...(escopo.restrito ? filtroEscopo(escopo) : daOs(filtroOrdens(guard.session.user))) } },
    select: { situacaoAudioUrl: true },
  });
  if (!v?.situacaoAudioUrl) return NextResponse.json({ erro: "Áudio não encontrado. Atualize a página." }, { status: 404 });
  return respostaAudio(v.situacaoAudioUrl, `situacao-${id}`);
}
