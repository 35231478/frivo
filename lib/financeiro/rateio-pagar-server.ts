/**
 * Rateio da conta a pagar no servidor (Contas a pagar, P3; docs/contas-pagar/p3-rateio.md): o mesmo do receber
 * (rateio-receber-server.ts), nas tabelas "conta_pagar_rateios" e "conta_pagar_rateio_centros". As contas (dividir e
 * conferir) são as regras puras de lib/financeiro/rateio.ts, as mesmas da tela; o corpo que a tela manda é o mesmo
 * (rateioSchema).
 *
 * Compatibilidade: a conta com rateio guarda em categoriaId e centroCustoId os da maior linha (no empate, a primeira),
 * para as telas, relatórios e exportações que leem uma categoria só.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroRefEmpresa, categoriaParaGravar, centroCustoParaGravar } from "@/lib/ref-empresa";
import { distribuirRateio, motivoRateioInvalido, normalizarRateio, principalDoRateio, rateioNoValor, rateioPorParcela, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ErroRateio, camposDoPrincipal, type RateioConferido, type RateioEntrada } from "@/lib/financeiro/rateio-receber-server";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Confere o rateio da despesa (as regras e os vínculos: categoria de despesa e centro da empresa; escolha nova ativa,
 * o que a conta já usa continua aceito) e devolve as linhas com os % recalculados e os campos de compatibilidade.
 */
export async function conferirRateioDespesa(
  empresaId: string, total: number, entrada: RateioEntrada, manter: { categorias?: readonly string[]; centros?: readonly string[] } = {},
): Promise<RateioConferido> {
  const linhas = normalizarRateio(entrada.map((l) => ({
    categoriaId: l.categoriaId, valor: l.valor, percentual: 0,
    centros: (l.centros ?? []).map((c) => ({ centroCustoId: c.centroCustoId, valor: c.valor, percentual: 0 })),
  })), total);
  const motivo = motivoRateioInvalido(total, linhas);
  if (motivo) throw new ErroRateio(motivo);
  const nomes = new Map<string, string | null>();
  for (const [i, l] of linhas.entries()) {
    try {
      const c = await categoriaParaGravar(l.categoriaId, empresaId, manter.categorias?.includes(l.categoriaId) ? l.categoriaId : null, "DESPESA");
      nomes.set(l.categoriaId, c.nome ?? null);
      for (const cc of l.centros) await centroCustoParaGravar(cc.centroCustoId, empresaId, manter.centros?.includes(cc.centroCustoId) ? cc.centroCustoId : null);
    } catch (e) {
      if (e instanceof ErroRefEmpresa) throw new ErroRateio(`Rateio, linha ${i + 1}: ${e.message}`);
      throw e;
    }
  }
  const p = principalDoRateio(linhas);
  return { linhas, categoriaId: p.categoriaId, categoria: p.categoriaId ? nomes.get(p.categoriaId) ?? null : null, centroCustoId: p.centroCustoId };
}

/** As linhas do rateio da conta a pagar, na ordem da tela e no valor que a conta tem agora ([] = sem rateio) */
export async function lerRateioPagar(db: Db, contaId: string): Promise<LinhaRateio[]> {
  const rs = await db.contaPagarRateio.findMany({
    where: { contaPagarId: contaId }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { categoriaId: true, valor: true, percentual: true, contaPagar: { select: { valorTotal: true } }, centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true } } },
  });
  return rateioNoValor(rs.map((r) => ({
    categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual),
    centros: r.centros.map((c) => ({ centroCustoId: c.centroCustoId, valor: Number(c.valor), percentual: Number(c.percentual) })),
  })), Number(rs[0]?.contaPagar.valorTotal ?? 0));
}

/** Troca as linhas do rateio da conta a pagar pelas dadas (sem linhas = a conta fica sem rateio) */
export async function gravarRateioPagar(db: Db, p: { empresaId: string; contaId: string; linhas: readonly LinhaRateio[] }) {
  await db.contaPagarRateio.deleteMany({ where: { contaPagarId: p.contaId } });
  for (const [ordem, l] of p.linhas.entries()) {
    await db.contaPagarRateio.create({
      data: {
        empresaId: p.empresaId, contaPagarId: p.contaId, categoriaId: l.categoriaId, valor: l.valor, percentual: l.percentual, ordem,
        centros: { create: l.centros.map((c) => ({ empresaId: p.empresaId, centroCustoId: c.centroCustoId, valor: c.valor, percentual: c.percentual })) },
      },
    });
  }
}

/**
 * O valor da conta a pagar mudou sozinho (despesa de veículo, reembolso): o rateio dela (se tiver) vai para o valor
 * novo, na proporção de cada linha (centavos na primeira), e a categoria e o centro seguem a maior linha. Quando o valor
 * novo não dá para dividir (uma linha ficaria sem valor), o rateio sai e a conta fica com a categoria da maior linha:
 * o valor manda. Sem rateio, nada.
 */
export async function acompanharValorNoRateioPagar(db: Db, p: { empresaId: string; contaId: string; novoTotal: number }): Promise<void> {
  const linhas = await lerRateioPagar(db, p.contaId);
  if (!temRateio(linhas)) return;
  const novas = distribuirRateio(linhas, p.novoTotal);
  if (motivoRateioInvalido(p.novoTotal, novas)) {
    const principal = principalDoRateio(linhas);
    await gravarRateioPagar(db, { empresaId: p.empresaId, contaId: p.contaId, linhas: [] });
    await db.contaPagar.update({ where: { id: p.contaId }, data: { categoriaId: principal.categoriaId, centroCustoId: principal.centroCustoId } });
    return;
  }
  await gravarRateioPagar(db, { empresaId: p.empresaId, contaId: p.contaId, linhas: novas });
  const c = await camposDoPrincipal(db, novas);
  await db.contaPagar.update({ where: { id: p.contaId }, data: { categoriaId: c.categoriaId, centroCustoId: c.centroCustoId } });
}

/**
 * O rateio de cada parcela de um parcelado: o rateio do lançamento na proporção do valor de cada parcela, e a soma das
 * parcelas fecha com o rateio do lançamento por categoria e por centro (rateioPorParcela). Devolve o motivo quando uma
 * parcela fica pequena demais para as linhas.
 */
export function rateioDasParcelas(linhas: readonly LinhaRateio[], valores: readonly number[]): { porParcela: LinhaRateio[][] } | { erro: string } {
  const porParcela = rateioPorParcela(linhas, valores);
  for (const [i, v] of valores.entries()) {
    const motivo = motivoRateioInvalido(v, porParcela[i]);
    if (motivo) return { erro: `Parcela ${i + 1}: o valor não pode ser dividido no rateio (${motivo})` };
  }
  return { porParcela };
}
