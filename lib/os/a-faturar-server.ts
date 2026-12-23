/**
 * FICHA DA OS, parte 5b — a fila A FATURAR, lado do SERVIDOR (as regras e os textos em lib/os/a-faturar).
 *
 * Uma regra só para o contador de Pendências, o sino, o filtro da lista de OS (`/ordens?faturar=os`) e o filtro
 * rápido da lista: a OS da empresa, no escopo de quem vê, CONCLUÍDA a partir de `conferencia_desde`, com algo a
 * cobrar (o mesmo critério da etapa A conferir) e ainda fora de qualquer medição viva — os três caminhos da trava de
 * faturamento (lib/faturamento-os › osJaFaturada): item da OS numa medição, documento integrado (relatório
 * MEDICAO_COMPLETA) e o orçamento de origem já faturado direto. Medição cancelada não conta: a OS volta à fila.
 *
 * O valor é o que a OS tem para faturar (lib/faturamento-os › itensFaturaveisDaOs): itens executados e adicionais
 * marcados "Cobrar" com preço. A OS com itens ainda não marcados como executados entra na contagem com valor zero.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { itensFaturaveisDasOs } from "@/lib/faturamento-os";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { ALGO_A_COBRAR, configConferencia, idsDosRamos, osPendentesConferencia } from "@/lib/materiais/conferencia-server";
import { materialPeloContrato } from "@/lib/contratos/materiais-campo";
import { OBRA_QUE_COBRA } from "@/lib/projetos/obra-que-cobra-server";
import { modoFilaFaturar, resumoDaFila, type FilaAFaturar } from "@/lib/os/a-faturar";

const VIVA = { status: { not: "CANCELADA" as const } };

/** As OS da fila, as concluídas há mais tempo primeiro: todas, porque o painel mostra a quantidade e o valor somado */
export async function idsAFaturar(empresaId: string, quem: QuemVe): Promise<string[]> {
  const cfg = await configConferencia(empresaId);
  const modo = modoFilaFaturar(cfg);
  // Com algo a cobrar (ALGO_A_COBRAR, basta um) — um ramo por "algo", que o banco resolve como junção (idsDosRamos)
  const base: Prisma.OrdemServicoWhereInput = {
    empresaId, status: "CONCLUIDA", ...filtroOrdens(quem),
    // Lote 8: a OS de garantia não gera cobrança
    emGarantia: false,
    dataConclusao: { gte: cfg.desde },
    ...(modo === "CONFERIDAS" && { materiaisConferidosEm: { not: null } }),
    medicaoItens: { none: { medicao: VIVA } },
    relatorios: { none: { escopo: "MEDICAO_COMPLETA", medicao: { is: VIVA } } },
    // O orçamento faturado direto, ou que virou obra e é ela que cobra
    NOT: { orcamentoOrigem: { is: { OR: [{ medicaoItens: { some: { medicao: VIVA } } }, { projetos: { some: OBRA_QUE_COBRA } }] } } },
  };
  const [lidas, aConferir] = await Promise.all([
    idsDosRamos(base, ALGO_A_COBRAR, "asc"),
    // modo DESTAQUE: a OS que ainda está na fila A conferir não fatura (o portão da parte 5a)
    modo === "SEM_AS_A_CONFERIR" ? osPendentesConferencia(empresaId, quem).then((l) => new Set(l ?? [])) : Promise.resolve(new Set<string>()),
  ]);
  const resolvidas = await comMaterialJaResolvido({ empresaId, status: "CONCLUIDA", emGarantia: false, dataConclusao: { gte: cfg.desde } });
  return lidas.filter((id) => !aConferir.has(id) && resolvidas.get(id)?.nadaMais !== true);
}

/**
 * PJ4.2: o material de campo das OS de contrato tem cobrança própria e a linha da fatura aponta para o item, não para a
 * OS. Sem olhar isso, a OS cujo material já foi faturado (ou vai na fatura do mês do contrato) ficava para sempre na
 * fila. Por OS com material de campo: quanto falta faturar da cobrança à parte (é a OS que o fatura, por isso continua
 * na fila) e se não sobra mais nada (`nadaMais`).
 */
async function comMaterialJaResolvido(where: Prisma.OrdemServicoWhereInput): Promise<Map<string, { aParte: number; nadaMais: boolean }>> {
  const oss = await prisma.ordemServico.findMany({
    where: { ...where, itensOrcamento: { some: { materialCampoId: { not: null } } } },
    select: {
      id: true, contrato: { select: { materiaisCampo: true, materiaisCampoDesde: true } },
      itensOrcamento: { select: { executado: true, valorTotal: true, materialCampoId: true, conferirCampo: true, conferidoCampoEm: true, faturadoEm: { where: { medicao: VIVA }, select: { id: true }, take: 1 } } },
      servicosAdicionais: { where: { statusCobranca: "COBRAR" }, select: { id: true }, take: 1 },
    },
  });
  return new Map(oss.map((os) => {
    const fora = os.itensOrcamento.filter((i) => i.faturadoEm.length > 0 || (os.contrato?.materiaisCampo === "JUNTO_FATURA" && materialPeloContrato(i, os.contrato)));
    return [os.id, {
      aParte: os.itensOrcamento.filter((i) => i.executado && !fora.includes(i) && !!os.contrato && materialPeloContrato(i, os.contrato)).reduce((s, i) => s + Number(i.valorTotal), 0),
      nadaMais: fora.length === os.itensOrcamento.length && !os.servicosAdicionais.length,
    }];
  }));
}

/**
 * O valor a cobrar de cada OS: o mesmo do "Faturar" (itens executados, pelo preço aprovado no orçamento de origem, e
 * adicionais a cobrar com preço), mais o material de campo da cobrança à parte
 */
async function valorAFaturar(osIds: string[]): Promise<Map<string, number>> {
  const valor = new Map<string, number>();
  if (!osIds.length) return valor;
  const [faturaveis, resolvidas] = await Promise.all([itensFaturaveisDasOs(osIds), comMaterialJaResolvido({ id: { in: osIds } })]);
  for (const [id, f] of faturaveis) {
    const v = f.itens.reduce((s, i) => s + Number(i.valorTotal), 0) + f.adicionais.reduce((s, a) => s + Number(a.valor), 0) + (resolvidas.get(id)?.aParte ?? 0);
    if (v) valor.set(id, Math.round(v * 100) / 100);
  }
  return valor;
}

/** Pendências e sino: quantas OS, o valor somado e a OS, quando é uma só */
export async function contarAFaturar(empresaId: string, quem: QuemVe): Promise<FilaAFaturar> {
  const ids = await idsAFaturar(empresaId, quem);
  return resumoDaFila(ids, await valorAFaturar(ids));
}
