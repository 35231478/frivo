/**
 * N6 — o técnico desfaz o PRÓPRIO cadastro de equipamento feito em campo (lado do SERVIDOR; as regras puras e os
 * textos ficam em lib/tecnico/desfazer-cadastro). Tira o equipamento da atividade com a MESMA regra do escritório
 * (DELETE do vínculo: nada dele gravado nesta atividade) e, se o equipamento nasceu desse cadastro e não tem mais nada
 * ligado (outras OS, fotos, checklist, materiais, PMOC, obra…), apaga o equipamento também; senão só o vínculo sai.
 * Recusa: atividade concluída (contexto), não foi ele quem cadastrou, ou o escritório já alterou o equipamento.
 */
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { apagarNuncaReferenciado } from "@/lib/arquivos/servidor";
import { chaveDaFoto } from "@/lib/arquivos/foto-equipamento-ref";
import { MARCA_CADASTRO_CAMPO } from "@/lib/execucao/cadastro-campo";
import {
  ACAO_CADASTRO_CAMPO, ACAO_CADASTRO_DESFEITO, MSG_DESFAZER_ESCRITORIO_MEXEU, MSG_DESFAZER_NAO_FOI_VOCE, MSG_JA_DESFEITO, MSG_VINCULO_COM_EXECUCAO,
  quemCadastrou, type DesfazerCadastro,
} from "@/lib/tecnico/desfazer-cadastro";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { DO_APP } from "@/lib/colaborador/app";

/** Editado depois de nascer (o escritório mexeu): a margem cobre o instante do próprio cadastro */
const MARGEM_EDICAO_MS = 5_000;

/**
 * O equipamento já tem algo gravado NESTA atividade (checklist, fotos, formulário)? A regra de tirar o equipamento da
 * atividade — a mesma no escritório (DELETE do vínculo) e no app (desfazer o cadastro).
 */
export async function execucaoNoVinculo(atividadeId: string, equipamentoId: string): Promise<boolean> {
  const onde = { atividadeId, equipamentoId };
  const [respostas, fotos, formulario] = await Promise.all([
    prisma.checklistResposta.count({ where: onde }),
    prisma.fotoAtendimento.count({ where: onde }),
    prisma.respostaFormularioEquipamento.count({ where: onde }),
  ]);
  return respostas + fotos + formulario > 0;
}

/**
 * Dos equipamentos desta OS, os que `usuarioId` cadastrou em campo (o retrato leva o sinal ao app): nasceram pelo
 * cadastro em campo (a marca) e o histórico da OS daquele instante é só dele.
 */
export async function cadastradosEmCampoPor(empresaId: string, osId: string, usuarioId: string, equipamentoIds: readonly string[]): Promise<Set<string>> {
  if (!equipamentoIds.length) return new Set();
  const [equipamentos, historico] = await Promise.all([
    prisma.equipamento.findMany({ where: { id: { in: [...equipamentoIds] }, empresaId, observacoesTecnicas: MARCA_CADASTRO_CAMPO }, select: { id: true, criadoEm: true } }),
    prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: ACAO_CADASTRO_CAMPO }, select: { usuarioId: true, criadoEm: true } }),
  ]);
  return new Set(equipamentos.filter((e) => quemCadastrou(e.criadoEm, historico) === usuarioId).map((e) => e.id));
}

/** Alguma coisa além DESTE vínculo aponta para o equipamento? (então ele fica; só o vínculo sai) */
async function temOutrosVinculos(tx: Prisma.TransactionClient, equipamentoId: string, vinculoId: string, projetoId: string | null): Promise<boolean> {
  if (projetoId) return true;
  const onde = { equipamentoId };
  const contagens = await Promise.all([
    tx.atividadeEquipamento.count({ where: { equipamentoId, id: { not: vinculoId } } }),
    tx.ordemServico.count({ where: onde }),
    tx.checklistResposta.count({ where: onde }),
    tx.fotoAtendimento.count({ where: onde }),
    tx.respostaFormularioEquipamento.count({ where: onde }),
    tx.atividadeMaterial.count({ where: onde }),
    tx.servicoAdicional.count({ where: onde }),
    tx.osAnexo.count({ where: onde }),
    tx.osComentarioFoto.count({ where: { OR: [{ equipamentoId }, { equipamentoSugeridoId: equipamentoId }] } }),
    tx.pmocEquipamento.count({ where: onde }),
    tx.pmocCronograma.count({ where: onde }),
    tx.pmocExecucao.count({ where: onde }),
    tx.pmocOcorrencia.count({ where: onde }),
    tx.desempenhoPenalidade.count({ where: onde }),
  ]);
  return contagens.some((n) => n > 0);
}

export interface ResultadoDesfazer { equipamentoId: string; equipamentoApagado: boolean; aviso: string | null }

export async function desfazerCadastroEquipamento(ctx: ContextoExecucao, d: DesfazerCadastro): Promise<ResultadoAcao<ResultadoDesfazer>> {
  const { empresaId, usuarioId } = ctx;
  const osId = ctx.atividade.ordemServico.id;
  const atividadeId = ctx.atividade.id;
  const equipamento = await prisma.equipamento.findFirst({
    where: { id: d.equipamentoId, empresaId },
    select: { id: true, criadoEm: true, atualizadoEm: true, projetoId: true, fotos: true, nome: true, marca: true, modelo: true },
  });
  const vinculo = equipamento && await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId: equipamento.id }, select: { id: true, criadoEm: true } });
  // Já fora da OS (o escritório tirou, ou já foi desfeito): nada a fazer — o técnico só fica sabendo
  if (!equipamento || !vinculo) return { ok: true, status: 200, dados: { equipamentoId: d.equipamentoId, equipamentoApagado: false, aviso: MSG_JA_DESFEITO } };

  if (!(await cadastradosEmCampoPor(empresaId, osId, usuarioId, [equipamento.id])).has(equipamento.id)) return { ok: false, status: 403, erro: MSG_DESFAZER_NAO_FOI_VOCE };
  // O vínculo nasce junto do cadastro, na hora do servidor; o "criado em" do equipamento é a hora do toque no aparelho
  const gravadoEm = Math.max(equipamento.criadoEm.getTime(), vinculo.criadoEm.getTime());
  if (equipamento.atualizadoEm.getTime() - gravadoEm > MARGEM_EDICAO_MS) return { ok: false, status: 409, erro: MSG_DESFAZER_ESCRITORIO_MEXEU };
  if (await execucaoNoVinculo(atividadeId, equipamento.id)) return { ok: false, status: 409, erro: MSG_VINCULO_COM_EXECUCAO };

  const apagado = await prisma.$transaction(async (tx) => {
    await tx.atividadeEquipamento.delete({ where: { id: vinculo.id } });
    if (await temOutrosVinculos(tx, equipamento.id, vinculo.id, equipamento.projetoId)) return false;
    // A etiqueta QR fica avulsa (a relação solta o equipamento): a etiqueta lida volta a poder ser usada
    await tx.equipamento.delete({ where: { id: equipamento.id } });
    return true;
  });
  // As fotos do cadastro que moravam fora do banco (só se nada mais aponta para elas)
  if (apagado) for (const f of equipamento.fotos) { const chave = chaveDaFoto(f); if (chave) await apagarNuncaReferenciado(chave).catch(() => false); }

  const titulo = (equipamento.nome ?? "").trim() || [equipamento.marca, equipamento.modelo].filter((v) => v.trim()).join(" ") || "Equipamento";
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: osId, usuarioId, acao: ACAO_CADASTRO_DESFEITO,
      detalhes: `${titulo} ${DO_APP}: ${apagado ? "o equipamento saiu do cadastro do cliente" : "saiu desta OS; o equipamento fica (tem outros registros)"}.`,
    },
  });
  return { ok: true, status: 200, dados: { equipamentoId: equipamento.id, equipamentoApagado: apagado, aviso: null } };
}
