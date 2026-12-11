import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { diferencasDoEquipamento, type AcaoEquipamento } from "@/lib/equipamento/historico-cadastro";

export interface QuemAlterouEquipamento { empresaId: string; usuarioId?: string | null; usuarioNome?: string | null }

/**
 * Grava uma linha do Histórico do cadastro do equipamento (lib/equipamento/historico-cadastro). Na edição, só grava se
 * algum campo do histórico mudou. Nunca derruba a gravação do equipamento: se a tabela ainda não existe (SQL não
 * rodado), segue sem histórico.
 */
export async function registrarAlteracaoEquipamento(
  equipamentoId: string, acao: Exclude<AcaoEquipamento, "CAMPO">, quem: QuemAlterouEquipamento,
  antes: Record<string, unknown> | null, depois: Record<string, unknown>,
): Promise<void> {
  const alteracoes = acao === "CRIADO" ? [] : diferencasDoEquipamento(antes, depois);
  if (acao === "ATUALIZADO" && !alteracoes.length) return;
  try {
    await prisma.equipamentoAlteracao.create({
      data: {
        empresaId: quem.empresaId, equipamentoId, acao, usuarioId: quem.usuarioId ?? null, usuarioNome: quem.usuarioNome?.trim() || null,
        alteracoes: alteracoes as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (e) {
    console.error("[historico do equipamento] não gravado", e instanceof Error ? e.message : e);
  }
}

/** O nome do local (unidade) e do tipo, para o histórico mostrar o nome e não o id */
export async function nomesDoEquipamento(empresaId: string, unidadeId: string | null | undefined, tipoEquipamentoId: string | null | undefined, tipo: string | null | undefined) {
  // Só para o histórico: uma falha aqui nunca derruba a gravação do equipamento (fica sem o nome, só isso)
  const [unidade, tipoCustom] = await Promise.all([
    unidadeId ? prisma.unidade.findFirst({ where: { id: unidadeId, empresaId }, select: { nome: true, cliente: { select: { nome: true, nomeFantasia: true } } } }).catch(() => null) : null,
    tipoEquipamentoId ? prisma.tipoEquipamentoCustom.findFirst({ where: { id: tipoEquipamentoId, empresaId }, select: { nome: true } }).catch(() => null) : null,
  ]);
  const cliente = unidade?.cliente?.nomeFantasia || unidade?.cliente?.nome;
  return {
    local: unidade ? (cliente ? `${cliente} · ${unidade.nome}` : unidade.nome) : null,
    tipoNome: tipoCustom?.nome ?? (tipo ? (LABELS_TIPO_EQUIPAMENTO as Record<string, string>)[tipo] ?? tipo : null),
  };
}
