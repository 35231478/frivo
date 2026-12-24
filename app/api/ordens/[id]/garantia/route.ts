import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { materialJaFaturado, osJaFaturada } from "@/lib/faturamento-os";
import { equipamentosDaOs, servicoAnterior } from "@/lib/garantia/servidor";
import { historicoCortesia, lerMotivoCortesia, motivoNaoMarcarGarantia, MSG_ESCOLHA_ORCAMENTO } from "@/lib/garantia/regras";
import { pode } from "@/lib/permissoes";
import { cancelarOrcamento, statusHttp } from "@/lib/acoes-massa/regras";
import { ESCOLHAS_ORCAMENTO, MSG_SEM_CANCELAR_ORCAMENTO, orcamentosAEscolher } from "@/lib/garantia/orcamento-server";
import { rotuloDaOs } from "@/lib/os/rotulo";

/**
 * PUT { emGarantia } (topo da OS › "Marcar como garantia" / "Cobrar normalmente"): liga a OS ao último serviço concluído
 * no mesmo equipamento (ou local) e deixa de cobrar. Só marca com o serviço anterior AINDA em garantia na abertura desta
 * OS, sem fatura e não cancelada (lib/garantia/regras). Fora do prazo, só por CORTESIA: com { motivo } e a permissão
 * "Dar garantia fora do prazo". Desmarcar volta a cobrar. O antes e o depois ficam no Histórico.
 *
 * D-35: com orçamento aprovado ainda a faturar, responde 409 com { orcamentos } até vir a escolha { orcamento }:
 * "COBRAR" (ele continua em A faturar) ou "CANCELAR" (a mesma regra e a mesma permissão do Cancelar orçamento).
 */
const corpoSchema = z.object({ emGarantia: z.boolean(), motivo: z.string().max(2000).optional(), orcamento: z.enum(ESCOLHAS_ORCAMENTO).optional() }).strict();

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { empresaId, id: usuarioId } = guard.session.user;
  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId },
    select: { id: true, numero: true, status: true, criadoEm: true, clienteId: true, unidadeId: true, emGarantia: true, garantiaDeOsId: true },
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
  const servico = await servicoAnterior(empresaId, { equipamentoIds, unidadeId: os.unidadeId, clienteId: os.clienteId }, { referencia: os.criadoEm, excetoOsId: id });
  // Já é garantia deste mesmo serviço (duas telas abertas, clique repetido): nada muda e o histórico não repete
  if (os.emGarantia && servico && os.garantiaDeOsId === servico.osId) return NextResponse.json({ emGarantia: true, garantiaDeOsId: servico.osId });
  const { permissoes, role } = guard.session.user;
  const cortesia = { pode: pode(permissoes, "ordens", "garantiaCortesia", role), motivo: lerMotivoCortesia(corpo.data.motivo) };
  const motivo = motivoNaoMarcarGarantia({ servico, temFatura: !!fatura, cancelada: os.status === "CANCELADA", cortesia });
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
  // D-35: o orçamento aprovado desta OS ainda está para faturar: a pessoa escolhe o que fazer com ele
  const orcamentos = os.emGarantia ? [] : await orcamentosAEscolher(empresaId, id, guard.session.user);
  const escolha = corpo.data.orcamento;
  if (orcamentos.length && !escolha) return NextResponse.json({ erro: MSG_ESCOLHA_ORCAMENTO, orcamentos }, { status: 409 });
  let doOrcamento = "";
  if (orcamentos.length) {
    const codigos = orcamentos.map((o) => o.codigo).join(", "), um = orcamentos.length === 1;
    if (escolha === "CANCELAR") {
      const travado = orcamentos.find((o) => o.motivoNaoCancelar);
      if (travado) return NextResponse.json({ erro: travado.motivoNaoCancelar }, { status: travado.motivoNaoCancelar === MSG_SEM_CANCELAR_ORCAMENTO ? 403 : 409 });
      // Cancela antes de marcar: recusado (mês fechado, por exemplo), a OS continua como estava
      for (const o of orcamentos) {
        const r = await cancelarOrcamento(o.id, { empresaId, usuarioId, usuarioNome: guard.session.user.name ?? "usuário" }, { ignorarOsId: id, detalhe: `Cancelado: a ${rotuloDaOs(os.numero)} virou garantia` });
        if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
      }
      doOrcamento = um ? ` Orçamento ${codigos} cancelado.` : ` Orçamentos ${codigos} cancelados.`;
    } else doOrcamento = um ? ` O orçamento ${codigos} continua para faturar.` : ` Os orçamentos ${codigos} continuam para faturar.`;
  }
  // Cortesia só quando o prazo já venceu: no prazo, o motivo é ignorado
  const porCortesia = servico!.situacao !== "vigente" ? cortesia.motivo : null;
  await prisma.$transaction([
    prisma.ordemServico.update({ where: { id }, data: { emGarantia: true, garantiaDeOsId: servico!.osId, garantiaCortesiaMotivo: porCortesia } }),
    prisma.osHistorico.create({
      data: porCortesia ? {
        ordemServicoId: id, usuarioId, acao: "Marcada como garantia por cortesia",
        detalhes: `${historicoCortesia(servico!, porCortesia)}${doOrcamento}`,
        alteracoes: { mudancas: [{ campo: "Garantia", antes: "Não", depois: `Cortesia (${servico!.rotulo})` }] },
      } : {
        ordemServicoId: id, usuarioId, acao: "Marcada como garantia", detalhes: `Garantia do serviço da ${servico!.rotulo}. A OS não gera cobrança.${doOrcamento}`,
        alteracoes: { mudancas: [{ campo: "Garantia", antes: "Não", depois: `Sim (${servico!.rotulo})` }] },
      },
    }),
  ]);
  return NextResponse.json({ emGarantia: true, garantiaDeOsId: servico!.osId });
}
