import { NextRequest, NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";

type Params = { params: Promise<{ id: string }> };

/**
 * CE-13: desfaz o último passo das etapas com prazo. Canceladas: retoma na etapa em que estavam. Em andamento ou
 * concluídas: volta à etapa anterior, que deixa de contar como concluída. O atraso sai do limite de cada etapa.
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { user } = guard.session;
  const { id } = await params;
  const r = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM os_prazos WHERE id = ${id} FOR UPDATE`;
    const prazo = await tx.osPrazo.findFirst({
      where: { id, ordemServico: comEscopo({ empresaId: user.empresaId }, filtroOrdens(user)) },
      include: { etapas: { orderBy: { ordem: "asc" } }, ordemServico: { select: { status: true } } },
    });
    if (!prazo) return { erro: "Registro não encontrado. Atualize a página.", status: 404 };
    if (["CONCLUIDA", "CANCELADA"].includes(prazo.ordemServico.status)) return { erro: "A OS está encerrada. Reabra a OS antes.", status: 409 };
    const cancelado = prazo.status === "CANCELADO", concluido = prazo.status === "CONCLUIDO";
    const ordem = cancelado || concluido ? prazo.etapaAtual : prazo.etapaAtual - 1;
    const alvo = prazo.etapas.find((e) => e.ordem === ordem);
    if (!alvo) return { erro: "O prazo já está na primeira etapa. Atualize a página.", status: 409 };
    const saindo = prazo.etapas.find((e) => e.ordem === prazo.etapaAtual);
    if (saindo && saindo.id !== alvo.id) await tx.osPrazoEtapa.update({ where: { id: saindo.id }, data: { status: "PENDENTE" } });
    const atrasada = alvo.prazoLimite < new Date();
    await tx.osPrazoEtapa.update({ where: { id: alvo.id }, data: { status: atrasada ? "ATRASADA" : "EM_ANDAMENTO", concluidaEm: null, concluidaPor: null } });
    await tx.osPrazo.update({ where: { id }, data: { etapaAtual: alvo.ordem, status: atrasada ? "ATRASADO" : "ATIVO" } });
    return { etapa: alvo.nome };
  });
  if ("erro" in r) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true, ...r });
}
