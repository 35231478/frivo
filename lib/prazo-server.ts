import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { comEscopo } from "@/lib/escopo/proprios";
import { inicioHojeBR } from "@/lib/fuso";
import { whereOsAtrasada } from "@/lib/os/prazo-execucao";
import { contarAtendimento } from "@/lib/atendimento/prazo-server";
import { SOLICITACAO_PENDENTE, SOLICITACAO_URGENTE } from "@/lib/solicitacoes";

/**
 * Marca de forma preguiçosa as etapas e prazos vencidos como ATRASADA/ATRASADO.
 * Deve ser chamado no carregamento das páginas que exibem prazos.
 */
export async function marcarPrazosVencidos(empresaId: string) {
  const agora = new Date();

  await prisma.osPrazoEtapa.updateMany({
    where: {
      status: "EM_ANDAMENTO",
      prazoLimite: { lt: agora },
      osPrazo: { ordemServico: { empresaId } },
    },
    data: { status: "ATRASADA" },
  });

  await prisma.osPrazo.updateMany({
    where: {
      status: "ATIVO",
      ordemServico: { empresaId },
      etapas: { some: { status: "ATRASADA" } },
    },
    data: { status: "ATRASADO" },
  });
}

/** A OS cancelada não tem mais etapa a cumprir: não conta nem aparece na lista de etapas */
export const OS_DE_PE = { status: { not: "CANCELADA" } } as const satisfies Prisma.OrdemServicoWhereInput;

/** Etapa vencida e ainda não marcada: o mesmo critério de `marcarPrazosVencidos`, sem gravar */
const etapaVencida = (agora: Date): Prisma.OsPrazoEtapaWhereInput => ({
  OR: [{ status: "ATRASADA" }, { status: "EM_ANDAMENTO", prazoLimite: { lt: agora } }],
});

/** A etapa em andamento que vence até o fim do dia de Brasília (o "Vencendo hoje" do Painel e da lista de etapas) */
export const whereEtapaVenceHoje = (agora: Date): Prisma.OsPrazoEtapaWhereInput => ({
  status: "EM_ANDAMENTO",
  prazoLimite: { gte: agora, lte: new Date(inicioHojeBR(agora, 1).getTime() - 1) },
});

/**
 * V-02: os três números do bloco "Etapas com prazo" do Painel, só lendo. Dá o mesmo que `contarAlertasPrazos` depois
 * de marcar: o prazo com etapa vencida conta como atrasado, mesmo antes de alguém abrir a lista de etapas.
 */
export async function contarPrazosDoPainel(empresaId: string, escopoOs: Prisma.OrdemServicoWhereInput, comCompras: boolean, agora = new Date()) {
  const daOs = { ordemServico: comEscopo({ empresaId, ...OS_DE_PE } as Prisma.OrdemServicoWhereInput, escopoOs) };
  const [prazosVencidos, etapasVencendoHoje, pedidosPendentes] = await Promise.all([
    prisma.osPrazo.count({ where: { ...daOs, OR: [{ status: "ATRASADO" }, { status: "ATIVO", etapas: { some: etapaVencida(agora) } }] } }),
    prisma.osPrazoEtapa.count({ where: { ...whereEtapaVenceHoje(agora), osPrazo: { ...daOs, status: "ATIVO", etapas: { none: etapaVencida(agora) } } } }),
    comCompras ? prisma.pedidoCompraInterno.count({ where: { empresaId, status: { in: ["SOLICITADO", "COTANDO", "COMPRADO", "PARCIAL"] } } }) : null,
  ]);
  return { prazosVencidos, etapasVencendoHoje, pedidosPendentes };
}

/** Conta os alertas de prazos para o sino do header. */
/** `escopoOs`: COM-1 — com "Ver só os próprios", só as OS do escopo da pessoa entram nas contagens. */
export async function contarAlertasPrazos(empresaId: string, escopoOs: Prisma.OrdemServicoWhereInput = {}) {
  await marcarPrazosVencidos(empresaId);

  const agora = new Date();
  const fimHoje = new Date(inicioHojeBR(agora, 1).getTime() - 1); // fim do dia em Brasília

  const [prazosVencidos, etapasVencendoHoje, pedidosPendentes, atendimentosAtraso, chamadosPortal, chamadosUrgentes, chamadoPortal, atendimento] = await Promise.all([
    prisma.osPrazo.count({ where: { ordemServico: comEscopo({ empresaId, ...OS_DE_PE } as Prisma.OrdemServicoWhereInput, escopoOs), status: "ATRASADO" } }),
    prisma.osPrazoEtapa.count({
      where: {
        status: "EM_ANDAMENTO",
        prazoLimite: { gte: agora, lte: fimHoje },
        osPrazo: { ordemServico: comEscopo({ empresaId, ...OS_DE_PE } as Prisma.OrdemServicoWhereInput, escopoOs), status: "ATIVO" },
      },
    }),
    prisma.pedidoCompraInterno.count({
      where: { empresaId, status: { in: ["SOLICITADO", "COTANDO", "COMPRADO", "PARCIAL"] } },
    }),
    // OS com o prazo de execução vencido — a regra única (lib/os/prazo-execucao.ts)
    prisma.ordemServico.count({ where: comEscopo({ empresaId, ...whereOsAtrasada(agora) } as Prisma.OrdemServicoWhereInput, escopoOs) }),
    prisma.ordemServico.count({
      where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE } as Prisma.OrdemServicoWhereInput, escopoOs),
    }),
    // Quantas delas são urgentes (já contadas acima: não somam no total)
    prisma.ordemServico.count({ where: comEscopo({ empresaId, ...SOLICITACAO_URGENTE } as Prisma.OrdemServicoWhereInput, escopoOs) }),
    prisma.ordemServico.findFirst({ where: comEscopo({ empresaId, ...SOLICITACAO_PENDENTE } as Prisma.OrdemServicoWhereInput, escopoOs), orderBy: { criadoEm: "asc" }, select: { id: true } }),
    // PRAZO DE ATENDIMENTO do contrato (comparecer / resolver): vencendo e estourado — a regra única (lib/atendimento/prazo.ts)
    contarAtendimento(empresaId, agora, escopoOs),
  ]);

  return {
    prazosVencidos,
    etapasVencendoHoje,
    pedidosPendentes,
    atendimentosAtraso,
    chamadosPortal,
    chamadosUrgentes,
    chamadoPortalId: chamadoPortal?.id ?? null,
    atendimentoVencendo: atendimento.vencendo,
    atendimentoEstourado: atendimento.estourado,
    total: prazosVencidos + etapasVencendoHoje + pedidosPendentes + atendimentosAtraso + chamadosPortal + atendimento.vencendo + atendimento.estourado,
  };
}
