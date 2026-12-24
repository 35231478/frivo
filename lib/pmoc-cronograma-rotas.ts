/**
 * PMOC — cronograma: o que as rotas de /api/pmocs/[id]/cronograma têm em comum (plano editável,
 * conferência dos vínculos do item, quem está pedindo e a geração automática ao salvar).
 */
import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { dataISO } from "@/lib/pmoc";
import { FIM_SEMANA_PADRAO, type FimSemana, type ItemCronogramaInput } from "@/lib/pmoc-cronograma";
import { executarCronograma, type AtorCronograma, type ResultadoCronograma } from "@/lib/pmoc-cronograma-server";
import { executorMantidoInativo, validarExecutor } from "@/lib/pmoc-executor-server";
import { ErroPmoc, respostaErroPmoc } from "@/lib/pmoc-server";

export const atorDoCronograma = (session: Session): AtorCronograma => ({
  empresaId: session.user!.empresaId, usuarioId: session.user!.id,
  podeCancelarOs: pode(session.user!.permissoes as Permissoes, "ordens", "excluir", session.user!.role),
});

interface PlanoDoItem { id: string; dataExpiracao: Date; tecnicoPadraoId?: string | null; equipePadraoId?: string | null }

/** O plano existe nesta empresa e aceita edição (inativo não aceita). */
export async function planoEditavel(id: string, empresaId: string): Promise<{ pmoc?: PlanoDoItem; erro?: NextResponse }> {
  const pmoc = await prisma.pmoc.findFirst({ where: { id, empresaId }, select: { id: true, ativo: true, dataExpiracao: true, tecnicoPadraoId: true, equipePadraoId: true } });
  if (!pmoc) return { erro: NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 }) };
  if (!pmoc.ativo) return { erro: NextResponse.json({ erro: "PMOC inativo: reative antes de editar." }, { status: 409 }) };
  return { pmoc };
}

/** Tipo de OS e tipo de equipamento da empresa; equipamento que está NESTE plano; início dentro da validade. */
export async function validarItem(pmoc: PlanoDoItem, empresaId: string, d: ItemCronogramaInput): Promise<string | null> {
  const tipoOs = await prisma.tipoOs.findFirst({ where: { id: d.tipoOsId, empresaId }, select: { ativo: true } });
  if (!tipoOs) return "Tipo de OS inválido. Escolha outro.";
  if (!tipoOs.ativo) return "Este tipo de OS está inativo. Escolha outro.";
  if (d.tipoEquipamentoId && !(await prisma.tipoEquipamentoCustom.findFirst({ where: { id: d.tipoEquipamentoId, empresaId }, select: { id: true } })))
    return "Tipo de equipamento inválido. Escolha outro.";
  if (d.equipamentoId && !(await prisma.pmocEquipamento.findFirst({ where: { pmocId: pmoc.id, equipamentoId: d.equipamentoId }, select: { id: true } })))
    return "Este equipamento não está no PMOC. Inclua-o na aba Equipamentos AVAC.";
  if (d.dataInicio > dataISO(pmoc.dataExpiracao)!) return "A data de início é depois da expiração do plano.";
  return null;
}

/**
 * O que grava do item. `fimSemana` ausente no pedido: item NOVO recebe o padrão proposto (postergar);
 * na edição, fica o que estava (`atual`).
 */
export const dadosDoItem = (d: ItemCronogramaInput, atual?: FimSemana) => ({
  tipoEquipamentoId: d.tipoEquipamentoId, equipamentoId: d.equipamentoId, tipoOsId: d.tipoOsId,
  dataInicio: new Date(`${d.dataInicio}T00:00:00Z`), intervaloMeses: d.intervaloMeses, diaExecucao: d.diaExecucao,
  fimSemana: d.fimSemana ?? atual ?? FIM_SEMANA_PADRAO,
  // PMOC B-1: ausente = fica o que estava (edição); os dois vêm juntos da tela
  ...(d.tecnicoId !== undefined || d.equipeId !== undefined ? { tecnicoId: d.tecnicoId ?? null, equipeId: d.equipeId ?? null } : {}),
});

/** O começo do erro quando o item usa "O do plano" e o executor do plano não serve para o tipo de OS do item */
export const MSG_PLANO_SEM_COMPETENCIA = "Quem executa o plano não atende este tipo de OS: escolha quem executa este item.";

/**
 * PMOC B-1: o técnico ou a equipe do item (com o tipo de OS dele); o erro cai no campo da tela.
 * QA-35: com "O do plano", confere o executor do plano no tipo de OS deste item, na hora de salvar o item (antes o erro
 * só aparecia depois, ao salvar a identificação do plano). `atual`: o que o item já tem gravado (edição sem o campo).
 */
export async function validarExecutorDoItem(
  empresaId: string, d: ItemCronogramaInput, plano?: PlanoDoItem, atual?: { tecnicoId: string | null; equipeId: string | null; tipoOsId: string },
): Promise<NextResponse | null> {
  const campos = { tecnico: "executor", equipe: "executor" };
  const veio = d.tecnicoId !== undefined || d.equipeId !== undefined;
  const doItem = veio ? { tecnicoId: d.tecnicoId ?? null, equipeId: d.equipeId ?? null } : { tecnicoId: atual?.tecnicoId ?? null, equipeId: atual?.equipeId ?? null };
  try {
    const mesmoTipo = atual?.tipoOsId === d.tipoOsId; // trocar o tipo de OS é escolha nova: confere tudo
    if (doItem.tecnicoId || doItem.equipeId || !plano) {
      if (mesmoTipo && await executorMantidoInativo(empresaId, doItem, atual!)) return null;
      await validarExecutor(empresaId, doItem, d.tipoOsId, campos);
      return null;
    }
    const doPlano = { tecnicoId: plano.tecnicoPadraoId ?? null, equipeId: plano.equipePadraoId ?? null };
    if (!doPlano.tecnicoId && !doPlano.equipeId) return null; // o plano não tem executor: a OS nasce para atribuir
    if (mesmoTipo && !atual!.tecnicoId && !atual!.equipeId && await executorMantidoInativo(empresaId, doPlano, doPlano)) return null;
    try { await validarExecutor(empresaId, doPlano, d.tipoOsId, campos); } catch (e) {
      if (e instanceof ErroPmoc) throw new ErroPmoc(`${MSG_PLANO_SEM_COMPETENCIA} ${e.message}`, e.status, campos.equipe);
      throw e;
    }
    return null;
  } catch (e) {
    if (e instanceof ErroPmoc) return respostaErroPmoc(e);
    throw e;
  }
}

/**
 * A geração automática: depois de salvar o cronograma (e de publicar o plano), cria as OS que
 * faltam. Nunca muda data nem cancela — isso é o "Reagendar atividades". Uma falha aqui não desfaz o
 * que foi salvo: devolve null e a tela mostra o que ficou pendente.
 */
export async function gerarAoSalvar(pmocId: string, ator: AtorCronograma): Promise<ResultadoCronograma | null> {
  try { return await executarCronograma(pmocId, ator, "criar"); } catch (e) { console.error("[pmoc] geração do cronograma falhou", e); return null; }
}
