/**
 * A17 — "NÃO USEI MATERIAL" no SERVIDOR (o passo Materiais do Concluir no app). Grava na atividade quem tocou e quando
 * (a hora do toque, sem sinal também) e deixa no histórico da OS. A regra da trava é a pura de
 * lib/tecnico/materiais-concluir (a mesma no aparelho).
 *  - Marcar com material já lançado na atividade (ex.: um colega lançou enquanto este aparelho estava sem sinal): o
 *    material prevalece — nada é marcado (a conclusão já passa pela trava) e a gravação não volta recusada.
 *  - A mesma marca de novo não muda quem nem quando. Desmarcar limpa os dois. Lançar material também desmarca
 *    (lib/execucao/materiais-campo › gravarMaterial).
 */
import { tipoConformeModelo } from "@/lib/relatorio-os/modelo-empresa";
import { modeloDoRelatorio } from "@/lib/relatorio-os/modelo-server";
import { prisma } from "@/lib/prisma";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import type { DadosSemMaterial, SemMaterialTela } from "@/lib/tecnico/materiais-concluir";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import type { RelogioAparelho } from "@/lib/execucao/aviso-cliente";

export const ACAO_SEM_MATERIAL = "Não usei material";
export const ACAO_SEM_MATERIAL_DESFEITO = "Não usei material desfeito";

/** O que o retrato da atividade leva (null = não marcado) */
export async function semMaterialParaRetrato(empresaId: string, atividadeId: string): Promise<SemMaterialTela | null> {
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { semMaterialEm: true, semMaterialPorId: true } });
  if (!a?.semMaterialEm) return null;
  const u = a.semMaterialPorId ? await prisma.usuario.findFirst({ where: { id: a.semMaterialPorId, empresaId }, select: { nome: true } }) : null;
  return { por: u?.nome ?? null, em: a.semMaterialEm.toISOString() };
}

export async function marcarSemMaterial(ctx: ContextoExecucao, d: DadosSemMaterial, relogio: RelogioAparelho = {}, agora: Date = new Date()): Promise<ResultadoAcao<unknown>> {
  const { empresaId, atividade, usuarioId } = ctx;
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividade.id, empresaId }, select: { semMaterialEm: true } });
  if (!a) return { ok: false, status: 404, erro: "Atividade não encontrada. Atualize a página." };
  if (d.marcar) {
    if (a.semMaterialEm) return { ok: true, status: 200, dados: { marcado: true, jaEstava: true } };
    const lancados = await prisma.atividadeMaterial.count({ where: { empresaId, atividadeId: atividade.id, removidoEm: null } });
    if (lancados) return { ok: true, status: 200, dados: { marcado: false, comMaterial: lancados } };
  } else if (!a.semMaterialEm) {
    return { ok: true, status: 200, dados: { marcado: false, jaEstava: true } };
  }
  const { registradoEm } = horarioDoToque(relogio.em, agora.getTime(), relogio.agoraAparelho);
  // A concorrência com a conclusão: só grava na atividade que ainda não foi concluída nem cancelada
  const { count } = await prisma.atividadeOs.updateMany({
    where: { id: atividade.id, empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    data: d.marcar ? { semMaterialEm: registradoEm, semMaterialPorId: usuarioId } : { semMaterialEm: null, semMaterialPorId: null },
  });
  if (!count) return { ok: false, status: 409, erro: "Atividade já concluída: o material não muda mais." };
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: atividade.ordemServico.id, usuarioId, criadoEm: registradoEm,
      acao: d.marcar ? ACAO_SEM_MATERIAL : ACAO_SEM_MATERIAL_DESFEITO, detalhes: `"${atividade.titulo}"`.slice(0, 1000),
    },
  });
  return { ok: true, status: 200, dados: { marcado: d.marcar } };
}

/** A trava do servidor: quantos materiais ativos e se marcou "Não usei material" (lib/tecnico/materiais-concluir) */
export async function situacaoMateriaisDaAtividade(empresaId: string, atividadeId: string) {
  const [materiais, a] = await Promise.all([
    prisma.atividadeMaterial.count({ where: { empresaId, atividadeId, removidoEm: null } }),
    prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: { ordemServicoId: true, semMaterialEm: true, tipoOs: { select: { materiaisAoConcluir: true, abaMateriais: true } } } }),
  ]);
  const tipoOs = a?.tipoOs ? tipoConformeModelo(a.tipoOs, await modeloDoRelatorio(a.ordemServicoId, empresaId)) : null;
  return { materiais, semMaterial: !!a?.semMaterialEm, tipoOs };
}
