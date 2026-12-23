/**
 * Rateio da conta a receber no servidor (docs/contas-receber/proposta.md, 1.6): confere, grava, lê e redistribui as
 * linhas de "conta_receber_rateios" e os centros de "conta_receber_rateio_centros". As contas (dividir e conferir) são
 * as regras puras de lib/financeiro/rateio.ts, as mesmas da tela.
 *
 * Compatibilidade: a conta com rateio guarda em categoriaId/categoria e centroCustoId os da maior linha (no empate, a
 * primeira), para as telas e exportações que leem uma categoria só (camposDoPrincipal).
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ErroRefEmpresa, categoriaParaGravar, centroCustoParaGravar } from "@/lib/ref-empresa";
import {
  MAX_CENTROS_RATEIO, MAX_LINHAS_RATEIO, distribuirRateio, motivoRateioInvalido, normalizarRateio, principalDoRateio, temRateio,
  type LinhaRateio,
} from "@/lib/financeiro/rateio";

type Db = Prisma.TransactionClient | typeof prisma;

const numero = z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number());

/** O rateio que a tela manda: as regras (soma, repetição, mínimo de linhas) são as de motivoRateioInvalido */
export const rateioSchema = z.array(z.object({
  categoriaId: z.string(),
  valor: numero,
  /** Ignorado: o % é recalculado pelo valor (normalizarRateio) */
  percentual: z.number().optional().nullable(),
  centros: z.array(z.object({
    centroCustoId: z.string(),
    valor: numero,
    percentual: z.number().optional().nullable(),
  })).max(MAX_CENTROS_RATEIO).optional().nullable(),
})).max(MAX_LINHAS_RATEIO);

export type RateioEntrada = z.infer<typeof rateioSchema>;

/** O rateio não vale (regra ou vínculo de outra empresa): 400 no campo "rateio" */
export class ErroRateio extends Error {}

const paraLinhas = (entrada: RateioEntrada): LinhaRateio[] => entrada.map((l) => ({
  categoriaId: l.categoriaId, valor: l.valor, percentual: 0,
  centros: (l.centros ?? []).map((c) => ({ centroCustoId: c.centroCustoId, valor: c.valor, percentual: 0 })),
}));

export interface RateioConferido {
  linhas: LinhaRateio[];
  /** Os campos de sempre da conta: os da maior linha */
  categoriaId: string | null; categoria: string | null; centroCustoId: string | null;
}

/**
 * Confere o rateio (as regras e os vínculos: categoria de receita e centro da empresa; escolha nova ativa, o que a
 * conta já usa continua aceito) e devolve as linhas com os % recalculados e os campos de compatibilidade.
 */
export async function conferirRateio(
  empresaId: string, total: number, entrada: RateioEntrada, manter: { categorias?: readonly string[]; centros?: readonly string[] } = {},
): Promise<RateioConferido> {
  const linhas = normalizarRateio(paraLinhas(entrada), total);
  const motivo = motivoRateioInvalido(total, linhas);
  if (motivo) throw new ErroRateio(motivo);
  const nomes = new Map<string, string | null>();
  for (const [i, l] of linhas.entries()) {
    try {
      const c = await categoriaParaGravar(l.categoriaId, empresaId, manter.categorias?.includes(l.categoriaId) ? l.categoriaId : null, "RECEITA");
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

/** As linhas do rateio da conta, na ordem da tela ([] = sem rateio) */
export async function lerRateio(db: Db, contaId: string): Promise<LinhaRateio[]> {
  const rs = await db.contaReceberRateio.findMany({
    where: { contaReceberId: contaId }, orderBy: [{ ordem: "asc" }, { id: "asc" }],
    select: { categoriaId: true, valor: true, percentual: true, centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true } } },
  });
  return rs.map((r) => ({
    categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual),
    centros: r.centros.map((c) => ({ centroCustoId: c.centroCustoId, valor: Number(c.valor), percentual: Number(c.percentual) })),
  }));
}

/** Troca as linhas do rateio da conta pelas dadas (sem linhas = a conta fica sem rateio) */
export async function gravarRateio(db: Db, p: { empresaId: string; contaId: string; linhas: readonly LinhaRateio[] }) {
  await db.contaReceberRateio.deleteMany({ where: { contaReceberId: p.contaId } });
  for (const [ordem, l] of p.linhas.entries()) {
    await db.contaReceberRateio.create({
      data: {
        empresaId: p.empresaId, contaReceberId: p.contaId, categoriaId: l.categoriaId, valor: l.valor, percentual: l.percentual, ordem,
        centros: { create: l.centros.map((c) => ({ empresaId: p.empresaId, centroCustoId: c.centroCustoId, valor: c.valor, percentual: c.percentual })) },
      },
    });
  }
}

/** Categoria (id e nome) e centro da maior linha: o que a conta guarda nos campos de sempre */
export async function camposDoPrincipal(db: Db, linhas: readonly LinhaRateio[]) {
  const p = principalDoRateio(linhas);
  const cat = p.categoriaId ? await db.categoriaFinanceira.findUnique({ where: { id: p.categoriaId }, select: { nome: true } }) : null;
  return { categoriaId: p.categoriaId, categoria: cat?.nome ?? null, centroCustoId: p.centroCustoId };
}

/**
 * O valor da conta mudou: o rateio dela (se tiver) vai para o valor novo, na proporção de cada linha (centavos na
 * primeira), e os campos de sempre seguem a maior linha. Devolve o motivo quando o valor novo não dá para dividir (uma
 * linha ficaria sem valor) — sem mexer em nada; sem rateio, null.
 */
export async function redistribuirRateioDaConta(db: Db, p: { empresaId: string; contaId: string; novoTotal: number; gravar?: boolean }): Promise<string | null> {
  const linhas = await lerRateio(db, p.contaId);
  if (!temRateio(linhas)) return null;
  const novas = distribuirRateio(linhas, p.novoTotal);
  const motivo = motivoRateioInvalido(p.novoTotal, novas);
  if (motivo) return `O valor novo não pode ser dividido no rateio: ${motivo}`;
  if (p.gravar === false) return null;
  await gravarRateio(db, { empresaId: p.empresaId, contaId: p.contaId, linhas: novas });
  await db.contaReceber.update({ where: { id: p.contaId }, data: await camposDoPrincipal(db, novas) });
  return null;
}
