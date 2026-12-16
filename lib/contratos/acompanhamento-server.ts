import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { acompanhamentoDoContrato, situacaoDoPrazo, type Acompanhamento, type SituacaoPrazoContrato } from "@/lib/contratos/acompanhamento";

/** Uma linha das listas "Previstas" e "Ocorrências" da aba OS do contrato */
export interface OsDaLista {
  id: string;
  numero: string;
  descricao: string;
  status: string;
  /** O dia da OS: o previsto (agenda) ou, sem ele, o da abertura (ISO) */
  data: string;
  tipo: string | null;
  local: string | null;
  prazo: SituacaoPrazoContrato | null;
}

export interface OsDoContrato extends Acompanhamento {
  listas: { previstas: OsDaLista[]; ocorrencias: OsDaLista[] };
}

/** Teto de leitura: um contrato com mais OS que isto mostra as mais recentes (os números contam todas) */
export const LIMITE_OS_CONTRATO = 300;

/**
 * As OS do contrato numa leitura só: as dele (contratoId) e as que o cronograma de um plano ligado a ele gerou (o plano
 * guarda o contrato; a OS do plano pode não ter o contratoId). Multiempresa: sempre pela empresa da sessão. `escopo` é o
 * "Ver só os próprios" de quem olha (lib/escopo/proprios: filtroOrdens), que vale aqui como nas outras listas de OS.
 */
export async function osDoContrato(
  empresaId: string, contratoId: string, escopo: Prisma.OrdemServicoWhereInput = {}, agora: Date = new Date(),
): Promise<OsDoContrato> {
  const doPlano = { pmocExecucoes: { some: { pmoc: { contratoId, empresaId } } } };
  const where: Prisma.OrdemServicoWhereInput = { AND: [{ empresaId, OR: [{ contratoId }, doPlano] }, escopo] };
  const select = {
    id: true, numero: true, descricao: true, status: true, origem: true, contratoId: true,
    previsaoConclusao: true, criadoEm: true, dataConclusao: true,
    chamadoAbertoEm: true, atendimentoComparecerAte: true, atendimentoResolverAte: true, atendimentoComparecidoEm: true,
    tipoOs: { select: { nome: true } }, unidade: { select: { nome: true } },
    pmocExecucoes: { where: { pmoc: { contratoId } }, select: { id: true }, take: 1 },
  } as const;
  const [contagem, linhas] = await Promise.all([
    // Os números contam todas (o select mínimo); a lista lê só as mais recentes
    prisma.ordemServico.findMany({
      where,
      select: {
        status: true, origem: true, contratoId: true, dataConclusao: true,
        chamadoAbertoEm: true, atendimentoComparecerAte: true, atendimentoResolverAte: true, atendimentoComparecidoEm: true,
        pmocExecucoes: { where: { pmoc: { contratoId } }, select: { id: true }, take: 1 },
      },
    }),
    prisma.ordemServico.findMany({ where, select, orderBy: [{ previsaoConclusao: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }], take: LIMITE_OS_CONTRATO }),
  ]);
  const numeros = acompanhamentoDoContrato(contagem.map((o) => ({ ...o, prevista: o.pmocExecucoes.length > 0 })), agora);
  const previstas: OsDaLista[] = [];
  const ocorrencias: OsDaLista[] = [];
  for (const o of linhas) {
    const prevista = o.pmocExecucoes.length > 0;
    (prevista ? previstas : ocorrencias).push({
      id: o.id, numero: o.numero, descricao: o.descricao, status: o.status,
      data: (o.previsaoConclusao ?? o.criadoEm).toISOString(),
      tipo: o.tipoOs?.nome ?? null, local: o.unidade?.nome ?? null,
      prazo: situacaoDoPrazo({ ...o, prevista }, agora),
    });
  }
  return { ...numeros, listas: { previstas, ocorrencias } };
}
