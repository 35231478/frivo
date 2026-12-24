import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { materialJaFaturado, osJaFaturada } from "@/lib/faturamento-os";
import { equipamentosDaOs, servicoAnterior } from "@/lib/garantia/servidor";
import { historicoCortesia, lerMotivoCortesia, motivoNaoMarcarGarantia } from "@/lib/garantia/regras";
import { pode } from "@/lib/permissoes";

/**
 * PUT { emGarantia } (topo da OS › "Marcar como garantia" / "Cobrar normalmente"): liga a OS ao último serviço concluído
 * no mesmo equipamento (ou local) e deixa de cobrar. Só marca com o serviço anterior AINDA em garantia na abertura desta
 * OS, sem fatura e não cancelada (lib/garantia/regras). Fora do prazo, só por CORTESIA: com { motivo } e a permissão
 * "Dar garantia fora do prazo". Desmarcar volta a cobrar. O antes e o depois ficam no Histórico.
 */
const corpoSchema = z.object({ emGarantia: z.boolean(), motivo: z.string().max(2000).optional() }).strict();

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
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  if (!corpo.data.emGarantia) {
    if (!os.emGarantia) return NextResponse.json({ emGarantia: false, garantiaDeOsId: os.garantiaDeOsId });
    await prisma.$transaction([
      prisma.ordemServico.update({ where: { id }, data: { emGarantia: false, garantiaCortesiaMotivo: null } }),
      prisma.osHistorico.create({
        data: { ordemServicoId: id, usuarioId, acao: "Garantia retirada", detalhes: "A OS volta a ser cobrada.", alteracoes: { mudancas: [{ campo: "Garantia", antes: "Sim", depois: "Não" }] } },
      }),
    ]);
    return NextResponse.json({ emGarantia: false, garantiaDeOsId: os.garantiaDeOsId });
  }

  const [equipamentoIds, fatura] = await Promise.all([equipamentosDaOs(empresaId, id), osJaFaturada(id).then((f) => f ?? materialJaFaturado(id))]);
  const servico = await servicoAnterior(empresaId, { equipamentoIds, unidadeId: os.unidadeId }, { referencia: os.criadoEm, excetoOsId: id });
  // Já é garantia deste mesmo serviço (duas telas abertas, clique repetido): nada muda e o histórico não repete
  if (os.emGarantia && servico && os.garantiaDeOsId === servico.osId) return NextResponse.json({ emGarantia: true, garantiaDeOsId: servico.osId });
  const { permissoes, role } = guard.session.user;
  const cortesia = { pode: pode(permissoes, "ordens", "garantiaCortesia", role), motivo: lerMotivoCortesia(corpo.data.motivo) };
  const motivo = motivoNaoMarcarGarantia({ servico, temFatura: !!fatura, cancelada: os.status === "CANCELADA", cortesia });
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
  // Cortesia só quando o prazo já venceu: no prazo, o motivo é ignorado
  const porCortesia = servico!.situacao !== "vigente" ? cortesia.motivo : null;
  await prisma.$transaction([
    prisma.ordemServico.update({ where: { id }, data: { emGarantia: true, garantiaDeOsId: servico!.osId, garantiaCortesiaMotivo: porCortesia } }),
    prisma.osHistorico.create({
      data: porCortesia ? {
        ordemServicoId: id, usuarioId, acao: "Marcada como garantia por cortesia",
        detalhes: historicoCortesia(servico!, porCortesia),
        alteracoes: { mudancas: [{ campo: "Garantia", antes: "Não", depois: `Cortesia (${servico!.rotulo})` }] },
      } : {
        ordemServicoId: id, usuarioId, acao: "Marcada como garantia", detalhes: `Garantia do serviço da ${servico!.rotulo}. A OS não gera cobrança.`,
        alteracoes: { mudancas: [{ campo: "Garantia", antes: "Não", depois: `Sim (${servico!.rotulo})` }] },
      },
    }),
  ]);
  return NextResponse.json({ emGarantia: true, garantiaDeOsId: servico!.osId });
}
