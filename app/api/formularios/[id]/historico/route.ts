import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Histórico de respostas deste formulário, agrupado por sessão (atividade + equipamento; no formulário do tipo de OS,
 * só a atividade): qual OS respondeu, qual equipamento, data e técnico. Ordenado do mais recente.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const form = await prisma.formularioTemplate.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!form) return NextResponse.json({ erro: "Formulário não encontrado. Atualize a página." }, { status: 404 });

  const respostas = await prisma.respostaFormularioEquipamento.findMany({
    where: { empresaId, formularioId: id },
    select: {
      atividadeId: true,
      equipamentoId: true,
      respondidoEm: true,
      equipamento: { select: { nome: true } },
      respondidoPor: { select: { nome: true } },
      atividade: { select: { ordemServico: { select: { id: true, numero: true } } } },
    },
    orderBy: { respondidoEm: "desc" },
  });

  // Agrupa por sessão (atividade + equipamento); mantém a resposta mais recente de cada.
  const sessoes = new Map<string, {
    ordemId: string; ordemNumero: string; equipamentoNome: string;
    tecnicoNome: string | null; respondidoEm: Date;
  }>();
  for (const r of respostas) {
    const k = `${r.atividadeId}|${r.equipamentoId}`;
    if (sessoes.has(k)) continue; // já é a mais recente (lista ordenada desc)
    sessoes.set(k, {
      ordemId: r.atividade.ordemServico.id,
      ordemNumero: r.atividade.ordemServico.numero,
      equipamentoNome: r.equipamento.nome ?? "—",
      tecnicoNome: r.respondidoPor?.nome ?? null,
      respondidoEm: r.respondidoEm,
    });
  }

  // Vinculado ao tipo de OS: uma vez por atividade. A resposta da versão anterior não guardou a data (vale a da atividade)
  const daAtividade = await prisma.atividadeResposta.findMany({
    where: { formularioId: id, atividade: { empresaId } }, orderBy: { respondidoEm: { sort: "desc", nulls: "last" } },
    select: { atividadeId: true, respondidoEm: true, respondidoPorId: true, atividade: { select: { titulo: true, concluidaEm: true, criadoEm: true, ordemServico: { select: { id: true, numero: true } } } } },
  });
  const quemIds = [...new Set(daAtividade.flatMap((r) => r.respondidoPorId ?? []))];
  const nomes = new Map(quemIds.length ? (await prisma.usuario.findMany({ where: { id: { in: quemIds }, empresaId }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]) : []);
  for (const r of daAtividade) {
    if (sessoes.has(r.atividadeId)) continue;
    sessoes.set(r.atividadeId, {
      ordemId: r.atividade.ordemServico.id, ordemNumero: r.atividade.ordemServico.numero, equipamentoNome: r.atividade.titulo,
      tecnicoNome: (r.respondidoPorId && nomes.get(r.respondidoPorId)) || null, respondidoEm: r.respondidoEm ?? r.atividade.concluidaEm ?? r.atividade.criadoEm,
    });
  }

  const lista = [...sessoes.values()]
    .sort((a, b) => b.respondidoEm.getTime() - a.respondidoEm.getTime())
    .slice(0, 200);

  return NextResponse.json(lista);
}
