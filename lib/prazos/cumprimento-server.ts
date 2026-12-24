/**
 * CUMPRIMENTO DE PRAZOS — a leitura do banco. As contas são todas de ./cumprimento (puras); aqui só
 * se busca o que elas precisam, sempre da empresa da sessão.
 *
 * O período olha a ABERTURA: a hora em que o cliente abriu o chamado e, sem chamado, a criação da
 * OS. É assim que o cliente conta o mês dele ("em novembro abri 12 chamados") — e é o que o PDF
 * afirma. Nenhum outro recorte faria a mesma frase ser verdadeira.
 */
import { prisma } from "@/lib/prisma";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { comEscopo, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import type { Prisma } from "@prisma/client";
import { linhaDoCumprimento, linhaRelata, resumoCumprimento, type LinhaCumprimento, type ResumoCumprimento } from "./cumprimento";
import { SELECT_COMECOU } from "@/lib/os/comecou";

/** Os campos que as duas libs de prazo leem, mais os que a tela e o papel mostram. */
const SELECT_CUMPRIMENTO = {
  id: true, numero: true, chamadoNumero: true, status: true, criadoEm: true,
  prazoExecucao: true, previsaoConclusao: true, dataConclusao: true,
  chamadoAbertoEm: true, atendimentoComparecerAte: true, atendimentoResolverAte: true, atendimentoComparecidoEm: true,
  // a marcação que pausa o prazo no papel do cliente (PR A): aqui só se LÊ o que o gestor gravou
  atrasoJustificadoMotivo: true, atrasoJustificadoObs: true, atrasoResponsavel: true,
  cliente: { select: { id: true, nome: true, nomeFantasia: true } },
  contrato: { select: { id: true, numero: true } },
  // a visita que já começou não está atrasada (lib/os/comecou)
  atividades: { select: SELECT_COMECOU },
} as const;

export interface FiltroCumprimento {
  /** Começo do período (inclusivo) e fim (exclusivo), como `lerPeriodo` entrega */
  gte?: Date;
  lt?: Date;
  clienteId?: string | null;
  contratoId?: string | null;
  /** Só os chamados: fora as OS do cronograma do PMOC (o relatório mensal do contrato conta as preventivas à parte) */
  semPmoc?: boolean;
  /** Os demais filtros da tela (a aba Prazos dos Relatórios: localização, colaboradores e tipos de OS) */
  extra?: Prisma.OrdemServicoWhereInput;
}

export function whereCumprimento(empresaId: string, f: FiltroCumprimento) {
  const abertura = f.gte || f.lt ? { ...(f.gte && { gte: f.gte }), ...(f.lt && { lt: f.lt }) } : undefined;
  return {
    empresaId,
    ...(f.clienteId && { clienteId: f.clienteId }),
    ...(f.contratoId && { contratoId: f.contratoId }),
    ...(f.semPmoc && { pmocExecucoes: { none: {} } }),
    // A abertura do chamado quando existe; sem chamado, a criação da OS
    ...(abertura && { OR: [{ chamadoAbertoEm: abertura }, { chamadoAbertoEm: null, criadoEm: abertura }] }),
  };
}

export interface RelatorioCumprimento {
  linhas: LinhaCumprimento[];
  resumo: ResumoCumprimento;
  /** Quantas OS do período não tinham nenhum prazo a relatar (ficaram de fora da tabela) */
  semPrazo: number;
  /** Todas as OS do período, também as de prazo ainda correndo (a aba Prazos as mostra à parte) */
  todas: LinhaCumprimento[];
}

/**
 * O relatório do período: uma linha por OS/chamado que tenha ao menos um prazo já decidido. OS sem
 * nenhum prazo (nem de atendimento, nem de execução) não entra — não há o que relatar sobre ela —,
 * mas o total fica registrado para a tela poder dizer isso em voz alta.
 */
export async function relatorioCumprimento(
  empresaId: string, filtro: FiltroCumprimento, agora: Date = new Date(), quem?: QuemVe,
): Promise<RelatorioCumprimento> {
  // O percentual é do período inteiro: lê tudo, em lotes
  const ordens = await lerListaInteira((janela) => prisma.ordemServico.findMany({
    // COM-1: "Ver só os próprios" — o relatório (tela e PDF) só com as OS do escopo de quem pede
    where: comEscopo(comEscopo(whereCumprimento(empresaId, filtro) as Prisma.OrdemServicoWhereInput, filtroOrdens(quem)), filtro.extra ?? {}),
    select: SELECT_CUMPRIMENTO,
    orderBy: [{ chamadoAbertoEm: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
    ...janela,
  }));
  const todas = ordens.map((os) => linhaDoCumprimento({
    ...os,
    clienteNome: os.cliente?.nomeFantasia || os.cliente?.nome || "—",
    contratoNumero: os.contrato?.numero ?? null,
  }, agora));
  const linhas = todas.filter(linhaRelata);
  return { linhas, resumo: resumoCumprimento(linhas), semPrazo: todas.length - linhas.length, todas };
}

/** Cliente e contrato para o nome aparecer no cabeçalho do relatório e do PDF (sempre da empresa). */
export async function alvoDoRelatorio(empresaId: string, f: Pick<FiltroCumprimento, "clienteId" | "contratoId">) {
  const [cliente, contrato] = await Promise.all([
    f.clienteId ? prisma.cliente.findFirst({ where: { id: f.clienteId, empresaId }, select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } }) : null,
    f.contratoId ? prisma.contrato.findFirst({ where: { id: f.contratoId, empresaId }, select: { id: true, numero: true } }) : null,
  ]);
  return { cliente, contrato };
}
