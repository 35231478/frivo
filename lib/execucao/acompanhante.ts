/**
 * "ACOMPANHADO POR" no SERVIDOR (item 4 da 2ª rodada do app). As regras puras estão em lib/tecnico/acompanhante.
 *
 *  - `acompanhanteParaRetrato`: o que o retrato da atividade leva (o aparelho guarda: vale sem sinal) — o modo do tipo
 *    de OS, o que a atividade já tem gravado e a SUGESTÃO (última visita concluída na mesma unidade, senão o contato do
 *    cliente). Respeita a privacidade do App do colaborador: sem "Exibir dados do cliente", sem sugestão; sem "Exibir
 *    contatos do cliente", só a da última visita.
 *  - `gravarAcompanhante`: o que veio junto do "concluir" (confirmado ou digitado pelo técnico) vai para as colunas de
 *    sempre (atividades_os.acompanhante_nome/funcao, as que o escritório corrige na aba Relatórios). Só com a atividade
 *    aberta; tipo de OS com "Não usa" não grava.
 */
import { prisma } from "@/lib/prisma";
import {
  modoAcompanhante, sugerirAcompanhante, textoAcompanhante, type AcompanhanteTela, type DadosAcompanhante,
} from "@/lib/tecnico/acompanhante";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ConfigApp } from "@/lib/tecnico/config-app";

/** Quantas visitas anteriores olhar (a mais recente com o nome preenchido vale) */
const VISITAS = 5;

export async function acompanhanteParaRetrato(
  empresaId: string, atividadeId: string, config: Pick<ConfigApp, "exibirDadosCliente" | "exibirContatosCliente">,
): Promise<AcompanhanteTela | null> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId },
    select: {
      acompanhanteNome: true, acompanhanteFuncao: true, tipoOs: { select: { acompanhanteAoConcluir: true } },
      ordemServico: { select: { clienteId: true, unidadeId: true, contatoOrigem: { select: { nome: true, cargo: true, ativo: true } }, cliente: { select: { contato: true } } } },
    },
  });
  if (!a) return null;
  const modo = modoAcompanhante(a.tipoOs);
  const nome = textoAcompanhante(a.acompanhanteNome);
  const atual = nome ? { nome, funcao: textoAcompanhante(a.acompanhanteFuncao) } : null;
  if (modo !== "SUGERIDO" || atual || !config.exibirDadosCliente) return { modo, atual, sugestao: null };
  const { clienteId, unidadeId } = a.ordemServico;
  // A última atividade concluída NA MESMA UNIDADE (OS sem unidade: as do mesmo cliente também sem unidade), da mais nova
  // para a mais velha — a que não tem o horário da conclusão (antes da coluna) vai pelo dia agendado, depois das outras
  const ultimasVisitas = await prisma.atividadeOs.findMany({
    where: {
      empresaId, id: { not: atividadeId }, status: "CONCLUIDA", acompanhanteNome: { not: null }, NOT: { acompanhanteNome: "" },
      ordemServico: { clienteId, unidadeId: unidadeId ?? null },
    },
    orderBy: [{ concluidaEm: { sort: "desc", nulls: "last" } }, { dataAgendada: { sort: "desc", nulls: "last" } }, { atualizadoEm: "desc" }],
    take: VISITAS,
    select: { acompanhanteNome: true, acompanhanteFuncao: true, concluidaEm: true, dataAgendada: true },
  });
  const contatos = config.exibirContatosCliente
    ? await prisma.contatoCliente.findMany({
      where: { empresaId, clienteId, ativo: true },
      select: { nome: true, cargo: true, tipo: true, principal: true },
      orderBy: { criadoEm: "asc" },
      take: 50,
    })
    : [];
  const sugestao = sugerirAcompanhante({
    ultimasVisitas: ultimasVisitas.map((v) => ({ nome: v.acompanhanteNome, funcao: v.acompanhanteFuncao, em: v.concluidaEm ?? v.dataAgendada })),
    ...(config.exibirContatosCliente && {
      contatoDaOs: a.ordemServico.contatoOrigem?.ativo ? a.ordemServico.contatoOrigem : null,
      contatos,
      contatoDoCliente: a.ordemServico.cliente.contato,
    }),
  });
  return { modo, atual, sugestao };
}

/** Grava o "Acompanhado por" que veio do app (com a atividade aberta; tipo com "Não usa" não grava) */
export async function gravarAcompanhante(ctx: Pick<ContextoExecucao, "empresaId" | "atividade">, d: DadosAcompanhante): Promise<boolean> {
  const nome = textoAcompanhante(d.nome);
  if (!nome) return false;
  const a = await prisma.atividadeOs.findFirst({ where: { id: ctx.atividade.id, empresaId: ctx.empresaId }, select: { tipoOs: { select: { acompanhanteAoConcluir: true } } } });
  if (!a || modoAcompanhante(a.tipoOs) === "NAO_USA") return false;
  const { count } = await prisma.atividadeOs.updateMany({
    where: { id: ctx.atividade.id, empresaId: ctx.empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    data: { acompanhanteNome: nome, acompanhanteFuncao: textoAcompanhante(d.funcao) },
  });
  return count > 0;
}
