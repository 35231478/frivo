import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarExecucao } from "@/lib/execucao/dados";
import { prisma } from "@/lib/prisma";
import { MSG_FORA_DO_ESCOPO, escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { linhaDaVisita, type EquipamentoDaVisita } from "@/lib/os/ficha/atendimento";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

/**
 * Ficha da OS (parte 2): o atendimento da visita, equipamento por equipamento, como o escritório lê (a sala, a linha
 * curta, o estado do app, o relato do técnico com quem e quando, o checklist resumido). Só leitura: as mesmas
 * travas da execução da atividade (ordens.visualizar, "ver só os próprios", modo técnico).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const escopo = escopoDaSessao(guard.session);
  if (escopo.restrito && !(await prisma.atividadeOs.findFirst({ where: { id: atividadeId, ...filtroEscopo(escopo) }, select: { id: true } })))
    return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 403 });
  const empresaId = guard.session.user!.empresaId;
  const execucao = await carregarExecucao(empresaId, id, atividadeId);
  if (!execucao) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  // Quem marcou cada equipamento como atendido, e quando (o relato é dele)
  const feitos = await prisma.atividadeEquipamento.findMany({
    where: { atividadeId, atividade: { ordemServicoId: id, empresaId } },
    select: { id: true, feitoEm: true, feitoPor: { select: { nome: true } } },
  });
  const porVinculo = new Map(feitos.map((f) => [f.id, { em: f.feitoEm, por: f.feitoPor?.nome ?? null }]));
  // OS em várias lojas: a "Sala 01" de cada uma diz a loja
  const comLocal = variosLocais(execucao.equipamentos.map((e) => e.equipamento.unidade));
  return NextResponse.json({
    bloqueada: execucao.bloqueada,
    equipamentos: execucao.equipamentos.map((e) => linhaDaVisita(e as unknown as EquipamentoDaVisita, porVinculo.get(e.vinculoId) ?? null, comLocal)),
  });
}
