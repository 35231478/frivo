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
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { ALGO_A_COBRAR, LIMITE_LEITURA_FILA, configConferencia, idsAteOTeto, osPendentesConferencia } from "@/lib/materiais/conferencia-server";
import { modoFilaFaturar, resumoDaFila, type FilaAFaturar } from "@/lib/os/a-faturar";

const VIVA = { status: { not: "CANCELADA" as const } };

/** As OS da fila, as concluídas há mais tempo primeiro (no máximo LIMITE_LEITURA_FILA) */
export async function idsAFaturar(empresaId: string, quem: QuemVe): Promise<string[]> {
  const cfg = await configConferencia(empresaId);
  const modo = modoFilaFaturar(cfg);
  // Com algo a cobrar (ALGO_A_COBRAR, basta um) — um ramo por "algo", que o banco resolve como junção (idsAteOTeto)
  const base: Prisma.OrdemServicoWhereInput = {
    empresaId, status: "CONCLUIDA", ...filtroOrdens(quem),
    // Lote 8: a OS de garantia não gera cobrança
    emGarantia: false,
    dataConclusao: { gte: cfg.desde },
    ...(modo === "CONFERIDAS" && { materiaisConferidosEm: { not: null } }),
    medicaoItens: { none: { medicao: VIVA } },
    relatorios: { none: { escopo: "MEDICAO_COMPLETA", medicao: { is: VIVA } } },
    NOT: { orcamentoOrigem: { is: { medicaoItens: { some: { medicao: VIVA } } } } },
  };
  const lerFila = async () => {
    const ids = await idsAteOTeto(base, ALGO_A_COBRAR, "asc");
    return ids.length ? prisma.ordemServico.findMany({ where: { id: { in: ids } }, orderBy: [{ dataConclusao: "asc" }, { id: "asc" }], take: LIMITE_LEITURA_FILA, select: { id: true } }) : [];
  };
  const [lidas, aConferir] = await Promise.all([
    lerFila(),
    // modo DESTAQUE: a OS que ainda está na fila A conferir não fatura (o portão da parte 5a)
    modo === "SEM_AS_A_CONFERIR" ? osPendentesConferencia(empresaId, quem).then((l) => new Set(l ?? [])) : Promise.resolve(new Set<string>()),
  ]);
  return lidas.map((o) => o.id).filter((id) => !aConferir.has(id));
}

/** O valor a cobrar de cada OS: itens executados e adicionais a cobrar com preço */
async function valorAFaturar(osIds: string[]): Promise<Map<string, number>> {
  const valor = new Map<string, number>();
  if (!osIds.length) return valor;
  const [itens, adicionais] = await Promise.all([
    prisma.osItemOrcamento.groupBy({ by: ["ordemServicoId"], where: { ordemServicoId: { in: osIds }, executado: true }, _sum: { valorTotal: true } }),
    prisma.servicoAdicional.groupBy({ by: ["ordemServicoId"], where: { ordemServicoId: { in: osIds }, statusCobranca: "COBRAR", valor: { gt: 0 } }, _sum: { valor: true } }),
  ]);
  for (const i of itens) valor.set(i.ordemServicoId, (valor.get(i.ordemServicoId) ?? 0) + Number(i._sum.valorTotal ?? 0));
  for (const a of adicionais) if (a.ordemServicoId) valor.set(a.ordemServicoId, (valor.get(a.ordemServicoId) ?? 0) + Number(a._sum.valor ?? 0));
  return valor;
}

/** Pendências e sino: quantas OS, o valor somado e a OS, quando é uma só */
export async function contarAFaturar(empresaId: string, quem: QuemVe): Promise<FilaAFaturar> {
  const ids = await idsAFaturar(empresaId, quem);
  return resumoDaFila(ids, await valorAFaturar(ids));
}
