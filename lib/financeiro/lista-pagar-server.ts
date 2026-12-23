/**
 * O que o filtro da lista de Contas a pagar busca antes de montar o where (P6): as contas de despesa de veículo. O
 * documento do veículo guarda o id da conta sem FK (lib/veiculos/despesas-server), então a origem "Despesa de
 * veículo" (e o "Lançamento manual", que a exclui) precisa dos ids. Só busca quando a origem pede.
 * P8: o filtro e a ordem da tela num lugar só (fim do arquivo).
 */
import { prisma } from "@/lib/prisma";
import { origemPedeVeiculo } from "@/lib/financeiro/lista-pagar";
import type { Prisma } from "@prisma/client";
import { whereListaPagar, type ExtrasPagar } from "@/lib/listas/filtros";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { ORDEM_NA_REGRA_PAGAR, lerOrdemPagar, ordemNoBancoPagar, ordenarNaRegraPagar, type Direcao, type OrdemPagar } from "@/lib/financeiro/lista-pagar";
import { filtroIdentificaPessoa } from "@/lib/financeiro/sigilo-folha";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
export { naOrdemDaConsulta } from "@/lib/financeiro/lista-receber-server";

export async function extrasDoFiltroPagar(empresaId: string, sp: { origem?: string }): Promise<ExtrasPagar> {
  if (!origemPedeVeiculo(sp.origem)) return {};
  const docs = await prisma.veiculoDocumento.findMany({
    where: { veiculo: { empresaId }, contaPagarId: { not: null } }, select: { contaPagarId: true },
  });
  return { idsVeiculo: [...new Set(docs.map((d) => d.contaPagarId!))] };
}

/* ───────── A lista no servidor: o filtro e a ordem da tela num lugar só (P8) ───────── */
/*
 * A página, a planilha (Exportar) e a Relação de contas a pagar (PDF) chamam estas funções, para os três nunca
 * divergirem (o mesmo desenho do receber, lib/financeiro/lista-receber-server):
 *  - filtroListaPagar: o período (vencimento), o where (whereListaPagar: busca, faixa, Conta, Mais filtros, com os ids
 *    das contas de veículo quando a origem pede) e a ordem pedida na URL;
 *  - consultaNaOrdemPagar: a consulta de uma janela já na ordem da tela. As colunas do banco vão no orderBy; Pagamento,
 *    A pagar, Situação e Forma só a regra sabe calcular: ordena os ids do filtro inteiro (poucos campos) e a janela é
 *    buscada por eles (naOrdemDaConsulta devolve as linhas na ordem dos ids).
 */

type SP = Record<string, string | undefined>;

export interface FiltroListaPagar {
  periodo: Periodo;
  where: Prisma.ContaPagarWhereInput;
  /** Só a folha do mesmo filtro, para quem não pode ver os lançamentos dela; null = nada a juntar */
  folha: Prisma.ContaPagarWhereInput | null;
  ordem: { chave: OrdemPagar; dir: Direcao };
}

export async function filtroListaPagar(empresaId: string, sp: SP, agora = new Date(), semFolha = false): Promise<FiltroListaPagar> {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const where = whereListaPagar(empresaId, sp, periodo, agora, await extrasDoFiltroPagar(empresaId, sp)) as Prisma.ContaPagarWhereInput;
  const ordem = lerOrdemPagar(sp);
  if (!semFolha) return { periodo, where, folha: null, ordem };
  const c = await condicoesDaFolha(empresaId);
  // Com um filtro que aponta a pessoa ou o valor dela, a folha não entra nem somada
  return { periodo, where: { AND: [where, c.semFolha] }, folha: filtroIdentificaPessoa(sp) ? null : { AND: [where, c.folha] }, ordem };
}

export interface ResumoDaFolha { quantidade: number; total: number; pago: number; aberto: number }

/** A linha "Folha de pagamento" da lista: quantos lançamentos e a soma deles, no mesmo filtro; null = nenhum */
export async function resumoDaFolha(f: Pick<FiltroListaPagar, "folha">): Promise<ResumoDaFolha | null> {
  if (!f.folha) return null;
  const [t, a] = await Promise.all([
    prisma.contaPagar.aggregate({ where: f.folha, _sum: { valorTotal: true, valorPago: true }, _count: { _all: true } }),
    prisma.contaPagar.aggregate({ where: { AND: [f.folha, { status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } }] }, _sum: { saldoRestante: true } }),
  ]);
  if (!t._count._all) return null;
  return { quantidade: t._count._all, total: Number(t._sum.valorTotal ?? 0), pago: Number(t._sum.valorPago ?? 0), aberto: Number(a._sum.saldoRestante ?? 0) };
}

export interface ConsultaNaOrdemPagar {
  where: Prisma.ContaPagarWhereInput;
  orderBy?: Prisma.ContaPagarOrderByWithRelationInput[];
  skip?: number;
  take?: number;
  /** Ordem pela regra: os ids da janela, na ordem; null = a ordem vem do orderBy */
  ids: string[] | null;
}

/** A consulta da janela [skip, skip + take) na ordem da tela (junte o include/select de quem chama) */
export async function consultaNaOrdemPagar(
  f: Pick<FiltroListaPagar, "where" | "ordem">, janela: { skip: number; take: number }, agora = new Date(),
): Promise<ConsultaNaOrdemPagar> {
  if (!ORDEM_NA_REGRA_PAGAR.has(f.ordem.chave)) {
    return { where: f.where, orderBy: ordemNoBancoPagar(f.ordem) as Prisma.ContaPagarOrderByWithRelationInput[], skip: janela.skip, take: janela.take, ids: null };
  }
  const leves = await prisma.contaPagar.findMany({
    where: f.where, orderBy: ordemNoBancoPagar({ chave: "vencimento", dir: "asc" }) as Prisma.ContaPagarOrderByWithRelationInput[],
    select: { id: true, status: true, saldoRestante: true, dataVencimento: true, dataPagamento: true, previsaoPagamento: true, formaPagamento: true, agendadoEm: true },
  });
  const ids = ordenarNaRegraPagar(leves, f.ordem, agora).slice(janela.skip, janela.skip + janela.take).map((c) => c.id);
  return { where: { AND: [f.where, { id: { in: ids } }] }, ids };
}
