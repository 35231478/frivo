/**
 * D-79: o escritório trocou o técnico, e o anterior, sem sinal, já tinha feito a visita inteira. Se o outro ainda não
 * começou, a visita volta a quem fez, e tudo o que está no celular dele entra: chegada, material, conclusão e assinatura.
 * Quem tinha entrado recebe o aviso de que não precisa ir. O outro já começou: vale a regra de antes (só o que foi
 * registrado nos equipamentos entra).
 *
 * "Inteira" é o aparelho que diz: a conclusão desta visita já está na fila dele (o envio vai em partes, e ela é a última).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { gravarTecnicos, INCLUDE_TECNICOS_ATIVIDADE } from "@/lib/atividade-tecnicos";
import { DIAS_DEPOIS_DA_TROCA, type Ator } from "@/lib/execucao/contexto";
import { SAIU_DA_ATIVIDADE, type ComposicaoDaVisita } from "@/lib/execucao/saida-atividade";
import { mudancasDeQuemExecuta } from "@/lib/os/ficha/historico-field";
import { agendarPush, notificarVisitaJaFeita } from "@/lib/push/eventos";
import { filtroEscopo } from "@/lib/tecnico/escopo";
import { veiculoAcompanha, veiculoSugerido } from "@/lib/veiculos/sugerido-server";

export const ACAO_VISITA_DE_QUEM_FEZ = "Visita de volta a quem fez";

/** Outra pessoa já chegou ou começou depois da troca? (a situação da atividade é conferida à parte) */
async function outroComecou(tx: Prisma.TransactionClient, ator: Ator, atividadeId: string, desde: Date) {
  const deOutro = { atividadeId, empresaId: ator.empresaId, usuarioId: { not: ator.usuarioId } };
  const [gravou, chegou] = await Promise.all([
    tx.syncOperacao.count({ where: { ...deOutro, tipo: { in: ["iniciar", "naoConcluida", "concluir"] }, processadoEm: { gte: desde } } }),
    tx.atividadeAviso.count({ where: { ...deOutro, evento: "CHEGOU", registradoEm: { gte: desde } } }),
  ]);
  return gravou + chegou > 0;
}

/** A composição de antes da troca, só com quem ainda existe e está ativo; quem fez está sempre nela */
async function comoEstava(tx: Prisma.TransactionClient, empresaId: string, fez: string, antes: ComposicaoDaVisita) {
  const ids = [...new Set([antes.responsavel, ...antes.outros].filter((t): t is string => !!t))];
  const [tecnicos, equipes] = await Promise.all([
    tx.tecnico.findMany({ where: { empresaId, id: { in: ids }, ativo: true }, select: { id: true } }),
    tx.equipe.findMany({ where: { empresaId, id: { in: antes.equipeIds } }, select: { id: true } }),
  ]);
  const ficam = ids.filter((t) => t === fez || tecnicos.some((x) => x.id === t));
  const equipeIds = antes.equipeIds.filter((e) => equipes.some((x) => x.id === e));
  const responsavel = antes.responsavel && ficam.includes(antes.responsavel) ? antes.responsavel : fez;
  return { responsavel, outros: ficam.filter((t) => t !== responsavel), equipeId: antes.equipeId && equipeIds.includes(antes.equipeId) ? antes.equipeId : null, equipeIds };
}

/** Devolve a visita a quem está enviando, se for o caso. Sem efeito quando ela já é dele ou nunca foi. */
export async function devolverAQuemFez(ator: Ator, atividadeId: string): Promise<boolean> {
  const { empresaId, usuarioId, escopo: { restrito, tecnicoId } } = ator;
  if (!restrito || !tecnicoId) return false;
  const daOutra = { id: atividadeId, empresaId, status: "AGENDADA" as const, concluidaEm: null, ordemServico: { status: { not: "CANCELADA" as const } }, NOT: filtroEscopo(ator.escopo) };
  if (!(await prisma.atividadeOs.findFirst({ where: daOutra, select: { id: true } }))) return false;
  const saida = await prisma.syncOperacao.findFirst({
    where: { empresaId, usuarioId, atividadeId, tipo: SAIU_DA_ATIVIDADE, processadoEm: { gte: new Date(Date.now() - DIAS_DEPOIS_DA_TROCA * 86_400_000) } },
    orderBy: { processadoEm: "desc" }, select: { resultado: true, processadoEm: true },
  });
  const antes = (saida?.resultado as { antes?: ComposicaoDaVisita } | null)?.antes;
  if (!saida || !antes) return false;

  const sairam = await prisma.$transaction(async (tx) => {
    // Travada: o outro que tocar em "Cheguei" ou começar neste instante espera, e um dos dois vale
    await tx.$queryRaw`SELECT id FROM atividades_os WHERE id = ${atividadeId} FOR UPDATE`;
    const a = await tx.atividadeOs.findFirst({ where: daOutra, include: INCLUDE_TECNICOS_ATIVIDADE });
    if (!a || await outroComecou(tx, ator, atividadeId, saida.processadoEm)) return null;
    const volta = await comoEstava(tx, empresaId, tecnicoId, antes);
    await gravarTecnicos(tx, atividadeId, volta, { avisarSaida: false, avisarEntrada: false });
    const veiculo = await veiculoAcompanha(tx, empresaId, a.veiculoId, { responsavel: a.tecnicoId, equipeId: a.equipeId }, await veiculoSugerido(tx, empresaId, volta));
    if (veiculo) await tx.atividadeOs.update({ where: { id: atividadeId }, data: { veiculoId: veiculo.para } });
    const agora = await tx.atividadeOs.findUniqueOrThrow({ where: { id: atividadeId }, include: INCLUDE_TECNICOS_ATIVIDADE });
    const estavam = [...(a.tecnico ? [a.tecnico] : []), ...a.tecnicosEquipe.map((t) => t.tecnico)];
    const ficaram = [volta.responsavel, ...volta.outros];
    const fora = estavam.filter((t) => !ficaram.includes(t.id));
    await tx.osHistorico.create({ data: {
      ordemServicoId: a.ordemServicoId, usuarioId, acao: ACAO_VISITA_DE_QUEM_FEZ,
      detalhes: `"${a.titulo}": feita inteira sem sinal por quem estava antes da troca.${fora.length ? ` Sem início de ${fora.map((t) => t.nome).join(", ")}.` : ""}${veiculo?.frase ?? ""}`,
      alteracoes: { atividadeId, mudancas: [...mudancasDeQuemExecuta(a, agora), ...(veiculo ? [veiculo.mudanca] : [])] },
    } });
    return fora.map((t) => t.id);
  });
  if (!sairam) return false;
  if (sairam.length) agendarPush(() => notificarVisitaJaFeita({ empresaId, atividadeId, fez: tecnicoId, sairam }));
  return true;
}
