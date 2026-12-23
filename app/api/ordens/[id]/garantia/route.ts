import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { osJaFaturada } from "@/lib/faturamento-os";
import { equipamentosDaOs, servicoAnterior } from "@/lib/garantia/servidor";
import { motivoNaoMarcarGarantia } from "@/lib/garantia/regras";

/**
 * PUT { emGarantia } (topo da OS › "Marcar como garantia" / "Cobrar normalmente"): liga a OS ao último serviço concluído
 * no mesmo equipamento (ou local) e deixa de cobrar. Só marca com o serviço anterior AINDA em garantia na abertura desta
 * OS, sem fatura e não cancelada (lib/garantia/regras). Desmarcar volta a cobrar. O antes e o depois ficam no Histórico.
 */
const corpoSchema = z.object({ emGarantia: z.boolean() }).strict();

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos" }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    select: { id: true, status: true, criadoEm: true, unidadeId: true, emGarantia: true, garantiaDeOsId: true },
  });
  if (!os) return NextResponse.json({ erro: "OS não encontrada" }, { status: 404 });

  if (!corpo.data.emGarantia) {
    if (!os.emGarantia) return NextResponse.json({ emGarantia: false, garantiaDeOsId: os.garantiaDeOsId });
    await prisma.$transaction([
      prisma.ordemServico.update({ where: { id }, data: { emGarantia: false } }),
      prisma.osHistorico.create({
        data: { ordemServicoId: id, usuarioId, acao: "Garantia retirada", detalhes: "A OS volta a ser cobrada.", alteracoes: { mudancas: [{ campo: "Garantia", antes: "Sim", depois: "Não" }] } },
      }),
    ]);
    return NextResponse.json({ emGarantia: false, garantiaDeOsId: os.garantiaDeOsId });
  }

  const [equipamentoIds, fatura] = await Promise.all([equipamentosDaOs(empresaId, id), osJaFaturada(id)]);
  const servico = await servicoAnterior(empresaId, { equipamentoIds, unidadeId: os.unidadeId }, { referencia: os.criadoEm, excetoOsId: id });
  const motivo = motivoNaoMarcarGarantia({ servico, temFatura: !!fatura, cancelada: os.status === "CANCELADA" });
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
  await prisma.$transaction([
    prisma.ordemServico.update({ where: { id }, data: { emGarantia: true, garantiaDeOsId: servico!.osId } }),
    prisma.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId, acao: "Marcada como garantia", detalhes: `Garantia do serviço da ${servico!.rotulo}. A OS não gera cobrança.`,
        alteracoes: { mudancas: [{ campo: "Garantia", antes: "Não", depois: `Sim (${servico!.rotulo})` }] },
      },
    }),
  ]);
  return NextResponse.json({ emGarantia: true, garantiaDeOsId: servico!.osId });
}
